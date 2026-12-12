import { minimumCountedScore } from "./player-map-performance-model";

/**
 * YumuRating MRA v4.
 *
 * Unlike the score-only v1 policy, v4 compares each score with a guidance
 * score built from the map's average combo/accuracy and its maximum combo.
 * ScoreV2 maps are the exception: their stored total already includes combo
 * and accuracy, so the guidance is the map's average counted total. EZ scores
 * use the edition EZ multiplier in both modes, defaulting to 1.5 when the
 * edition has none; no other mod bonus is applied.
 *
 * Every included score contributes one raw rating (RRA); the final MRA uses
 * the upstream golden-ratio weights: (sqrt(5) - 1) / 2 for scaled rating and
 * the remainder for damage rating. Damage rating uses the square root of each
 * player's summed RRA, normalized by the sum of those roots, to keep
 * high-volume totals from dominating the ranking.
 */
export const MRA_V4_POLICY = "yumu-mra-v4";
export const MRA_V4_ERA_WEIGHT = (Math.sqrt(5) - 1) / 2;
export const MRA_V4_DRA_WEIGHT = 1 - MRA_V4_ERA_WEIGHT;

export type MraV4ModPower = "nm" | "mod" | "hd" | "hr" | "dt";

export type MraV4Score = {
  userId: number;
  teamId: string;
  /** Statistics total; includes the edition EZ multiplier when configured. */
  total: number;
  /** Raw MP total before the EZ statistics multiplier. */
  rawTotal?: number | null;
  accuracy: number | null;
  combo: number | null;
  mods: readonly string[];
};

export type MraV4Game = {
  gameId: number;
  teamIds: readonly string[];
  winnerTeamId: string | null;
  /** Required for combo/accuracy guidance; ignored for ScoreV2. */
  maxCombo: number;
  /** Reviewed scoring mode. ScoreV2 uses stored totals as the guidance. */
  scoringType?: string | null;
  /** Edition EZ multiplier; 1.5 when the edition does not set one. */
  ezScoreMultiplier?: number;
  /** EZ multiplier already applied to stored ScoreV2 totals; defaults to 1. */
  storedEzMultiplier?: number;
  scores: readonly MraV4Score[];
};

export type MraV4Player = {
  userId: number;
  /** Scores that entered at least one rating calculation. */
  appearances: number;
  ara: number;
  tra: number;
  sra: number;
  dra: number;
  era: number;
  mra: number;
  powers: Record<MraV4ModPower, number>;
};

export type MraV4Report = {
  policy: typeof MRA_V4_POLICY;
  players: MraV4Player[];
  playerCount: number;
  scoreCount: number;
  mapCount: number;
  skippedMaps: number;
  /** Games whose guidance and at least one score entered this report. */
  preparedGameIds: number[];
};

const DIFFICULTY_MODS = new Set(["HD", "HR", "DT", "NC", "EZ", "FL"]);

export const MRA_V4_MIN_ACCURACY = 0.001;
export const MRA_V4_MIN_COMBO = 10;

export function normalizedAccuracy(value: number | null) {
  if (value === null || !Number.isFinite(value) || value < 0) return null;
  // Older imported rows occasionally store percentages instead of fractions.
  const normalized = value > 1 && value <= 100 ? value / 100 : value;
  return normalized <= 1 ? normalized : null;
}

function combo(value: number | null) {
  return value !== null && Number.isSafeInteger(value) && value >= 0
    ? value
    : null;
}

function modSet(mods: readonly string[]) {
  return new Set(mods.map((mod) => mod.trim().toUpperCase()).filter(Boolean));
}

function positiveMultiplier(value: number | null | undefined) {
  return value !== undefined &&
    value !== null &&
    Number.isFinite(value) &&
    value > 0
    ? value
    : null;
}

function hasMod(mods: Set<string>, power: MraV4ModPower) {
  const difficulty = [...mods].some((mod) => DIFFICULTY_MODS.has(mod));
  switch (power) {
    case "nm":
      return !difficulty;
    case "mod":
      return difficulty;
    case "hd":
      return mods.has("HD");
    case "hr":
      return mods.has("HR");
    case "dt":
      return mods.has("DT") || mods.has("NC");
  }
}

type PreparedScore = {
  score: MraV4Score;
  expected: number;
  accuracy: number;
  combo: number;
  mods: Set<string>;
};

type PreparedGame = {
  scores: PreparedScore[];
  guidance: number;
};

function isScoreV2(game: MraV4Game) {
  return game.scoringType?.trim().toLowerCase() === "scorev2";
}

/**
 * Whether one stored score enters the v4 guidance. This mirrors the score
 * filter in `prepare` and lets single-fixture displays use the same appearances
 * as the report without re-implementing the eligibility rules.
 */
export function countsForMraV4(
  scoringType: string | null | undefined,
  score: Pick<MraV4Score, "total" | "rawTotal" | "accuracy" | "combo">,
): boolean {
  if (!Number.isFinite(score.total) || score.total < 0) return false;
  if (scoringType?.trim().toLowerCase() === "scorev2") {
    const raw = score.rawTotal ?? score.total;
    return Number.isFinite(raw) && raw >= minimumCountedScore;
  }
  const acc = normalizedAccuracy(score.accuracy);
  const value = combo(score.combo);
  return (
    acc !== null &&
    acc >= MRA_V4_MIN_ACCURACY &&
    value !== null &&
    value >= MRA_V4_MIN_COMBO
  );
}

function prepare(game: MraV4Game, power?: MraV4ModPower): PreparedGame | null {
  const scoreV2 = isScoreV2(game);
  const ezMultiplier = positiveMultiplier(game.ezScoreMultiplier) ?? 1.5;
  const storedEzMultiplier = positiveMultiplier(game.storedEzMultiplier) ?? 1;
  if (
    !Number.isSafeInteger(game.gameId) ||
    game.gameId <= 0 ||
    game.teamIds.length !== 2 ||
    new Set(game.teamIds).size !== 2 ||
    (!scoreV2 &&
      (!Number.isSafeInteger(game.maxCombo) || game.maxCombo <= 0))
  )
    return null;
  const scores = game.scores.flatMap((score): PreparedScore[] => {
    if (
      !Number.isSafeInteger(score.userId) ||
      score.userId <= 0 ||
      !countsForMraV4(game.scoringType, score)
    )
      return [];
    const mods = modSet(score.mods);
    if (scoreV2) {
      // ScoreV2 already folds combo and accuracy into the total. Count only
      // scores treated as real appearances, so lobby occupants and quits
      // cannot move the guidance.
      // The stored total normally already contains the edition multiplier.
      // Rescale only when the effective multiplier differs, e.g. the edition
      // has no setting and the fallback 1.5 applies.
      const total = mods.has("EZ")
        ? score.total * (ezMultiplier / storedEzMultiplier)
        : score.total;
      if (!Number.isFinite(total) || total < 0) return [];
      return [{ score, expected: total, accuracy: 0, combo: 0, mods }];
    }
    const acc = normalizedAccuracy(score.accuracy)!;
    const value = combo(score.combo)!;
    const normalizedCombo = Math.min(value, game.maxCombo);
    const base =
      700_000 * (normalizedCombo / game.maxCombo) +
      300_000 * Math.pow(acc, 8);
    return [
      {
        score,
        expected: mods.has("EZ") ? base * ezMultiplier : base,
        accuracy: acc,
        combo: normalizedCombo,
        mods,
      },
    ];
  });
  const eligible = power
    ? scores.filter((row) => hasMod(row.mods, power))
    : scores;
  if (!eligible.length) return null;
  let guidance: number;
  if (scoreV2) {
    guidance =
      eligible.reduce((sum, row) => sum + row.expected, 0) /
      eligible.length;
  } else {
    const averageCombo =
      eligible.reduce((sum, row) => sum + row.combo, 0) / eligible.length;
    const averageAccuracy =
      eligible.reduce((sum, row) => sum + row.accuracy, 0) / eligible.length;
    const averageEzMultiplier =
      eligible.reduce(
        (sum, row) => sum + (row.mods.has("EZ") ? ezMultiplier : 1),
        0,
      ) / eligible.length;
    guidance =
      (700_000 * (averageCombo / game.maxCombo) +
        300_000 * Math.pow(averageAccuracy, 8)) *
      averageEzMultiplier;
  }
  if (!Number.isFinite(guidance) || guidance <= 0) return null;
  return { scores: eligible, guidance };
}

function rate(
  games: readonly MraV4Game[],
  power?: MraV4ModPower,
): Map<number, Omit<MraV4Player, "powers">> {
  const rows = new Map<number, { rras: number[] }>();
  for (const game of games) {
    const prepared = prepare(game, power);
    if (!prepared) continue;
    for (const row of prepared.scores) {
      const rra = row.expected / prepared.guidance;
      const value = rows.get(row.score.userId) ?? { rras: [] };
      value.rras.push(rra);
      rows.set(row.score.userId, value);
    }
  }
  return rateRawScores(rows);
}

/** Each side contributes one sample, regardless of how many players scored.
 * Use the actual mean score, never a mean of player ratings or a second
 * combo/accuracy projection of the team's averages. */
export function teamRawRatings(game: MraV4Game) {
  const prepared = prepare(game);
  const ratings = new Map<string, number>();
  if (!prepared) return ratings;
  for (const id of game.teamIds) {
    const side = prepared.scores.filter(({ score }) => score.teamId === id);
    if (!side.length) continue;
    const sum = side.reduce((total, { score, mods }) => {
      const scale = mods.has("EZ")
        ? (positiveMultiplier(game.ezScoreMultiplier) ?? 1.5) /
          (positiveMultiplier(game.storedEzMultiplier) ?? 1)
        : 1;
      return total + score.total * scale;
    }, 0);
    ratings.set(id, sum / side.length / prepared.guidance);
  }
  return ratings;
}

export function rateRawScores<Id>(rows: ReadonlyMap<Id, { rras: number[] }>) {
  const rated = new Map<Id, Omit<MraV4Player, "powers" | "userId"> & { userId: Id }>();
  if (!rows.size) return rated;
  const count = rows.size;
  const entries = [...rows].map(([userId, value]) => {
    const tra = value.rras.reduce((sum, rra) => sum + rra, 0);
    return {
      userId,
      rras: value.rras,
      ara: tra / value.rras.length,
      tra,
      appearances: value.rras.length,
    };
  });
  const sumAra = entries.reduce((sum, row) => sum + row.ara, 0);
  const totalRootTra = entries.reduce(
    (sum, row) => sum + Math.sqrt(row.tra),
    0,
  );
  const scaled = entries.map((row) => ({
    ...row,
    sra: sumAra > 0 ? (row.ara * count) / sumAra : 0,
  }));
  const minSra = Math.min(...scaled.map((row) => row.sra));
  const miu = 2 / (1 + Math.exp(0.5 - 0.25 * count)) - 1;
  const denominator = 1 - minSra * miu;
  for (const row of scaled) {
    const era =
      denominator > 0
        ? (row.sra - minSra * miu) / denominator
        : row.sra;
    const dra =
      totalRootTra > 0 ? (Math.sqrt(row.tra) * count) / totalRootTra : 0;
    rated.set(row.userId, {
      userId: row.userId,
      appearances: row.appearances,
      ara: row.ara,
      tra: row.tra,
      sra: row.sra,
      dra,
      era,
      mra: MRA_V4_ERA_WEIGHT * era + MRA_V4_DRA_WEIGHT * dra,
    });
  }
  return rated;
}

export function calculateMraV4(input: readonly MraV4Game[]): MraV4Report {
  const games = new Map<number, MraV4Game>();
  for (const game of input) {
    if (!games.has(game.gameId)) games.set(game.gameId, game);
  }
  const unique = [...games.values()];
  const overall = rate(unique);
  const mod = rate(unique, "mod");
  const nm = rate(unique, "nm");
  const hd = rate(unique, "hd");
  const hr = rate(unique, "hr");
  const dt = rate(unique, "dt");
  const players: MraV4Player[] = [];
  for (const [userId, row] of overall) {
    players.push({
      ...row,
      powers: {
        nm: nm.get(userId)?.mra ?? 0,
        mod: mod.get(userId)?.mra ?? 0,
        hd: hd.get(userId)?.mra ?? 0,
        hr: hr.get(userId)?.mra ?? 0,
        dt: dt.get(userId)?.mra ?? 0,
      },
    });
  }
  players.sort((a, b) => b.mra - a.mra || a.userId - b.userId);
  const prepared = unique.filter((game) => prepare(game) !== null);
  return {
    policy: MRA_V4_POLICY,
    players,
    playerCount: players.length,
    scoreCount: players.reduce((sum, row) => sum + row.appearances, 0),
    mapCount: prepared.length,
    skippedMaps: unique.length - prepared.length,
    preparedGameIds: prepared.map((game) => game.gameId),
  };
}
