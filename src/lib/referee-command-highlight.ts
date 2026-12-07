import type { RefereeCommand } from "./referee-commands";
import type { RefereeIrcBrowserView } from "./referee-irc-browser-contract";
import { isBpNotice, isScoreNotice } from "./referee-sync";

export type RefereeCommandCategory =
  | "bp-notice"
  | "score-notice"
  | "map"
  | "mods"
  | "timer"
  | "match"
  | "room"
  | "player"
  | "query"
  | "alert"
  | "other";

export type RefereeCommandAttention = "none" | "check" | "required";

export interface RefereeCommandHighlight {
  category: RefereeCommandCategory;
  label: string;
  isBotReply: boolean;
  attention?: Exclude<RefereeCommandAttention, "none">;
  attentionLabel?: string;
}

export interface WebsiteIrcFlowStatus {
  intervention: RefereeCommandAttention;
  interventionLabel: string;
  currentCategory: RefereeCommandCategory;
  currentStep: string;
  nextStep: string;
}

export const REFEREE_COMMAND_LEGEND: readonly {
  category: RefereeCommandCategory;
  label: string;
  sample: string;
}[] = [
  { category: "bp-notice", label: "BP notice", sample: "[OCLR BP]" },
  { category: "score-notice", label: "Score / Turn", sample: "[OCLR SCORE]" },
  { category: "map", label: "Map", sample: "!mp map" },
  { category: "mods", label: "Mods", sample: "!mp mods" },
  { category: "timer", label: "Timer", sample: "!mp timer" },
  { category: "match", label: "Match", sample: "!mp start" },
  { category: "room", label: "Room setup", sample: "!mp set" },
  { category: "player", label: "Player", sample: "!mp invite" },
  { category: "query", label: "Query", sample: "!mp settings" },
  { category: "alert", label: "Abort / Alert", sample: "!mp abort" },
];

const BANCHO_ERROR_PATTERN =
  /^(?:You (?:are not|must be)|Invalid |Failed to |User not found|No user found|Beatmap not found|The beatmap could not be found|Could not )/i;
const ROOM_RECEIPT_PATTERN =
  /^(?:Changed match settings to |Added .+ to the match referees|Removed .+ from the match referees|Created the tournament match |Changed match name to |Locked the match|Unlocked the match|Changed the match password|Removed the match password|Cleared match host|.+ became the host)/i;
const PLAYER_RECEIPT_PATTERN =
  /^(?:Invited .+ to the room|Moved .+ to slot |Changed .+'s team to |Kicked .+ from the match)/i;
const ROOM_VERBS = new Set([
  "make",
  "name",
  "set",
  "addref",
  "removeref",
  "password",
  "lock",
  "unlock",
  "host",
  "clearhost",
  "size",
]);
const PLAYER_VERBS = new Set(["invite", "move", "team", "kick"]);
const QUERY_VERBS = new Set(["settings", "listrefs"]);

export function commandCategoryFromKind(
  kind: RefereeCommand["kind"],
): RefereeCommandCategory {
  switch (kind) {
    case "make":
    case "set":
    case "addref":
      return "room";
    case "invite":
      return "player";
    case "map":
      return "map";
    case "mods":
      return "mods";
    case "timer":
      return "timer";
    case "start":
      return "match";
    case "abort":
      return "alert";
  }
}

export function commandCategoryLabel(category: RefereeCommandCategory): string {
  return (
    REFEREE_COMMAND_LEGEND.find((item) => item.category === category)?.label ??
    "Command"
  );
}

type CommandStatus = RefereeIrcBrowserView["commands"][number]["status"];

function withStatusAttention(
  highlight: RefereeCommandHighlight,
  status?: CommandStatus,
  hasError?: boolean,
): RefereeCommandHighlight {
  if (
    hasError ||
    status === "failed" ||
    status === "unknown" ||
    status === "record_failed"
  ) {
    return {
      ...highlight,
      attention: "required",
      attentionLabel:
        status === "unknown"
          ? "Outcome unknown · Intervene"
          : "Manual intervention",
    };
  }
  return highlight;
}

export function classifyIrcText(
  rawText: string,
  options: {
    isBot?: boolean;
    commandStatus?: CommandStatus;
    hasError?: boolean;
  } = {},
): RefereeCommandHighlight | null {
  const text = rawText.trim();
  if (!text) return null;

  if (options.isBot) {
    if (BANCHO_ERROR_PATTERN.test(text)) {
      return {
        category: "alert",
        label: "Bancho error",
        isBotReply: true,
        attention: "required",
        attentionLabel: "Manual intervention",
      };
    }
    if (/^Aborted the match[!.]?$/i.test(text)) {
      return {
        category: "alert",
        label: "Match aborted",
        isBotReply: true,
        attention: "required",
        attentionLabel: "Manual intervention",
      };
    }
    if (/^(?:Closed the match|The match was disbanded)[!.]?$/i.test(text)) {
      return {
        category: "alert",
        label: "Room closed",
        isBotReply: true,
      };
    }
    if (/^(?:Changed beatmap to |Beatmap changed to:)/i.test(text)) {
      return { category: "map", label: "Map receipt", isBotReply: true };
    }
    const modsReply =
      /^(?:Enabled .+|Disabled all mods), (enabled|disabled) FreeMod\.?$/i.exec(
        text,
      );
    if (modsReply) {
      const freemod = modsReply[1].toLowerCase() === "enabled";
      return {
        category: "mods",
        label: freemod ? "Mods receipt · FreeMod" : "Mods receipt",
        isBotReply: true,
        ...(freemod
          ? {
              attention: "check" as const,
              attentionLabel: "Check player Mods",
            }
          : {}),
      };
    }
    if (/^Countdown finished[!.]?$/i.test(text)) {
      return {
        category: "timer",
        label: "Timer finished",
        isBotReply: true,
        attention: "check",
        attentionLabel: "Timer ended",
      };
    }
    if (/^Countdown aborted[!.]?$/i.test(text)) {
      return { category: "timer", label: "Timer aborted", isBotReply: true };
    }
    if (/^Countdown ends in /i.test(text)) {
      return { category: "timer", label: "Timer receipt", isBotReply: true };
    }
    if (/^Aborted the match start timer[!.]?$/i.test(text)) {
      return {
        category: "alert",
        label: "Start timer aborted",
        isBotReply: true,
        attention: "check",
        attentionLabel: "Check match start",
      };
    }
    if (/^(?:Match starts in |Queued the match to start in )/i.test(text)) {
      return { category: "match", label: "Start countdown", isBotReply: true };
    }
    if (/^All players are ready[!.]?$/i.test(text)) {
      return {
        category: "match",
        label: "All players ready",
        isBotReply: true,
        attention: "check",
        attentionLabel: "Ready to start",
      };
    }
    if (/^(?:The match has started[!.]?|Good luck, have fun!)$/i.test(text)) {
      return { category: "match", label: "Match started", isBotReply: true };
    }
    if (/^The match has finished[!.]?$/i.test(text)) {
      return {
        category: "match",
        label: "Map finished",
        isBotReply: true,
        attention: "check",
        attentionLabel: "Record score",
      };
    }
    if (ROOM_RECEIPT_PATTERN.test(text)) {
      return { category: "room", label: "Room receipt", isBotReply: true };
    }
    if (PLAYER_RECEIPT_PATTERN.test(text)) {
      return { category: "player", label: "Player receipt", isBotReply: true };
    }
    return null;
  }

  if (isBpNotice(text)) {
    const bp = /^\[OCLR BP #\d{1,6}\] (WITHDRAW )?(BAN|PICK|TB) /.exec(text);
    if (bp?.[1]) {
      return withStatusAttention(
        {
          category: "alert",
          label: "BP withdrawn",
          isBotReply: false,
          attention: "required",
          attentionLabel: "Manual intervention",
        },
        options.commandStatus,
        options.hasError,
      );
    }
    const action = bp?.[2];
    return withStatusAttention(
      {
        category: "bp-notice",
        label:
          action === "BAN"
            ? "BP ban"
            : action === "PICK"
              ? "BP pick"
              : "BP tiebreaker",
        isBotReply: false,
      },
      options.commandStatus,
      options.hasError,
    );
  }

  if (isScoreNotice(text)) {
    if (text.endsWith("| Awaiting referee ruling")) {
      return withStatusAttention(
        {
          category: "alert",
          label: "Awaiting ruling",
          isBotReply: false,
          attention: "required",
          attentionLabel: "Manual intervention",
        },
        options.commandStatus,
        options.hasError,
      );
    }
    if (text.endsWith("| No next step")) {
      return withStatusAttention(
        {
          category: "alert",
          label: "No next step",
          isBotReply: false,
          attention: "required",
          attentionLabel: "Manual intervention",
        },
        options.commandStatus,
        options.hasError,
      );
    }
    const isTurnNotice = /^\[OCLR SCORE #\d{1,6}\] BP\d{1,4}\s*\|/.test(text);
    return withStatusAttention(
      {
        category: "score-notice",
        label: isTurnNotice ? "Turn notice" : "Score notice",
        isBotReply: false,
      },
      options.commandStatus,
      options.hasError,
    );
  }

  const mp = /^!mp(?:\s+([a-z]+))?(?:\s|$)/i.exec(text);
  if (mp) {
    const verb = mp[1]?.toLowerCase() ?? "";
    if (verb === "map") {
      return withStatusAttention(
        { category: "map", label: "Map", isBotReply: false },
        options.commandStatus,
        options.hasError,
      );
    }
    if (verb === "mods") {
      const freemod = /\bfreemod\b/i.test(text);
      return withStatusAttention(
        {
          category: "mods",
          label: freemod ? "Mods · FreeMod" : "Mods",
          isBotReply: false,
          ...(freemod
            ? {
                attention: "check" as const,
                attentionLabel: "Check player Mods",
              }
            : {}),
        },
        options.commandStatus,
        options.hasError,
      );
    }
    if (verb === "timer") {
      return withStatusAttention(
        { category: "timer", label: "Timer", isBotReply: false },
        options.commandStatus,
        options.hasError,
      );
    }
    if (verb === "aborttimer") {
      return withStatusAttention(
        {
          category: "timer",
          label: "Abort timer",
          isBotReply: false,
          attention: "check",
          attentionLabel: "Timer cancelled",
        },
        options.commandStatus,
        options.hasError,
      );
    }
    if (verb === "start") {
      return withStatusAttention(
        { category: "match", label: "Start match", isBotReply: false },
        options.commandStatus,
        options.hasError,
      );
    }
    if (verb === "abort") {
      return withStatusAttention(
        {
          category: "alert",
          label: "Abort game",
          isBotReply: false,
          attention: "required",
          attentionLabel: "Manual abort",
        },
        options.commandStatus,
        options.hasError,
      );
    }
    if (verb === "close") {
      return withStatusAttention(
        {
          category: "alert",
          label: "Close room",
          isBotReply: false,
          attention: "check",
          attentionLabel: "Close room",
        },
        options.commandStatus,
        options.hasError,
      );
    }
    if (ROOM_VERBS.has(verb)) {
      return withStatusAttention(
        { category: "room", label: "Room setup", isBotReply: false },
        options.commandStatus,
        options.hasError,
      );
    }
    if (PLAYER_VERBS.has(verb)) {
      return withStatusAttention(
        {
          category: "player",
          label: verb === "kick" ? "Kick player" : "Player",
          isBotReply: false,
          ...(verb === "kick"
            ? { attention: "check" as const, attentionLabel: "Manual kick" }
            : {}),
        },
        options.commandStatus,
        options.hasError,
      );
    }
    if (QUERY_VERBS.has(verb)) {
      return withStatusAttention(
        { category: "query", label: "Query", isBotReply: false },
        options.commandStatus,
        options.hasError,
      );
    }
    return withStatusAttention(
      { category: "other", label: "Command", isBotReply: false },
      options.commandStatus,
      options.hasError,
    );
  }

  if (/^!\S/.test(text)) {
    return withStatusAttention(
      { category: "other", label: "Command", isBotReply: false },
      options.commandStatus,
      options.hasError,
    );
  }

  return null;
}

export function deriveWebsiteIrcFlowStatus({
  messages = [],
  commands = [],
  syncError = false,
}: {
  messages?: readonly { sender: string; text: string }[];
  commands?: readonly RefereeIrcBrowserView["commands"][number][];
  syncError?: boolean;
}): WebsiteIrcFlowStatus {
  if (syncError) {
    return {
      intervention: "required",
      interventionLabel: "Manual intervention",
      currentCategory: "alert",
      currentStep: "BP sync paused",
      nextStep: "Check the IRC connection and retry or send commands manually",
    };
  }

  const latestCommand = commands.at(-1);
  if (
    latestCommand &&
    (latestCommand.status === "failed" ||
      latestCommand.status === "unknown" ||
      latestCommand.status === "record_failed")
  ) {
    const h = classifyIrcText(latestCommand.text, {
      commandStatus: latestCommand.status,
      hasError: Boolean(latestCommand.recordError),
    });
    return {
      intervention: "required",
      interventionLabel: "Manual intervention",
      currentCategory: h?.category ?? "alert",
      currentStep: h?.label ?? "Command failed",
      nextStep:
        latestCommand.status === "unknown"
          ? "Check BanchoBot replies in IRC before resending manually"
          : "Inspect the error reason and run the corrected step manually",
    };
  }

  const activeAuto = commands.find(
    (c) =>
      c.status === "queued" || c.status === "sending" || c.status === "sent",
  );
  if (activeAuto) {
    const h = classifyIrcText(activeAuto.text);
    return {
      intervention: "none",
      interventionLabel: activeAuto.automation
        ? "Auto running"
        : "Awaiting reply",
      currentCategory: h?.category ?? "other",
      currentStep: h?.label ?? "Command",
      nextStep:
        activeAuto.status === "sent"
          ? "Waiting for BanchoBot confirmation"
          : "Dispatching queued command to OCLR IRC",
    };
  }

  let latest: { text: string; highlight: RefereeCommandHighlight } | null =
    null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const line = messages[i];
    const isBot = line.sender.toLowerCase() === "banchobot";
    const highlight = classifyIrcText(line.text, { isBot });
    if (!highlight || highlight.category === "query") continue;
    latest = { text: line.text, highlight };
    break;
  }

  if (!latest && latestCommand) {
    const highlight = classifyIrcText(latestCommand.text, {
      commandStatus: latestCommand.status,
    });
    if (highlight) latest = { text: latestCommand.text, highlight };
  }

  if (!latest) {
    return {
      intervention: "none",
      interventionLabel: "Idle",
      currentCategory: "query",
      currentStep: "No room commands yet",
      nextStep: "Create or join a room, or record a BP step to start sync",
    };
  }

  const { text, highlight } = latest;
  if (highlight.attention === "required") {
    return {
      intervention: "required",
      interventionLabel: "Manual intervention",
      currentCategory: highlight.category,
      currentStep: highlight.label,
      nextStep:
        highlight.label === "Bancho error"
          ? "Check the BanchoBot error and send a corrected command manually"
          : "Check room state and decide whether to intervene manually",
    };
  }

  switch (highlight.category) {
    case "bp-notice":
      return {
        intervention: "none",
        interventionLabel: "On track",
        currentCategory: "bp-notice",
        currentStep: highlight.label,
        nextStep:
          highlight.label === "BP ban"
            ? "Waiting for auto map change and next-turn timer"
            : "Waiting for auto map, Mods, and preparation timer",
      };
    case "score-notice":
      if (text.endsWith("| Series complete")) {
        return {
          intervention: "check",
          interventionLabel: "Series complete",
          currentCategory: "score-notice",
          currentStep: "Series complete",
          nextStep: "Verify the final score, then close the room (!mp close)",
        };
      }
      return {
        intervention: "none",
        interventionLabel: "On track",
        currentCategory: "score-notice",
        currentStep: highlight.label,
        nextStep: "Waiting for the next BP action or team preparation",
      };
    case "map":
      return {
        intervention: "none",
        interventionLabel: "On track",
        currentCategory: "map",
        currentStep: highlight.label,
        nextStep: "Next: apply and verify Mods",
      };
    case "mods": {
      const freemod = highlight.attention === "check";
      return {
        intervention: freemod ? "check" : "none",
        interventionLabel: freemod ? "Check player Mods" : "On track",
        currentCategory: "mods",
        currentStep: highlight.label,
        nextStep: freemod
          ? "Verify individual player Mods manually, then start when ready"
          : "Wait for prep timer and all players ready, then start",
      };
    }
    case "timer":
      if (highlight.label === "Timer finished") {
        return {
          intervention: "check",
          interventionLabel: "Check intervention",
          currentCategory: "timer",
          currentStep: "Timer finished",
          nextStep: "Check player readiness to decide whether to start or rule",
        };
      }
      return {
        intervention: "none",
        interventionLabel: "On track",
        currentCategory: "timer",
        currentStep: highlight.label,
        nextStep: "Wait for timer end or all players ready",
      };
    case "match":
      if (highlight.label === "All players ready") {
        return {
          intervention: "check",
          interventionLabel: "Ready to start",
          currentCategory: "match",
          currentStep: "All players ready",
          nextStep: "Verify map, Mods, and roster, then send !mp start",
        };
      }
      if (highlight.label === "Map finished") {
        return {
          intervention: "check",
          interventionLabel: "Record score",
          currentCategory: "match",
          currentStep: "Map finished",
          nextStep: "Record the score in the BP stage and check the next turn",
        };
      }
      return {
        intervention: "none",
        interventionLabel: "No manual action",
        currentCategory: "match",
        currentStep: highlight.label,
        nextStep: "Wait for map completion, then record the score",
      };
    case "room":
      return {
        intervention: "none",
        interventionLabel: "On track",
        currentCategory: "room",
        currentStep: highlight.label,
        nextStep: "Verify room name, mode, and referees, then invite players",
      };
    case "player":
      return {
        intervention: "none",
        interventionLabel: "On track",
        currentCategory: "player",
        currentStep: highlight.label,
        nextStep: "Verify both rosters and slots before starting BP",
      };
    default:
      return {
        intervention: highlight.attention ?? "none",
        interventionLabel: highlight.attentionLabel ?? "On track",
        currentCategory: highlight.category,
        currentStep: highlight.label,
        nextStep: "Check room state and continue to the next step",
      };
  }
}
