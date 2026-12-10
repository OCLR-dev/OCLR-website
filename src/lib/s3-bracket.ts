import {
  completeArchiveKnockoutPaths,
  type ArchiveKnockoutInputs,
} from "./archive-knockout-paths";
import type { ResolvedMatch } from "./bracket-model";

export const s3KnockoutOrder = [
  "ko-a1",
  "ko-a3",
  "ko-b2",
  "ko-b4",
  "ko-a5",
  "ko-b7",
  "ko-b6",
  "ko-b8",
  "ko-b9",
  "ko-a10",
];
export function isS3Source(url: string) {
  return /^https:\/\/docs\.google\.com\/spreadsheets\/d\/1o4asx7nZQTAWwNjK_TyB_aq2ZWD471BHAxcdLp-TPAo(?:\/edit)?$/.test(
    url,
  );
}

// Reconstructed from the saved competitors/outcomes; see
// docs/s3-bracket-reconstruction.md. No dates, seed tie-breaks or reset
// fixtures are invented. Keep reference semantics rather than official slots.
const inputs: ArchiveKnockoutInputs = {
  "ko-a5": [
    ["ko-a1", "winner"],
    ["ko-a3", "winner"],
  ],
  "ko-b7": [
    ["ko-a1", "loser"],
    ["ko-b2", "winner"],
  ],
  "ko-b6": [
    ["ko-a3", "loser"],
    ["ko-b4", "winner"],
  ],
  "ko-b8": [
    ["ko-b7", "winner"],
    ["ko-b6", "winner"],
  ],
  "ko-b9": [
    ["ko-a5", "loser"],
    ["ko-b8", "winner"],
  ],
  "ko-a10": [
    ["ko-a5", "winner"],
    ["ko-b9", "winner"],
  ],
};
export function completeS3Paths(matches: ResolvedMatch[]): boolean {
  return completeArchiveKnockoutPaths(matches, s3KnockoutOrder, inputs);
}
