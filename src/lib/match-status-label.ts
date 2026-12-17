import type { ResolvedMatch } from "./bracket-model";

export function hasBothBracketTeams(match: ResolvedMatch) {
  // Resolved winner/loser slots retain their origin for bracket connectors.
  return match.slots.every((slot) => slot.kind === "team" || !!slot.teamId);
}

const ABBREVIATIONS: Record<string, string> = {
  pending: "PDG",
  scheduled: "SCH",
  live: "INP",
  completed: "CMP",
  ended: "END",
  cancelled: "CCL",
};

/** English status badges use short labels so card titles keep their width. */
export function displayStatusLabel(
  label: string,
  tone: string | undefined,
  locale: string | undefined,
) {
  if (!locale?.toLowerCase().startsWith("en") || !tone) return label;
  return ABBREVIATIONS[tone] ?? label;
}
