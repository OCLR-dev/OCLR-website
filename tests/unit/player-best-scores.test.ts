import { describe, expect, it } from "vitest";
import {
  derivePlayerPp,
  normalizePlayerBestScores,
  playcountBonusPp,
} from "../../src/lib/player-best-scores-model";

function rawScore(index: number, pp: number | null) {
  return {
    id: 1000 + index,
    beatmap: {
      id: 2000 + index,
      version: `difficulty ${index}`,
      difficulty_rating: 6.5,
    },
    beatmapset: {
      id: 3000 + index,
      artist: "artist",
      title: `title ${index}`,
    },
    pp,
    accuracy: 0.99,
    max_combo: 900,
    rank: "S",
    ended_at: "2026-01-02T03:04:05Z",
    mods: [{ acronym: "HD" }, { acronym: "hd" }],
  };
}

describe("best-score pp derivation", () => {
  it("uses the provider weight and normalizes identity fields", () => {
    const scores = normalizePlayerBestScores([
      { ...rawScore(0, 100), weight: { percentage: 100, pp: 100 } },
      { ...rawScore(1, 80), weight: { percentage: 95, pp: 76 } },
    ]);
    expect(scores).toHaveLength(2);
    expect(scores[0]).toMatchObject({
      scoreId: 1000,
      beatmapId: 2000,
      title: "title 0",
      mods: ["HD"],
      pp: 100,
      weightedPp: 100,
    });
    expect(derivePlayerPp(scores, 1000)).toMatchObject({
      basePp: 176,
      bonusPp: expect.any(Number),
      derivedPp: expect.any(Number),
    });
  });

  it("falls back to 0.95^index and skips scores without pp", () => {
    const scores = normalizePlayerBestScores([
      { ...rawScore(0, 100) },
      { ...rawScore(1, null) },
      { ...rawScore(2, 50) },
    ]);
    expect(scores.map((score) => score.weightedPp)).toEqual([
      100,
      50 * 0.95 ** 2,
    ]);
  });

  it("caps the playcount bonus and leaves the estimate unknown without it", () => {
    expect(playcountBonusPp(0)).toBe(0);
    expect(playcountBonusPp(10_000)).toBeCloseTo(416.6667, 4);
    expect(playcountBonusPp(null)).toBeNull();
    expect(
      derivePlayerPp(normalizePlayerBestScores([rawScore(0, 100)]), null),
    ).toEqual({ basePp: 100, bonusPp: null, derivedPp: null });
  });
});
