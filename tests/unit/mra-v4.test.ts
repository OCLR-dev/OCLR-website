import { describe, expect, it } from "vitest";
import {
  calculateMraV4,
  type MraV4Game,
  type MraV4Score,
} from "@/lib/mra-v4";

function score(
  userId: number,
  total: number,
  options: Partial<MraV4Score> = {},
): MraV4Score {
  return {
    userId,
    teamId: userId <= 2 ? "a" : "b",
    total,
    rawTotal: options.rawTotal ?? total,
    accuracy: 0.98,
    combo: 900,
    mods: [],
    ...options,
  };
}

function game(
  id: number,
  scores: MraV4Score[],
  options: Partial<MraV4Game> = {},
): MraV4Game {
  return {
    gameId: id,
    teamIds: ["a", "b"],
    winnerTeamId: "a",
    maxCombo: 1000,
    scores,
    ...options,
  };
}

describe("MRA v4 guidance", () => {
  it("keeps combo and accuracy as the guidance for non-ScoreV2 games", () => {
    const scores = [score(1, 100), score(2, 999_999), score(3, 50)];
    const baseline = calculateMraV4([game(1, scores)]);
    const differentTotals = calculateMraV4([
      game(
        1,
        scores.map((row) => ({
          ...row,
          total: row.total + 500_000,
          rawTotal: row.total + 500_000,
        })),
      ),
    ]);
    expect(differentTotals.players).toEqual(baseline.players);
  });

  it("uses the average counted ScoreV2 total as the guidance", () => {
    const report = calculateMraV4([
      game(1, [score(1, 300_000), score(2, 200_000), score(3, 100_000)], {
        scoringType: "scorev2",
      }),
    ]);
    const ara = new Map(report.players.map((row) => [row.userId, row.ara]));
    expect(ara.get(1)).toBe(1.5);
    expect(ara.get(2)).toBe(1);
    expect(ara.get(3)).toBe(0.5);
  });

  it("uses the stored EZ-adjusted total for ScoreV2", () => {
    const report = calculateMraV4([
      game(
        1,
        [
          score(1, 150_000, { rawTotal: 100_000, mods: ["EZ"] }),
          score(2, 100_000, { rawTotal: 100_000 }),
        ],
        { scoringType: "scorev2", storedEzMultiplier: 1.5 },
      ),
    ]);
    const ara = new Map(report.players.map((row) => [row.userId, row.ara]));
    expect(ara.get(1)).toBe(1.2);
    expect(ara.get(2)).toBe(0.8);
  });

  it("applies the edition EZ multiplier, defaulting to 1.5", () => {
    const scores = [
      score(1, 300_000, { mods: ["EZ"] }),
      score(2, 300_000, { mods: [] }),
    ];
    for (const options of [
      {},
      { scoringType: "scorev2", storedEzMultiplier: 1 },
    ] as const) {
      const report = calculateMraV4([game(1, scores, options)]);
      const ara = new Map(report.players.map((row) => [row.userId, row.ara]));
      expect(ara.get(1)).toBe(1.2);
      expect(ara.get(2)).toBe(0.8);
    }
  });

  it("reads the edition EZ multiplier instead of hardcoding 1.5", () => {
    const report = calculateMraV4([
      game(
        1,
        [
          score(1, 300_000, { mods: ["EZ"] }),
          score(2, 300_000, { mods: [] }),
        ],
        { ezScoreMultiplier: 2 },
      ),
    ]);
    const ara = new Map(report.players.map((row) => [row.userId, row.ara]));
    expect(ara.get(1)).toBeCloseTo(4 / 3, 12);
    expect(ara.get(2)).toBeCloseTo(2 / 3, 12);
  });

  it("does not add a mod bonus in either scoring mode", () => {
    const scores = [score(1, 300_000), score(2, 200_000), score(3, 100_000)];
    const mra = (rows: ReturnType<typeof calculateMraV4>) =>
      rows.players.map((row) => row.mra);
    const hd = (row: MraV4Score) => ({ ...row, mods: ["HD"] });
    const scoreV2 = (rows: MraV4Score[]) =>
      mra(calculateMraV4([game(1, rows, { scoringType: "scorev2" })]));
    const other = (rows: MraV4Score[]) =>
      mra(calculateMraV4([game(1, rows)]));

    expect(scoreV2(scores.map(hd))).toEqual(scoreV2(scores));
    expect(other(scores.map(hd))).toEqual(other(scores));
  });

  it("rates ScoreV2 without accuracy, combo or maximum-combo data", () => {
    const report = calculateMraV4([
      game(
        1,
        [
          score(1, 300_000, { accuracy: null, combo: null }),
          score(2, 200_000, { accuracy: null, combo: null }),
          score(3, 100_000, { accuracy: null, combo: null }),
        ],
        { scoringType: "scorev2", maxCombo: 0 },
      ),
    ]);
    expect(report.mapCount).toBe(1);
    expect(report.skippedMaps).toBe(0);
    expect(report.scoreCount).toBe(3);
  });

  it("drops ScoreV2 rows below the counted-score floor", () => {
    const report = calculateMraV4([
      game(
        1,
        [
          score(1, 300_000),
          score(2, 200_000),
          score(3, 0),
          score(4, 2_100, { rawTotal: 1_400 }),
        ],
        { scoringType: "scorev2" },
      ),
    ]);
    expect(report.scoreCount).toBe(2);
    expect(report.players.map((row) => row.userId).sort()).toEqual([1, 2]);
  });

  it("keeps the maximum-combo requirement for other scoring modes", () => {
    const report = calculateMraV4([
      game(1, [score(1, 100_000)], { maxCombo: 0 }),
    ]);
    expect(report.mapCount).toBe(0);
    expect(report.skippedMaps).toBe(1);
  });
});
