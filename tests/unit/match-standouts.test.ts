import { describe, expect, it } from "vitest";
import {
  compareStandout,
  matchPerformances,
  standoutBand,
  standoutPlacement,
  standoutPlayCounts,
  teamStandouts,
  type MatchStandout,
} from "../../src/lib/match-standouts-model";

const population = [7, 6, 5, 4, 3, 2, 1];

type StandoutPlay = Parameters<typeof standoutPlayCounts>[0][number];
function play(
  score: Partial<StandoutPlay["score"]> = {},
  game: Partial<StandoutPlay["game"]> = {},
): StandoutPlay {
  return {
    game: { mode: "osu", mods: [], modsKnown: true, ...game },
    score: {
      hits: { great: 100, ok: 0, meh: 0, miss: 0 },
      passed: true,
      mods: [],
      modsKnown: true,
      ...score,
    },
  };
}

describe("match standout grade and mod counts", () => {
  it("groups grades, distinguishes silver grades and includes recorded failures", () => {
    const sHits = { great: 95, ok: 5, meh: 0, miss: 0 };
    const { grades } = standoutPlayCounts([
      play(),
      play(),
      play({ mods: ["HD"] }),
      play({ hits: sHits }),
      play({ hits: sHits }, { mods: ["FL"] }),
      play({ passed: false }),
    ]);
    expect(grades).toEqual([
      { grade: "SSH", count: 1 },
      { grade: "SS", count: 2 },
      { grade: "SH", count: 1 },
      { grade: "S", count: 1 },
      { grade: "F", count: 1 },
    ]);
  });

  it("merges lobby and player mods once per play, excludes NF and sorts by usage", () => {
    const { mods } = standoutPlayCounts([
      play({ mods: ["HR", "hd", "NF"] }, { mods: ["HD"] }),
      play({ mods: ["HD", "NF"] }, { mods: ["DT", "NF"] }),
      play({ mods: ["HD", "CL", "NF"] }),
      play({ mods: ["FL", "NF"] }),
    ]);
    expect(mods).toEqual([
      { mod: "HD", count: 3 },
      { mod: "CL", count: 1 },
      { mod: "DT", count: 1 },
      { mod: "FL", count: 1 },
      { mod: "HR", count: 1 },
    ]);
  });

  it("counts known no-mod and NF-only plays as NM", () => {
    expect(standoutPlayCounts([play(), play({ mods: ["NF"] })]).mods).toEqual([
      { mod: "NM", count: 2 },
    ]);
  });

  it("does not invent grades or no-mod uses from unavailable data", () => {
    expect(
      standoutPlayCounts([
        play({ modsKnown: false }),
        play({}, { modsKnown: false }),
        play({ hits: null, mods: ["HD"] }),
        play({ hits: { great: 0, ok: 0, meh: 0, miss: 0 } }),
      ]),
    ).toEqual({
      grades: [],
      mods: [
        { mod: "HD", count: 1 },
        { mod: "NM", count: 1 },
      ],
    });
    expect(
      standoutPlayCounts([play({ hits: null, passed: false })]).grades,
    ).toEqual([{ grade: "F", count: 1 }]);
  });
});

describe("match standout percentile bands", () => {
  it("includes exact one-sixth, one-third and two-thirds boundaries in the higher band", () => {
    expect(standoutBand(7, population)).toBe("excellent");
    expect(standoutBand(6, population)).toBe("excellent");
    expect(standoutBand(5, population)).toBe("good");
    expect(standoutBand(3, population)).toBe("okay");
    expect(standoutBand(2, population)).toBe("poor");
  });

  it("promotes ties together rather than splitting equal values at a boundary", () => {
    expect(standoutBand(6, [7, 6, 6, 6, 3, 2, 1])).toBe("excellent");
    expect(standoutBand(5, [7, 6, 5, 5, 5, 2, 1])).toBe("good");
    expect(standoutBand(1, [1, 1, 1])).toBe("excellent");
  });

  it("omits missing and nonfinite values from the population", () => {
    expect(standoutBand(6, [...population, null, NaN, Infinity])).toBe(
      "excellent",
    );
    expect(standoutBand(null, population)).toBeNull();
    expect(standoutBand(NaN, population)).toBeNull();
  });

  it("leaves insufficient populations unranked", () => {
    expect(standoutBand(1, [])).toBeNull();
    expect(standoutBand(1, [1, null])).toBeNull();
  });

  it("compares each metric independently and preserves valid zeroes", () => {
    const player: MatchStandout = {
      userId: 1,
      username: "Example",
      teamId: "a",
      mra: 1,
      losses: 0,
      grades: [],
      mods: [],
      metrics: {
        wins: 0,
        rws: 1,
        attendance: 1,
        score: 500,
        accuracy: null,
        combo: 0,
      },
    };
    const other: MatchStandout = {
      ...player,
      userId: 2,
      metrics: {
        wins: 1,
        rws: 0,
        attendance: 0.5,
        score: 500,
        accuracy: 0.9,
        combo: 10,
      },
    };
    expect(compareStandout(player, [player, other])).toEqual({
      wins: { band: "poor", position: 0 },
      rws: { band: "excellent", position: 1 },
      attendance: { band: "excellent", position: 1 },
      score: { band: "excellent", position: 1 },
      accuracy: null,
      combo: { band: "poor", position: 0 },
    });
  });

  it("places the marker at the actual percentile and promotes exact boundary nodes", () => {
    expect(standoutPlacement(7, population)).toEqual({
      band: "excellent",
      position: 1,
    });
    expect(standoutPlacement(1, population)).toEqual({
      band: "poor",
      position: 0,
    });
    expect(standoutPlacement(4, population)).toEqual({
      band: "okay",
      position: 0.5,
    });
    for (const [value, band, position] of [
      [6, "excellent", 5 / 6],
      [5, "good", 2 / 3],
      [3, "okay", 1 / 3],
    ] as const) {
      const placement = standoutPlacement(value, population);
      expect(placement?.band).toBe(band);
      expect(placement?.position).toBeCloseTo(position);
    }
  });

  it("shares marker positions for ties and omits them for insufficient data", () => {
    const tied = [7, 6, 6, 6, 3, 2, 1, null, NaN];
    expect(standoutPlacement(6, tied)?.position).toBeCloseTo(5 / 6);
    expect(standoutPlacement(1, [1, 1, 1])).toEqual({
      band: "excellent",
      position: 1,
    });
    expect(standoutPlacement(null, population)).toBeNull();
    expect(standoutPlacement(Infinity, population)).toBeNull();
    expect(standoutPlacement(1, [1])).toBeNull();
  });

  it("does not invent standouts for unavailable approved data", () => {
    expect(matchPerformances(null)).toEqual([]);
    expect(teamStandouts(null)).toEqual([]);
  });
});
