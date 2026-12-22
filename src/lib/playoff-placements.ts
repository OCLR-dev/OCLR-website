import type { PlayoffVersion } from "./playoff-format";
import { seasonSettings } from "./season-settings";

export type PlayoffPlacementSlot = {
  match: string;
  outcome: "winner" | "loser";
  line?: "champion";
};

export type PlayoffPlacement = {
  id: string;
  label: string;
  anchor: string;
  side: "below" | "right";
  slots: readonly PlayoffPlacementSlot[];
};

const placements = new Map<PlayoffVersion, readonly PlayoffPlacement[]>([
  [
    "four-groups-v1",
    [
      {
        id: "placement-9-12",
        label: "9-12",
        anchor: "L6",
        side: "below",
        slots: [
          { match: "L1", outcome: "loser" },
          { match: "L2", outcome: "loser" },
          { match: "L3", outcome: "loser" },
          { match: "L4", outcome: "loser" },
        ],
      },
      {
        id: "placement-7-8",
        label: "7-8",
        anchor: "L8",
        side: "below",
        slots: [
          { match: "L5", outcome: "loser" },
          { match: "L6", outcome: "loser" },
        ],
      },
      {
        id: "placement-5-6",
        label: "5-6",
        anchor: "L9",
        side: "below",
        slots: [
          { match: "L7", outcome: "loser" },
          { match: "L8", outcome: "loser" },
        ],
      },
      {
        id: "placement-4",
        label: "4",
        anchor: "L10",
        side: "below",
        slots: [{ match: "L9", outcome: "loser" }],
      },
      {
        id: "placement-3",
        label: "3",
        anchor: "GF",
        side: "below",
        slots: [{ match: "L10", outcome: "loser" }],
      },
      {
        id: "placement-1",
        label: "1",
        anchor: "GF",
        side: "right",
        slots: [{ match: "GF", outcome: "winner", line: "champion" }],
      },
      {
        id: "placement-2",
        label: "2",
        anchor: "GF",
        side: "right",
        slots: [{ match: "GF", outcome: "loser" }],
      },
    ],
  ],
]);

export function playoffPlacements(
  slug: string,
  version?: PlayoffVersion,
): readonly PlayoffPlacement[] | undefined {
  return placements.get(version ?? seasonSettings({ slug }).playoffs);
}
