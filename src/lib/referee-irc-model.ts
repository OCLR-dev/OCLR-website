import { z } from "zod";
import { validRefereeCountdown } from "./referee-commands";
const line = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((s) => !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(s));
export const ircMessageSchema = z
  .object({
    id: line(128),
    sender: line(100),
    text: line(1000),
    at: z.iso.datetime(),
  })
  .strict();
export type IrcMessage = z.infer<typeof ircMessageSchema>;
export const ircSelectionSchema = z
  .object({
    entryId: z.uuid(),
    expectedRevision: z.number().int().nonnegative(),
    dependencyFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
export type IrcSelection = z.infer<typeof ircSelectionSchema>;
export type IrcStartAttempt = Omit<IrcSelection, "entryId"> & {
  pickId: string;
  attemptId: string;
  beatmapId: number;
  countdownConfirmed?: true;
};
export type IrcCommandContext =
  IrcSelection | IrcStartAttempt | { forceFromCommandId: string };
export const ircQueueSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("queue"),
      requestKey: z.uuid(),
      text: line(300),
      selection: ircSelectionSchema.optional(),
      forceFromCommandId: z.uuid().optional(),
      expectedConnectionId: z.uuid().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("sync_selection"),
      eventId: z.uuid(),
      expectedConnectionId: z.uuid().optional(),
    })
    .strict(),
  z.object({ action: z.literal("check_close"), commandId: z.uuid() }).strict(),
  z.object({ action: z.literal("disconnect") }).strict(),
]);
export const creationFailureReasons = [
  "make_previous_open",
  "make_mp_unavailable",
  "make_force_available",
  "make_review",
  "make_bound_room",
  "make_storage",
  "make_tab_limit",
  "make_busy",
  "make_name",
  "make_access",
] as const;

export const relaySchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("bind"),
      roomId: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
      ircUsername: line(50),
    })
    .strict(),
  z
    .object({ action: z.literal("disconnect"), connectionId: z.uuid() })
    .strict(),
  z
    .object({
      action: z.literal("sync"),
      connectionId: z.uuid(),
      sequence: z.number().int().positive().max(2147483647),
      roomId: z
        .number()
        .int()
        .positive()
        .max(Number.MAX_SAFE_INTEGER)
        .optional(),
      bpSync: z.literal(true).optional(),
      scoreNotices: z.literal(true).optional(),
      namedScoreNotices: z.literal(true).optional(),
      projection: z
        .object({
          status: z.enum(["connected", "disconnected"]),
          messages: z.array(ircMessageSchema).max(100),
        })
        .strict(),
      receipts: z
        .array(
          z
            .object({
              commandId: z.uuid(),
              status: z.enum([
                "sent",
                "notified",
                "confirmed",
                "failed",
                "unknown",
              ]),
              reason: z
                .enum([
                  "pending_operation",
                  "room_checks",
                  "bancho_rejected",
                  "reply_timeout",
                  "invalid_command",
                  "target_changed",
                  "local_rejected",
                  ...creationFailureReasons,
                ])
                .optional(),
              evidence: z
                .object({
                  sender: line(100),
                  target: line(100),
                  text: line(1000),
                })
                .strict()
                .optional(),
            })
            .strict(),
        )
        .max(10),
    })
    .strict(),
]);
export const normalizedIrcUsername = (name: string) =>
  name.trim().replace(/\s+/g, "_").toLowerCase();
/** One line, existing room only. Credentials, arbitrary IRC verbs and room creation are not remotely executable. */
export function allowedIrcCommand(text: string) {
  const countdown = /^!mp (?:timer|start) (\d+)$/.exec(text);
  if (countdown && !validRefereeCountdown(Number(countdown[1]))) return false;
  return /^(?:!mp map [1-9]\d{0,9}(?: [0-3])?|!mp mods (?:None|(?:NF|EZ|HD|HR|DT|HT|NC|FL|FI|SD|PF|SO|MR|[1-9]K|Freemod)(?: (?:NF|EZ|HD|HR|DT|HT|NC|FL|FI|SD|PF|SO|MR|[1-9]K|Freemod))*)|!mp set [0-3] [0-3] (?:[1-9]|1[0-6])|!mp (?:invite|addref) [A-Za-z0-9_\[\]-]{1,50}|!mp (?:timer|start) [1-9]\d{0,3}|!mp (?:abort|aborttimer|close))$/.test(
    text,
  );
}

/** Match a projected reply only to a fresh, unambiguous command in this room. */
export function observedIrcReply(
  messages: IrcMessage[],
  baseline: string[],
  username: string,
  command: string,
  target: string,
  dispatchedAt: Date,
) {
  // A scheduled countdown is an IRC acknowledgement, independent of saving a start.
  if (
    !/^!mp (?:map |mods |set |invite |addref |timer |start |abort$|aborttimer$)/.test(
      command,
    )
  )
    return false;
  let ownEcho = false;
  for (const message of messages) {
    if (
      baseline.includes(message.id) ||
      Date.parse(message.at) < dispatchedAt.getTime()
    )
      continue;
    if (/^!mp(?:\s|$)/i.test(message.text)) {
      if (ownEcho) return false;
      ownEcho =
        message.text === command &&
        normalizedIrcUsername(message.sender) ===
          normalizedIrcUsername(username);
    } else if (
      ownEcho &&
      confirmsIrcCommand(command, target, { ...message, target })
    ) {
      return true;
    }
  }
  return false;
}

export function observedIrcStart(
  messages: IrcMessage[],
  baseline: string[],
  username: string,
  command: string,
  beatmapId: number,
) {
  const echo = messages.findLastIndex(
    (message) =>
      !baseline.includes(message.id) &&
      normalizedIrcUsername(message.sender) ===
        normalizedIrcUsername(username) &&
      message.text === command,
  );
  if (echo < 0) return false;

  let map: string | undefined;
  let started = false;
  let scheduled = false;
  let cancelled = false;
  for (const [index, message] of messages.entries()) {
    if (
      index > echo &&
      !baseline.includes(message.id) &&
      /^!mp (?:start|abort|aborttimer|map)(?:\s|$)/i.test(message.text)
    )
      return false;
    if (message.sender !== "BanchoBot") continue;
    const changedMap = /^(?:Beatmap changed to:?|Changed beatmap to) /i.test(
      message.text,
    );
    if (index > echo && changedMap) return false;
    if (changedMap || message.text.startsWith("Beatmap: ")) {
      map =
        /https:\/\/osu\.ppy\.sh\/(?:b|beatmaps)\/([1-9]\d*)(?=[\s\])]|$)/.exec(
          message.text,
        )?.[1];
    }
    if (index <= echo || baseline.includes(message.id)) continue;
    if (
      /^(?:Aborted the match start timer|Aborted the match)[!.]?$/.test(
        message.text,
      )
    )
      return false;
    if (/^Countdown aborted[!.]?$/.test(message.text)) {
      if (scheduled) return false;
      cancelled = true;
    } else if (confirmsCountdown(command, message.text)) {
      scheduled = true;
      cancelled = false;
    } else if (/^The match has started[!.]?$/.test(message.text)) {
      if (cancelled) return false;
      started = true;
    }
    if (started && map !== undefined) return map === String(beatmapId);
  }
  return false;
}
export function confirmsMap(
  text: string,
  target: string,
  evidence?: { sender: string; target: string; text: string },
) {
  const map = /^!mp map ([1-9]\d*)(?: [0-3])?$/.exec(text)?.[1];
  if (
    !map ||
    evidence?.sender !== "BanchoBot" ||
    evidence.target.toLowerCase() !== target.toLowerCase()
  )
    return false;
  if (!/^(?:Beatmap changed to:?|Changed beatmap to) /i.test(evidence.text))
    return false;
  // A second URL in a map title is not evidence of the selected map.
  const firstUrl = /https?:\/\/[^\s()[\]<>]+/i.exec(evidence.text)?.[0];
  const linked =
    firstUrl &&
    /^https:\/\/osu\.ppy\.sh\/(?:b|beatmaps)\/([1-9]\d*)$/.exec(firstUrl)?.[1];
  return linked === map;
}
export function safeIrcMessages(messages: IrcMessage[]) {
  return messages.filter(
    (m) =>
      !/(?:password|access_token|refresh_token|code_verifier|oclr_desk_(?:at|rt)_|^PASS\s|^AUTHENTICATE\s)/i.test(
        m.text,
      ),
  );
}

function confirmsCountdown(command: string, reply: string) {
  const requested = /^!mp (timer|start) ([1-9]\d{0,3})$/.exec(command);
  const observed =
    /^(Countdown ends in|Match starts in|Queued the match to start in) (\d{1,4}) (minute|second)s?(?: and (\d{1,2}) seconds?)?$/.exec(
      reply,
    );
  if (
    !requested ||
    !observed ||
    (requested[1] === "timer") !== (observed[1] === "Countdown ends in") ||
    (observed[4] && (observed[3] !== "minute" || Number(observed[4]) >= 60))
  )
    return false;
  const seconds =
    Number(observed[2]) * (observed[3] === "minute" ? 60 : 1) +
    Number(observed[4] ?? 0);
  return seconds === Number(requested[2]) && validRefereeCountdown(seconds);
}

/** Only known semantic replies; socket write success is a distinct state. */
export function confirmsIrcCommand(
  text: string,
  target: string,
  evidence?: { sender: string; target: string; text: string },
) {
  if (confirmsMap(text, target, evidence)) return true;
  if (
    evidence?.sender !== "BanchoBot" ||
    evidence.target.toLowerCase() !== target.toLowerCase()
  )
    return false;
  if (
    confirmsMods(text, evidence.text) ||
    confirmsSettings(text, evidence.text)
  )
    return true;
  if (confirmsCountdown(text, evidence.text)) return true;
  const addref = /^!mp addref ([A-Za-z0-9_\[\]-]{1,50})$/.exec(text);
  const added = /^Added (.+) to the match referees\.?$/.exec(evidence.text);
  if (
    addref &&
    added &&
    normalizedIrcUsername(addref[1]) === normalizedIrcUsername(added[1])
  )
    return true;
  const invite = /^!mp invite ([A-Za-z0-9_\[\]-]{1,50})$/.exec(text);
  const invited = /^Invited (.+) to the room\.?$/.exec(evidence.text);
  if (
    invite &&
    invited &&
    normalizedIrcUsername(invite[1]) === normalizedIrcUsername(invited[1])
  )
    return true;
  if (text === "!mp close")
    return /^Closed the match[.!]?$/i.test(evidence.text);
  if (text === "!mp abort")
    return /^Aborted the match[.!]?$/i.test(evidence.text);
  if (text === "!mp aborttimer")
    return /^(?:Countdown aborted|Aborted the match start timer)\.?$/i.test(
      evidence.text,
    );
  return false;
}

/** roomId 0 is a creation-only receiver, never an IRC channel. */
export function allowedMakeCommand(text: string) {
  return (
    /^!mp make .{1,200}$/u.test(text) &&
    !/[\p{Cc}\p{Cf}\u2028\u2029]/u.test(text)
  );
}

export function confirmsMods(command: string, reply: string): boolean {
  const requested = /^!mp mods (.+)$/.exec(command);
  const observed =
    /^(?:Enabled (.+)|Disabled all mods), (enabled|disabled) FreeMod\.?$/i.exec(
      reply,
    );
  if (!requested || !observed) return false;
  const aliases: Record<string, string | undefined> = {
    NOFAIL: "NF",
    EASY: "EZ",
    HIDDEN: "HD",
    HARDROCK: "HR",
    DOUBLETIME: "DT",
    HALFTIME: "HT",
    NIGHTCORE: "NC",
    FLASHLIGHT: "FL",
    FADEIN: "FI",
    SUDDENDEATH: "SD",
    PERFECT: "PF",
    SPUNOUT: "SO",
    MIRROR: "MR",
  };
  const normalize = (value: string) => {
    const name = value.replace(/[ -]/g, "").toUpperCase();
    return (
      aliases[name] ??
      (/^(?:NF|EZ|HD|HR|DT|HT|NC|FL|FI|SD|PF|SO|MR|[1-9]K)$/.test(name)
        ? name
        : null)
    );
  };
  const words = requested[1].split(" ");
  const freemod = words.includes("Freemod");
  if (freemod !== (observed[2].toLowerCase() === "enabled")) return false;
  const desired = words
    .filter((m) => !["None", "Freemod"].includes(m))
    .map(normalize);
  const actual = observed[1] ? observed[1].split(/,\s*/).map(normalize) : [];
  if (
    desired.includes(null) ||
    actual.includes(null) ||
    new Set(actual).size !== actual.length
  )
    return false;
  const matches = (expected: (string | null)[]) =>
    expected.sort().join(",") === actual.sort().join(",");
  // FreeMod can omit NF from global room Mods. This confirms the room setting,
  // never the individual players' NF selection or scoring compliance.
  return (
    matches(desired) ||
    (freemod &&
      desired.includes("NF") &&
      matches(desired.filter((mod) => mod !== "NF")))
  );
}

/** Match every requested setting; occupied player count never proves room capacity. */
export function confirmsSettings(command: string, reply: string): boolean {
  const requested = /^!mp set ([0-3]) ([0-3])(?: (1[0-6]|[1-9]))?$/.exec(
    command,
  );
  const observed =
    /^Changed match settings to (?:(\d{1,2}) slots, )?(HeadToHead|TagCoop|TeamVs|TagTeamVs)(?:, (Score|Accuracy|Combo|ScoreV2))?\.?$/.exec(
      reply,
    );
  if (!requested || !observed) return false;
  const teams = ["HeadToHead", "TagCoop", "TeamVs", "TagTeamVs"],
    scores = ["Score", "Accuracy", "Combo", "ScoreV2"];
  return (
    observed[2] === teams[Number(requested[1])] &&
    observed[3] === scores[Number(requested[2])] &&
    (!requested[3] || Number(observed[1]) === Number(requested[3]))
  );
}
