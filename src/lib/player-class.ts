/** Adapted/modified from yumu-bot `PlayerClass.kt` (Apache-2.0), blob
 * `bcb59f0eae39c29d0909a0b0d286e50526a38e25` at upstream `31b3320f9`; the rating
 * formulas in `yumu-rating.ts` remain pinned to `8b52582efaa621eec26e6ce9151924435c96a3d4`.
 * OCLR adds strict input validation, tie-safe percentile inputs, no class for
 * populations smaller than three and a read-time translation of the earlier
 * code vocabulary. See docs/yumu-rating.md and LICENSES/yumu-bot-Apache-2.0.txt.
 */
import type { CSSProperties } from "react";
import type { PlayerRating } from "./yumu-rating";
export const PLAYER_CLASS_POLICY = "yumu-player-class-v2-oclr-v1";
/**
 * The 11 ERA/DRA categories with their three RWS refinements, plus the unrated
 * category `UN` for players without a single recorded appearance. Mirrors the
 * upstream enum fields: `color` is the solid identity colour and `colors` is
 * the two-stop gradient in left-to-right order, which is also the lighter tone
 * followed by the darker one in every group. `cuts` are the classification
 * boundaries used by `playerClassV2`, never display data; the unrated category
 * has none because no comparison can be calculated.
 */
export const classRules = {
  BC: {
    cuts: [1 / 9, 3 / 9],
    codes: ["SMA", "CMA", "IMA"],
    color: "#FFF100",
    colors: ["#FFFF00", "#FFC86B"],
  },
  CA: {
    cuts: [2 / 9, 4 / 9],
    codes: ["EGE", "AGE", "DGE"],
    color: "#FF9800",
    colors: ["#FF9800", "#EC6841"],
  },
  MF: {
    cuts: [2 / 9, 5 / 9],
    codes: ["BMF", "RMF", "SMF"],
    color: "#22AC38",
    colors: ["#12B4B1", "#1F7A49"],
  },
  SP: {
    cuts: [3 / 9, 6 / 9],
    codes: ["EAS", "AAS", "FAS"],
    color: "#B3D465",
    colors: ["#CAF881", "#29B126"],
  },
  WR: {
    cuts: [2 / 9, 5 / 9],
    codes: ["GCW", "WCW", "BCW"],
    color: "#0068B7",
    colors: ["#4FACFE", "#1D2088"],
  },
  OR: {
    cuts: [3 / 9, 6 / 9],
    codes: ["KPS", "CMN", "PSB"],
    color: "#BDBDBD",
    colors: ["#DDDDDD", "#888888"],
  },
  CO: {
    cuts: [4 / 9, 7 / 9],
    codes: ["MAC", "MIC", "CRA"],
    color: "#00A0E9",
    colors: ["#4FACFE", "#7776FF"],
  },
  SU: {
    cuts: [3 / 9, 6 / 9],
    codes: ["SAM", "HAS", "SES"],
    color: "#9922EE",
    colors: ["#F772D1", "#9922EE"],
  },
  LI: {
    cuts: [4 / 9, 7 / 9],
    codes: ["PCR", "FRD", "DWT"],
    color: "#E400A5",
    colors: ["#EF66C9", "#890063"],
  },
  NO: {
    cuts: [5 / 9, 7 / 9],
    codes: ["LKD", "SKK", "GRH"],
    color: "#F48FB1",
    colors: ["#F6A5C0", "#D84374"],
  },
  EB: {
    cuts: [6 / 9, 8 / 9],
    codes: ["LSH", "LTS", "SCD"],
    color: "#D32F2F",
    colors: ["#FF6868", "#B71C1C"],
  },
  UN: {
    cuts: [],
    codes: ["UNK"],
    color: "#FFFFFF",
    colors: ["#FFFFFF", "#CCCCCC"],
  },
} as const;
export type BaseClass = keyof typeof classRules;
/** No appearances, so neither an ERA/DRA pair nor an RWS refinement exists. */
export type UnratedCategory = "UN";
export type RefinedCategory = Exclude<BaseClass, UnratedCategory>;
export type PlayerClassCode = (typeof classRules)[BaseClass]["codes"][number];
export type PlayerClass = {
  category: BaseClass;
  code: PlayerClassCode;
  policy: typeof PLAYER_CLASS_POLICY;
};
/** The single class for a player without recorded appearances. */
export const unratedPlayerClass: PlayerClass = {
  category: "UN",
  code: "UNK",
  policy: PLAYER_CLASS_POLICY,
};
/** Solid identity colour of a category, matching the upstream `color` field. */
export function classColor(category: BaseClass): string {
  return classRules[category].color;
}
/**
 * Top-to-bottom band gradient. Upstream stores the lighter stop first in every
 * group, so it sits on top and the darker stop closes the band.
 */
export function classGradient(category: BaseClass): string {
  const [light, dark] = classRules[category].colors;
  return `linear-gradient(to bottom, ${light}, ${dark})`;
}
/** Custom properties shared by class badges and rank-card colour bands. */
export function classColorVars(
  category: BaseClass | null | undefined,
): CSSProperties | undefined {
  if (!category) return undefined;
  return {
    "--class-color": classColor(category),
    "--class-gradient": classGradient(category),
  } as CSSProperties;
}
/**
 * The vocabulary used before the 2026-11 alignment with upstream. Cached
 * leaderboard rows and immutable published award releases still carry these
 * codes, and both are read through `storedPlayerClass` rather than rewritten.
 */
const earlierCategories: Record<string, BaseClass> = {
  WF: "WR",
  GE: "OR",
  GU: "CO",
  SG: "LI",
  FU: "EB",
};
const earlierCodes: Record<string, PlayerClassCode> = {
  SGE: "DGE",
  NAS: "AAS",
  FIG: "CRA",
  SIN: "SES",
  ANI: "PCR",
  MNI: "FRD",
  LCS: "DWT",
  QAP: "SKK",
  BGN: "GRH",
  LSS: "LSH",
  LSP: "LTS",
  BDT: "SCD",
};
/** Read a stored category/code pair, translating the earlier vocabulary. */
export function storedPlayerClass(
  category: string | null | undefined,
  code: string | null | undefined,
  policy: string,
): PlayerClass | null {
  if (!category || !code) return null;
  return {
    category: (earlierCategories[category] ?? category) as BaseClass,
    code: (earlierCodes[code] ?? code) as PlayerClassCode,
    policy: policy as typeof PLAYER_CLASS_POLICY,
  };
}
/** The classification shape stored by earlier builds or immutable snapshots. */
export type StoredPlayerClass = {
  category: string;
  code: string;
  policy: string;
};
/** Read a stored classification object, translating the earlier vocabulary. */
export function normalizeStoredClassification(
  value: StoredPlayerClass | null,
): PlayerClass | null;
export function normalizeStoredClassification(
  value: StoredPlayerClass | undefined,
): PlayerClass | undefined;
export function normalizeStoredClassification(
  value: StoredPlayerClass | null | undefined,
): PlayerClass | null | undefined {
  if (!value) return value;
  return storedPlayerClass(value.category, value.code, value.policy) ?? null;
}
const validIndex = (n: unknown): n is number =>
  typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= 1;
export function basePlayerClass(
  eraIndex: number,
  draIndex: number,
): RefinedCategory | null {
  if (!validIndex(eraIndex) || !validIndex(draIndex)) return null;
  if (eraIndex < 1 / 6)
    return draIndex < 1 / 6
      ? "BC"
      : draIndex < 2 / 6
        ? "CA"
        : draIndex < 4 / 6
          ? "MF"
          : "SP";
  if (eraIndex < 2 / 6)
    return draIndex < 2 / 6 ? "CA" : draIndex < 4 / 6 ? "MF" : "SP";
  if (eraIndex < 4 / 6)
    return draIndex < 2 / 6 ? "WR" : draIndex < 4 / 6 ? "OR" : "CO";
  if (eraIndex < 5 / 6)
    return draIndex < 2 / 6 ? "SU" : draIndex < 4 / 6 ? "LI" : "NO";
  return draIndex < 2 / 6
    ? "SU"
    : draIndex < 4 / 6
      ? "LI"
      : draIndex < 5 / 6
        ? "NO"
        : "EB";
}
export function playerClassV2(
  eraIndex: number,
  draIndex: number,
  rwsIndex: number,
): PlayerClass | null {
  const category = basePlayerClass(eraIndex, draIndex);
  if (!category || !validIndex(rwsIndex)) return null;
  const rule = classRules[category];
  return {
    category,
    code: rule.codes[
      rwsIndex < rule.cuts[0] ? 0 : rwsIndex < rule.cuts[1] ? 1 : 2
    ],
    policy: PLAYER_CLASS_POLICY,
  };
}
export type ClassifiablePlayer = Pick<
  PlayerRating,
  "appearances" | "eraIndex" | "draIndex" | "rwsIndex"
>;
/** The three midrank inputs (0 best, 1 worst) drawn as badge bars. */
export type PlayerClassIndices = Pick<
  PlayerRating,
  "eraIndex" | "draIndex" | "rwsIndex"
>;
export function classifyPlayer(
  p: ClassifiablePlayer,
  playerCount: number,
): PlayerClass | null {
  // Malformed counts are data errors, so they keep no class instead of being
  // reported as an unrated player.
  if (
    !Number.isSafeInteger(p.appearances) ||
    p.appearances < 0 ||
    !Number.isSafeInteger(playerCount) ||
    playerCount < 0
  )
    return null;
  // Every valid sample that cannot produce a class is unrated: no appearance,
  // a comparison group smaller than three, or a missing rank index (for
  // example a player who never appeared on a winning team, so has no RWS).
  if (
    p.appearances === 0 ||
    playerCount < 3 ||
    p.eraIndex === null ||
    p.draIndex === null ||
    p.rwsIndex === null
  )
    return unratedPlayerClass;
  return playerClassV2(p.eraIndex, p.draIndex, p.rwsIndex);
}
