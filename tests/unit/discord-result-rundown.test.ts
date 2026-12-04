import { expect, it } from "vitest";
import { resultRundown } from "@/lib/discord-result-rundown";
import type { RefereeSelection } from "@/lib/referee-model";

it("keeps interleaved bans and awarded attempts in order, even after a void or replay", () => {
  function selection(
    kind: RefereeSelection["kind"],
    beatmapId: number,
    teamId: string | null,
  ): RefereeSelection {
    return {
      id: String(beatmapId),
      entryId: String(beatmapId),
      stepIndex: beatmapId,
      kind,
      teamId,
      category: "NM",
      beatmapId,
      voided: false,
      attempts: [],
    };
  }
  const pick = {
    ...selection("pick", 2, "r"),
    attempts: [
      {
        id: "initial",
        number: 1,
        status: "aborted" as const,
        winnerTeamId: null,
      },
      {
        id: "replay",
        number: 2,
        status: "completed" as const,
        winnerTeamId: "b",
      },
    ],
  };
  const tb = {
    ...selection("tb", 4, null),
    attempts: [
      { id: "tb", number: 1, status: "tied" as const, winnerTeamId: null },
    ],
  };
  const history = [
    selection("ban", 1, "b"),
    { ...selection("ban", 5, "r"), voided: true },
    pick,
    selection("ban", 3, "r"),
    tb,
  ];
  const reviewed: Parameters<typeof resultRundown>[0] = {
    teamIds: ["r", "b"],
    games: [],
    referee: {
      revision: 18,
      games: [
        {
          attemptId: "replay",
          beatmapId: 2,
          category: "NM",
          winnerTeamId: "b",
        },
        { attemptId: "tb", beatmapId: 4, category: "TB", winnerTeamId: null },
      ],
    },
    poolSnapshot: {
      poolId: "pool",
      fmMode: null,
      fmRestrictions: "",
      entries: [1, 2, 3, 4].map((n) => ({
        category: n === 4 ? "TB" : "NM",
        position: n === 4 ? 1 : n,
        beatmapId: n,
      })),
    },
  };
  expect(resultRundown(reviewed, history, "pool")).toEqual({
    hasSelections: true,
    rows: [
      { kind: "ban", slot: "NM1", side: "blue", winner: null, score: null },
      { kind: "pick", slot: "NM2", side: "red", winner: "blue", score: [0, 1] },
      { kind: "ban", slot: "NM3", side: "red", winner: null, score: null },
      { kind: "tb", slot: "TB", side: null, winner: null, score: [0, 1] },
    ],
  });
  const unavailable = resultRundown(reviewed, history.slice(0, -1), undefined);
  expect(unavailable.hasSelections).toBe(false);
  expect(unavailable.rows.map((g) => [g.kind, g.slot, g.score])).toEqual([
    ["game", "#2", [0, 1]],
    ["game", "#4", [0, 1]],
  ]);
});
