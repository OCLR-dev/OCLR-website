import { describe, expect, it } from "vitest";
import maxCombos from "../../src/data/beatmap-max-combos.json";
import type { PublicArchiveStatistics } from "../../src/lib/archive-statistics-reads";
import type { StatisticsPlay } from "../../src/lib/archive-statistics-model";
import { projectPlayerLeaderboard } from "../../src/lib/player-leaderboard-projector";
import { edition } from "../fixtures/edition";

const beatmapId = Number(Object.keys(maxCombos.combos)[0]);

function play(
  gameId: number,
  osuId: number,
  teamId: string,
  score: number,
): StatisticsPlay {
  return {
    fixtureId: `fixture-${gameId}`,
    mpId: gameId,
    gameId,
    stage: "Group",
    beatmapId,
    title: "Synthetic map",
    slot: "NM1",
    at: "2024-01-01T00:00:00Z",
    osuId,
    teamId,
    score,
    scoringType: "score",
    accuracy: score > 0 ? 0.98 : 0,
    combo: score > 0 ? 60 : 0,
    passed: true,
    mods: [],
    hits: undefined,
    relative: null,
  };
}

function statistics(
  slug: string,
  players: PublicArchiveStatistics["players"],
  teams: PublicArchiveStatistics["teams"],
  plays: StatisticsPlay[],
): PublicArchiveStatistics {
  return {
    slug,
    archiveKey: "synthetic",
    players,
    teams,
    stages: [],
    fixtures: [],
    publishedAt: null,
    mpTotal: 0,
    mpCovered: 0,
    plays,
    matchDetails: [],
  };
}

describe("player leaderboard roster roles", () => {
  it("skips a coach's lobby records but keeps the same user's player season", async () => {
    const s7 = statistics(
      "s7",
      [
        { osuId: 1, username: "Player", teamId: "a", role: "player", tier: 1 },
        { osuId: 2, username: "Dual", teamId: "a", role: "coach", tier: null },
        {
          osuId: 3,
          username: "Opponent",
          teamId: "b",
          role: "player",
          tier: 2,
        },
      ],
      [
        { id: "a", name: "Team A" },
        { id: "b", name: "Team B" },
      ],
      [play(1, 1, "a", 0), play(1, 2, "a", 0), play(1, 3, "b", 5000)],
    );
    const s8 = statistics(
      "s8",
      [
        { osuId: 2, username: "Dual", teamId: "c", role: "player", tier: 1 },
        {
          osuId: 4,
          username: "Teammate",
          teamId: "d",
          role: "player",
          tier: 2,
        },
        { osuId: 5, username: "Coach", teamId: "c", role: "coach", tier: null },
      ],
      [
        { id: "c", name: "Team C" },
        { id: "d", name: "Team D" },
      ],
      [play(2, 2, "c", 3000), play(2, 5, "c", 0), play(2, 4, "d", 4000)],
    );
    const saved = new Map([
      ["s7", s7],
      ["s8", s8],
    ]);
    const result = await projectPlayerLeaderboard(
      [
        { ...edition, slug: "s7" },
        { ...edition, slug: "s8" },
      ],
      async (slug) => saved.get(slug)!,
    );
    const rows = new Map(result.players.map((row) => [row.osuId, row]));

    // A coach with only lobby records is not a ranked player.
    expect(rows.has(5)).toBe(false);
    // A rostered player with no counted score stays, showing no valid data.
    expect(rows.get(1)?.appearances).toBe(0);
    expect(rows.get(1)?.rws).toBeNull();
    // The same user's player season still counts; their coach season does not.
    expect(rows.get(2)?.appearances).toBe(1);
    expect(rows.get(2)?.losses).toBe(1);
    expect(rows.get(2)?.team).toBe("Team C");
    expect(rows.get(2)?.participation).toBe(1);
    expect(rows.get(3)?.appearances).toBe(1);
    expect(rows.get(4)?.appearances).toBe(1);
    expect(result.players).toHaveLength(4);
  });
});
