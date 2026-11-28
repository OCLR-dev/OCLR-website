import { describe, it, expect } from "vitest";
import {
  basePlayerClass,
  classColor,
  classGradient,
  classRules,
  normalizeStoredClassification,
  playerClassV2,
  classifyPlayer,
  unratedPlayerClass,
  storedPlayerClass,
  PLAYER_CLASS_POLICY,
  type BaseClass,
} from "../../src/lib/player-class";
import { relativeLuminance } from "../../src/lib/color-contrast";
import { calculateRating, type RatingGame } from "../../src/lib/yumu-rating";
const cases: [number, number, BaseClass][] = [
  [0, 0, "BC"],
  [0.2, 0.2, "CA"],
  [0.2, 0.5, "MF"],
  [0.2, 0.8, "SP"],
  [0.4, 0.1, "WR"],
  [0.4, 0.5, "OR"],
  [0.4, 0.8, "CO"],
  [0.7, 0.1, "SU"],
  [0.7, 0.5, "LI"],
  [0.7, 0.8, "NO"],
  [0.9, 0.9, "EB"],
];
describe("PlayerClass V1/V2", () => {
  it.each(cases)(
    "classifies ERA %s DRA %s as %s and covers all three RWS refinements",
    (e, d, category) => {
      expect(basePlayerClass(e, d)).toBe(category);
      const expected = {
        BC: { cuts: [1 / 9, 3 / 9], codes: ["SMA", "CMA", "IMA"] },
        CA: { cuts: [2 / 9, 4 / 9], codes: ["EGE", "AGE", "DGE"] },
        MF: { cuts: [2 / 9, 5 / 9], codes: ["BMF", "RMF", "SMF"] },
        SP: { cuts: [3 / 9, 6 / 9], codes: ["EAS", "AAS", "FAS"] },
        WR: { cuts: [2 / 9, 5 / 9], codes: ["GCW", "WCW", "BCW"] },
        OR: { cuts: [3 / 9, 6 / 9], codes: ["KPS", "CMN", "PSB"] },
        CO: { cuts: [4 / 9, 7 / 9], codes: ["MAC", "MIC", "CRA"] },
        SU: { cuts: [3 / 9, 6 / 9], codes: ["SAM", "HAS", "SES"] },
        LI: { cuts: [4 / 9, 7 / 9], codes: ["PCR", "FRD", "DWT"] },
        NO: { cuts: [5 / 9, 7 / 9], codes: ["LKD", "SKK", "GRH"] },
        EB: { cuts: [6 / 9, 8 / 9], codes: ["LSH", "LTS", "SCD"] },
      };
      const rule = expected[category];
      expect(playerClassV2(e, d, 0)?.code).toBe(rule.codes[0]);
      expect(playerClassV2(e, d, rule.cuts[0])?.code).toBe(rule.codes[1]);
      expect(playerClassV2(e, d, rule.cuts[1])?.code).toBe(rule.codes[2]);
      for (const [i, cut] of rule.cuts.entries()) {
        expect(playerClassV2(e, d, cut - Number.EPSILON)?.code).toBe(
          rule.codes[i],
        );
        expect(playerClassV2(e, d, cut + Number.EPSILON)?.code).toBe(
          rule.codes[i + 1],
        );
      }
      expect(playerClassV2(e, d, 1)?.code).toBe(rule.codes[2]);
    },
  );
  it("uses strict V1 boundaries in both dimensions", () => {
    const boundaries = [1 / 6, 2 / 6, 4 / 6, 5 / 6];
    // Values at a threshold select the same branch as values just above it.
    for (const cut of boundaries) {
      for (const other of [0, 1 / 6, 2 / 6, 0.5, 4 / 6, 5 / 6, 1]) {
        expect(basePlayerClass(cut, other)).toBe(
          basePlayerClass(cut + Number.EPSILON, other),
        );
        expect(basePlayerClass(other, cut)).toBe(
          basePlayerClass(other, cut + Number.EPSILON),
        );
      }
    }
    expect(basePlayerClass(1 / 6 - Number.EPSILON, 0)).toBe("BC");
    expect(basePlayerClass(1 / 6, 0)).toBe("CA");
    expect(basePlayerClass(2 / 6 - Number.EPSILON, 0.5)).toBe("MF");
    expect(basePlayerClass(2 / 6, 0.5)).toBe("OR");
    expect(basePlayerClass(4 / 6 - Number.EPSILON, 0.5)).toBe("OR");
    expect(basePlayerClass(4 / 6, 0.5)).toBe("LI");
    expect(basePlayerClass(5 / 6 - Number.EPSILON, 1)).toBe("NO");
    expect(basePlayerClass(5 / 6, 1)).toBe("EB");
  });
  it("rejects invalid indices without a fabricated default class", () => {
    for (const bad of [NaN, Infinity, -Infinity, -0.1, 1.1]) {
      expect(basePlayerClass(bad, 0.5)).toBeNull();
      expect(basePlayerClass(0.5, bad)).toBeNull();
      expect(playerClassV2(0.5, 0.5, bad)).toBeNull();
    }
  });
  it("classifies tied performances equally regardless of input order, and leaves tiny populations unrated", () => {
    const game: RatingGame = {
      gameId: 1,
      fixtureId: "f",
      at: null,
      revision: 1,
      fingerprint: "x",
      teamIds: ["h", "a"],
      winnerTeamId: null,
      scores: [1, 2, 3].map((userId) => ({
        userId,
        teamId: userId === 1 ? "h" : "a",
        total: 100,
      })),
    };
    const a = calculateRating([game]);
    const b = calculateRating([
      { ...game, scores: [...game.scores].reverse() },
    ]);
    expect(a.players.map((p) => classifyPlayer(p, a.playerCount))).toEqual(
      b.players.map((p) => classifyPlayer(p, b.playerCount)),
    );
    expect(new Set(a.players.map((p) => classifyPlayer(p, 3)?.code))).toEqual(
      new Set(["CMN"]),
    );
    // Fewer than three comparable players leaves no class to compare.
    expect(classifyPlayer(a.players[0], 1)).toEqual(unratedPlayerClass);
    expect(classifyPlayer(a.players[0], 2)).toEqual(unratedPlayerClass);
  });
  it("keeps one solid colour and one lighter-first gradient per category", () => {
    const categories = Object.keys(classRules) as BaseClass[];
    expect(categories).toHaveLength(12);
    for (const category of categories) {
      const { color, colors } = classRules[category];
      expect(color).toMatch(/^#[0-9a-f]{6}$/i);
      expect(colors).toHaveLength(2);
      for (const stop of colors) expect(stop).toMatch(/^#[0-9a-f]{6}$/i);
      // Vertical bands rely on the upstream order being light above dark.
      expect(relativeLuminance(colors[0])).toBeGreaterThan(
        relativeLuminance(colors[1]),
      );
      expect(classColor(category)).toBe(color);
      expect(classGradient(category)).toBe(
        `linear-gradient(to bottom, ${colors[0]}, ${colors[1]})`,
      );
    }
  });
  it("assigns the unrated class whenever no class can be calculated", () => {
    const sample = {
      appearances: 1,
      eraIndex: 0.5,
      draIndex: 0.5,
      rwsIndex: 0.5,
    };
    expect(classifyPlayer({ ...sample, appearances: 0 }, 10)).toEqual(
      unratedPlayerClass,
    );
    expect(classifyPlayer(sample, 2)).toEqual(unratedPlayerClass);
    expect(classifyPlayer(sample, 0)).toEqual(unratedPlayerClass);
    // A player who never appeared on a winning team has no RWS index.
    expect(classifyPlayer({ ...sample, rwsIndex: null }, 10)).toEqual(
      unratedPlayerClass,
    );
    // Malformed inputs stay unclassified instead of being reported as unrated.
    expect(classifyPlayer({ ...sample, appearances: -1 }, 10)).toBeNull();
    expect(classifyPlayer({ ...sample, appearances: 1.5 }, 10)).toBeNull();
    expect(classifyPlayer(sample, Number.NaN)).toBeNull();
    expect(classifyPlayer(sample, 10)).not.toBeNull();
    expect(unratedPlayerClass).toEqual({
      category: "UN",
      code: "UNK",
      policy: PLAYER_CLASS_POLICY,
    });
    expect(classColor("UN")).toBe("#FFFFFF");
    expect(classGradient("UN")).toBe(
      "linear-gradient(to bottom, #FFFFFF, #CCCCCC)",
    );
  });

  it("reads every earlier code and category into the same class", () => {
    // The vocabulary stored by leaderboard generations and award releases
    // before the 2026-11 alignment, with each base class's three refinements.
    const earlier = {
      BC: ["SMA", "CMA", "IMA"],
      CA: ["EGE", "AGE", "SGE"],
      MF: ["BMF", "RMF", "SMF"],
      SP: ["EAS", "NAS", "FAS"],
      WF: ["GCW", "WCW", "BCW"],
      GE: ["KPS", "CMN", "PSB"],
      GU: ["MAC", "MIC", "FIG"],
      SU: ["SAM", "HAS", "SIN"],
      SG: ["ANI", "MNI", "LCS"],
      NO: ["LKD", "QAP", "BGN"],
      FU: ["LSS", "LSP", "BDT"],
    } as const;
    for (const [category, codes] of Object.entries(earlier))
      codes.forEach((code, index) => {
        const normalized = storedPlayerClass(
          category,
          code,
          PLAYER_CLASS_POLICY,
        );
        if (!normalized) throw new Error(`Unmapped ${category}/${code}.`);
        // Same base class, same refinement position, current code.
        expect(classRules[normalized.category].codes[index]).toBe(
          normalized.code,
        );
      });
    expect(
      normalizeStoredClassification({
        category: "FU",
        code: "LSS",
        policy: PLAYER_CLASS_POLICY,
      }),
    ).toEqual({ category: "EB", code: "LSH", policy: PLAYER_CLASS_POLICY });
    expect(storedPlayerClass(null, "SMA", PLAYER_CLASS_POLICY)).toBeNull();
    expect(normalizeStoredClassification(null)).toBeNull();
  });
});
