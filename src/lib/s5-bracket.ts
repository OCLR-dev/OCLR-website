import {
  completeArchiveKnockoutPaths,
  type ArchiveKnockoutInputs,
} from "./archive-knockout-paths";
import type { ResolvedMatch } from "./bracket-model";

export const s5KnockoutOrder = [
  "a25",
  "a26",
  "b27",
  "b28",
  "wf",
  "b30",
  "b31",
  "b32",
  "lf",
  "gf",
];
export function isS5Source(url: string) {
  return /^https:\/\/docs\.google\.com\/spreadsheets\/d\/100CrQhmcX3lQ_7yn4xcP3cC316A7t35wK6kGfSW2tyM(?:\/edit)?$/.test(
    url,
  );
}

// Reconstructed from the saved competitors/outcomes; see
// docs/s5-final-placements-analysis.md. No dates, seed tie-breaks or reset
// fixtures are invented. Keep reference semantics rather than official slots.
const inputs: ArchiveKnockoutInputs = {
  wf: [
    ["a25", "winner"],
    ["a26", "winner"],
  ],
  b30: [
    ["a26", "loser"],
    ["b27", "winner"],
  ],
  b31: [
    ["a25", "loser"],
    ["b28", "winner"],
  ],
  b32: [
    ["b30", "winner"],
    ["b31", "winner"],
  ],
  lf: [
    ["wf", "loser"],
    ["b32", "winner"],
  ],
  gf: [
    ["wf", "winner"],
    ["lf", "winner"],
  ],
};
export function completeS5Paths(matches: ResolvedMatch[]): boolean {
  return completeArchiveKnockoutPaths(matches, s5KnockoutOrder, inputs);
}
