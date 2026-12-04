import type { RefereeWorkspace } from "./referee-workspace";
import { resolveRefereeActor, type RefereeEvent } from "./referee-model";
import { refereeTeamSide } from "./referee-team-side";

export const bpSyncSteps = [
  "notice",
  "map",
  "mods",
  "turn",
  "turn_timer",
  "prepare_timer",
] as const;
export type BpSyncStep = (typeof bpSyncSteps)[number];
export type BpPlanItem = { step: BpSyncStep; text: string };
export const pickPreparationTimer = "!mp timer 120";

type Turn = {
  index: number;
  kind: "ban" | "pick" | "tb";
  teamId: string | null;
};
export function decisionTimer(kind: Turn["kind"], openingTurn: boolean) {
  if (kind === "ban") return "!mp timer 60";
  return kind === "pick" && !openingTurn ? "!mp timer 90" : null;
}

function nextPrompt(w: RefereeWorkspace, step: Turn) {
  if (step.kind === "tb") return "Next: TB";
  const team = w.teams.find((item) => item.id === step.teamId);
  const side = refereeTeamSide(w.fixture, step.teamId);
  if (!team || side === "neutral") return null;
  return `Next: ${step.kind.toUpperCase()} ${side.toUpperCase()} ${scoreTeamName(team.name, "Team")}`;
}

// Use the existing score-notice wire format understood by the desktop client.
// BP<n> identifies a turn rather than a selected map.
export function bpTurnNotice(
  w: RefereeWorkspace,
  step: Turn,
  score = w.projection.score,
) {
  const prompt = nextPrompt(w, step);
  const { homeTeamId, awayTeamId } = w.fixture;
  if (!prompt || !homeTeamId || !awayTeamId) return null;
  const number = step.index + 1;
  const text = `[OCLR SCORE #${number}] BP${number} | RED ${score[homeTeamId] ?? 0} - ${score[awayTeamId] ?? 0} BLUE | ${prompt}`;
  return isScoreNotice(text) ? text : null;
}

export function isSavedTurnNotice(w: RefereeWorkspace, text: string) {
  const number = /^\[OCLR SCORE #([1-9]\d{0,2})\] BP\1 \|/.exec(text)?.[1];
  if (
    !number ||
    !w.session ||
    !w.canRecord ||
    w.session.dependencyFingerprint !== w.dependencyFingerprint
  )
    return false;
  const index = Number(number) - 1;
  const step = w.session.basis.policy?.steps[index];
  if (!step || (w.session.basis.skipBans && step.kind === "ban")) return false;
  const teamId = resolveRefereeActor(
    step.actor,
    w.session,
    w.session.basis.teamIds,
  );
  return bpTurnNotice(w, { index, kind: step.kind, teamId }) === text;
}

/** Timers apply to the saved transition only. Recheck again just before dispatch. */
export function bpFollowUp(
  w: RefereeWorkspace,
  event: RefereeEvent,
): BpPlanItem[] {
  const p = event.payload;
  if (
    w.projection.complete ||
    w.events.some(
      (later) =>
        later.ordinal > event.ordinal &&
        !["settings_saved", "ex_declared"].includes(later.payload.type) &&
        !(
          p.type === "order_set" &&
          later.payload.type === "order_set" &&
          p.firstBanTeamId === later.payload.firstBanTeamId &&
          p.firstPickTeamId === later.payload.firstPickTeamId &&
          Boolean(p.skipBans) === Boolean(later.payload.skipBans)
        ) &&
        !(
          p.type === "attempt_resolved" &&
          later.payload.type === "attempt_resolved" &&
          p.attemptId === later.payload.attemptId &&
          p.status === later.payload.status &&
          p.winnerTeamId === later.payload.winnerTeamId
        ),
    )
  )
    return [];
  if (p.type === "selection_recorded" && p.kind !== "ban") {
    const pick = w.projection.activeSelections.at(-1);
    return pick?.id === event.id &&
      pick.attempts.length === 1 &&
      pick.attempts[0].status === "pending"
      ? [{ step: "prepare_timer", text: pickPreparationTimer }]
      : [];
  }
  const next = w.projection.nextStep;
  if (!next || w.projection.issues.length) return [];
  const afterResult = p.type === "attempt_resolved";
  if (afterResult) {
    if (
      w.projection.lastSelectionId !== p.pickId ||
      !scoreNoticeSource(w, event)
    )
      return [];
  } else if (p.type === "order_set") {
    if (w.projection.activeSelections.length) return [];
  } else if (
    p.type !== "selection_recorded" ||
    w.projection.lastSelectionId !== event.id
  )
    return [];
  const notice = bpTurnNotice(w, next);
  if (!notice) return [];
  const plan: BpPlanItem[] = afterResult
    ? []
    : [{ step: "turn", text: notice }];
  const timer = decisionTimer(next.kind, p.type === "order_set");
  if (timer) plan.push({ step: "turn_timer", text: timer });
  return plan;
}
export type BpSyncMetadata = {
  eventId: string;
  selectionId: string;
  step: BpSyncStep;
  predecessorId: string | null;
  withdrawn: boolean;
};
/** Fixed-prefix, one-line notice. This cannot become a Bancho or raw IRC command. */
export function isBpNotice(text: string) {
  return (
    /^\[OCLR BP #\d{1,6}\] (?:WITHDRAW )?(?:BAN|PICK|TB) [A-Z]{2}\d{1,4} \| [^|\p{Cc}\p{Cf}\u2028\u2029]{1,64} \| https:\/\/osu\.ppy\.sh\/b\/[1-9]\d{0,9}$/u.test(
      text,
    ) && new TextEncoder().encode(text).length <= 380
  );
}

export const scoreNoticePrefix = "[OCLR SCORE #";
const scoreNoticeMaxLength = 300;
const scoreNoticeMaxBytes = 380;
const scoreNoticeEncoder = new TextEncoder();

export function isScoreNotice(text: string) {
  return (
    text.length <= scoreNoticeMaxLength &&
    /^\[OCLR SCORE #\d{1,6}\] [A-Z]{2}\d{1,4} \| [^|\p{Cc}\p{Cf}\u2028\u2029]{1,80} \d+ - \d+ [^|\p{Cc}\p{Cf}\u2028\u2029]{1,80} \| (?:Next: (?:BAN|PICK) (?:RED|BLUE) [^|\p{Cc}\p{Cf}\u2028\u2029]{1,48}|Next: TB|Series complete|No next step|Awaiting referee ruling)(?![\s\S])/u.test(
      text,
    ) &&
    scoreNoticeEncoder.encode(text).length <= scoreNoticeMaxBytes
  );
}

function scoreTeamName(
  name: string,
  fallback: string,
  budget?: { bytes: number; length: number },
) {
  const characters = Array.from(
    name.replace(/[|\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").trim(),
  ).slice(0, budget ? 80 : 48);
  if (!budget) return characters.join("").trimEnd() || fallback;

  let remainingBytes = budget.bytes;
  let label = "";
  for (const character of characters) {
    remainingBytes -= scoreNoticeEncoder.encode(character).length;
    if (remainingBytes < 0 || label.length + character.length > budget.length)
      break;
    label += character;
  }
  return label.trimEnd() || fallback;
}

export function scoreNoticeSource(
  workspace: RefereeWorkspace,
  event: RefereeEvent,
  namedScore = false,
) {
  const outcome = event.payload;
  if (outcome.type !== "attempt_resolved") return null;
  const { projection, teams } = workspace;
  if (teams.length !== 2) return null;
  const selection = projection.activeSelections.find(
    (item) => item.id === outcome.pickId,
  );
  const attempt = selection?.attempts.at(-1);
  const map = workspace.maps.find((item) => item.id === selection?.entryId);
  if (
    !map ||
    selectionSyncSuperseded(workspace, event, outcome.pickId) ||
    !attempt ||
    attempt.id !== outcome.attemptId ||
    attempt.status !== outcome.status ||
    attempt.winnerTeamId !== outcome.winnerTeamId ||
    (outcome.status !== "completed" &&
      !(
        outcome.status === "tied" &&
        workspace.session?.basis.tiedMapPolicy === "count_as_draw"
      )) ||
    workspace.events.some(
      ({ ordinal, payload }) =>
        ordinal > event.ordinal &&
        payload.type === "attempt_resolved" &&
        payload.attemptId === outcome.attemptId &&
        (payload.status !== outcome.status ||
          payload.winnerTeamId !== outcome.winnerTeamId),
    )
  )
    return null;

  const { homeTeamId, awayTeamId } = workspace.fixture;
  const home = teams.find((team) => team.id === homeTeamId);
  const away = teams.find((team) => team.id === awayTeamId);
  if (!home || !away) return null;
  const next = projection.nextStep;
  let prompt = "Awaiting referee ruling";
  if (projection.complete) prompt = "Series complete";
  else if (!next) prompt = "No next step";
  else if (!projection.issues.length)
    prompt = nextPrompt(workspace, next) ?? prompt;
  const header = `${scoreNoticePrefix}${event.ordinal}] ${map.category}${map.position} | `;
  const score = ` ${projection.score[home.id] ?? 0} - ${projection.score[away.id] ?? 0} `;
  const footer = ` | ${prompt}`;
  let red = "RED",
    blue = "BLUE";
  if (namedScore) {
    const rest = header + score + footer;
    const budget = {
      bytes: Math.floor(
        (scoreNoticeMaxBytes - scoreNoticeEncoder.encode(rest).length) / 2,
      ),
      length: Math.floor((scoreNoticeMaxLength - rest.length) / 2),
    };
    red = scoreTeamName(home.name, red, budget);
    blue = scoreTeamName(away.name, blue, budget);
  }
  const text = header + red + score + blue + footer;
  return isScoreNotice(text) ? text : null;
}
/** Restoring history must not reactivate pending IRC commands from before the correction. */
export function selectionSyncSuperseded(
  workspace: RefereeWorkspace,
  event: RefereeEvent,
  selectionId: string,
) {
  return workspace.events.some(
    ({ ordinal, payload }) =>
      ordinal > event.ordinal &&
      (payload.type === "selection_voided" ||
        payload.type === "selection_restored") &&
      payload.selectionId === selectionId,
  );
}

export function bpSyncSource(workspace: RefereeWorkspace, eventId: string) {
  const event = workspace.events.find((e) => e.id === eventId);
  if (!event) return null;
  const withdrawn = event.payload.type === "selection_voided";
  const selectionId =
    event.payload.type === "selection_recorded"
      ? event.id
      : event.payload.type === "selection_voided"
        ? event.payload.selectionId
        : null;
  const selection = workspace.projection.selections.find(
    (s) => s.id === selectionId,
  );
  const map = workspace.maps.find((m) => m.id === selection?.entryId);
  if (!selection || !map || !selectionId) return null;
  const team =
    workspace.teams.find((t) => t.id === selection.teamId)?.name ?? "TB";
  const name =
    Array.from(team.replace(/[|\p{Cc}\p{Cf}\u2028\u2029]/gu, " ").trim())
      .slice(0, 48)
      .join("") || "Team";
  const text = `[OCLR BP #${event.ordinal}] ${withdrawn ? "WITHDRAW " : ""}${selection.kind.toUpperCase()} ${map.category}${map.position} | ${name} | https://osu.ppy.sh/b/${map.beatmapId}`;
  return isBpNotice(text)
    ? { event, selection, map, selectionId, withdrawn, text }
    : null;
}
