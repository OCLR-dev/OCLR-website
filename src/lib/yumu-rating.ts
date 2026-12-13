/**
 * Legacy YumuRating v1 formula, retained for stored award releases and read
 * compatibility. Current rating scopes use `mra-v4.ts` via `rating-v4.ts`.
 *
 * YumuRating formula adapted from yumu-bot (Apache-2.0), commit
 * 8b52582efaa621eec26e6ce9151924435c96a3d4. OCLR changes: approved games only,
 * zero-score appearances retained, tied maps have zero RWS, deterministic ties,
 * finite arithmetic and no SR weighting. See docs/yumu-rating.md and LICENSES.
 */
export const YUMU_POLICY = "yumu-mra-v1";
export const ratingRound = (value: number) => Math.round(value * 1e9) / 1e9;
/** Judgement-derived play grades, matching the saved rating contract. */
export type RatingGrade =
  | "SSH"
  | "SS"
  | "SH"
  | "S"
  | "A"
  | "B"
  | "C"
  | "D"
  | "F";
export type RatingScore = {
  userId: number;
  total: number;
  teamId: string;
  /** Optional display fields; the rating formula ignores them. */
  accuracy?: number | null;
  /** Optional combo for v4 guidance; the v1 formula ignores it. */
  combo?: number | null;
  rawTotal?: number;
  /** Reviewed contribution before statistical scaling, including failed-score zeroing. */
  unadjustedTotal?: number;
  scoreMultiplier?: number;
  mods?: string[];
  /** Per-judgement counts when the approved source recorded them. */
  hits?: {
    great: number | null;
    ok: number | null;
    meh: number | null;
    miss: number | null;
  } | null;
  /** Judgement-derived play grade for display; absent when the source has no hit detail. */
  grade?: RatingGrade | null;
};
export type RatingBeatmap = {
  setId: number | null;
  title: string | null;
  artist: string | null;
  difficulty: string | null;
};
export type RatingGame = {
  gameId: number;
  fixtureId: string;
  revision: number;
  fingerprint: string;
  approvalFingerprint?: string;
  roundId?: string;
  at: string | null;
  /** Actual MP play time for map history; `at` remains the fixture time for awards. */
  playedAt?: string | null;
  teamIds: string[];
  winnerTeamId: string | null;
  scores: RatingScore[];
  /** Optional display fields; the rating formula ignores them. */
  beatmapId?: number | null;
  beatmap?: RatingBeatmap | null;
  /** Slot from this result revision's reviewed pool snapshot. */
  slot?: string | null;
  reviewedPoolId?: string | null;
  scoringType?: string | null;
  problem?: string;
  ezScoreMultiplier?: number;
};
export type PlayerRating = {
  userId: number;
  appearances: number;
  totalMu: number;
  averageMu: number;
  mq: number;
  era: number;
  dra: number;
  mra: number;
  rws: number;
  rank: number;
  eraIndex: number | null;
  draIndex: number | null;
  rwsIndex: number | null;
};
export type RatingReport = {
  policy: typeof YUMU_POLICY;
  players: PlayerRating[];
  gameCount: number;
  scoreCount: number;
  playerCount: number;
  issues: string[];
};
/**
 * Midrank percentiles: identical metrics never get different classification
 * inputs. Shared by the v1 and single-fixture v4 reports.
 */
export function midrankIndices<T>(
  rows: T[],
  compare: (a: T, b: T) => number,
  set: (row: T, index: number) => void,
) {
  if (rows.length < 2) return;
  const sorted = [...rows].sort(compare);
  for (let start = 0; start < sorted.length;) {
    let end = start;
    while (
      end + 1 < sorted.length &&
      compare(sorted[start], sorted[end + 1]) === 0
    )
      end++;
    const index = (start + end) / 2 / (sorted.length - 1);
    for (let i = start; i <= end; i++) set(sorted[i], index);
    start = end + 1;
  }
}
type RatingSample = Pick<
  RatingGame,
  "gameId" | "teamIds" | "winnerTeamId" | "scores" | "problem"
>;

/** The same per-game eligibility check for official reports and public Series inputs. */
export function ratingGameTotals(game: RatingSample) {
  const sum = game.scores.reduce((n, s) => n + s.total, 0);
  if (
    game.problem ||
    !Number.isSafeInteger(game.gameId) ||
    game.gameId <= 0 ||
    !game.scores.length ||
    game.teamIds.length !== 2 ||
    new Set(game.teamIds).size !== 2 ||
    (game.winnerTeamId !== null && !game.teamIds.includes(game.winnerTeamId)) ||
    new Set(game.scores.map((s) => s.userId)).size !== game.scores.length ||
    game.scores.some(
      (s) =>
        !Number.isSafeInteger(s.userId) ||
        s.userId <= 0 ||
        !Number.isSafeInteger(s.total) ||
        s.total < 0 ||
        !game.teamIds.includes(s.teamId),
    ) ||
    !Number.isSafeInteger(sum) ||
    sum <= 0
  )
    return game.problem || "unverified or incomparable scores";
  const winningTotal = game.scores
    .filter((s) => s.teamId === game.winnerTeamId)
    .reduce((n, s) => n + s.total, 0);
  if (game.winnerTeamId && winningTotal <= 0)
    return "invalid winning team score";
  return { sum, winningTotal };
}

export function calculateRating<T extends RatingSample>(
  input: readonly T[],
): RatingReport {
  const issues: string[] = [];
  const games = new Map<number, RatingSample>();
  for (const raw of input) {
    const game = {
      ...raw,
      teamIds: [...raw.teamIds].sort(),
      scores: [...raw.scores].sort((a, b) => a.userId - b.userId),
    };
    const previous = games.get(game.gameId);
    if (previous && JSON.stringify(previous) !== JSON.stringify(game))
      issues.push(`Game ${game.gameId}: conflicting duplicate`);
    games.set(game.gameId, game);
  }
  const totals = new Map<number, { count: number; mu: number; rws: number }>();
  let gameCount = 0,
    scoreCount = 0;
  for (const game of [...games.values()].sort((a, b) => a.gameId - b.gameId)) {
    const checked = ratingGameTotals(game);
    if (typeof checked === "string") {
      issues.push(`Game ${game.gameId}: ${checked}`);
      continue;
    }
    const { sum, winningTotal } = checked;
    gameCount++;
    scoreCount += game.scores.length;
    for (const score of game.scores) {
      const value = totals.get(score.userId) ?? { count: 0, mu: 0, rws: 0 };
      value.count++;
      value.mu += (score.total * game.scores.length) / sum;
      value.rws +=
        game.winnerTeamId === score.teamId ? score.total / winningTotal : 0;
      totals.set(score.userId, value);
    }
  }
  const rows = [...totals.entries()].sort(([a], [b]) => a - b);
  const meanAMG =
    rows.reduce((n, [, v]) => n + v.mu / v.count, 0) / rows.length;
  const minMQ = rows.length
    ? Math.min(...rows.map(([, v]) => v.mu / v.count / meanAMG))
    : 0;
  // Complement of the upstream scaling factor, avoiding loss of precision at large N.
  const complement =
    rows.length <= 2 ? 1 : 2 / (1 + Math.exp(0.25 * rows.length - 0.5));
  const denominator = 1 - minMQ + minMQ * complement;
  const players: PlayerRating[] = rows.map(([userId, v]) => {
    const mq = v.mu / v.count / meanAMG;
    const era =
      denominator > 0 ? (mq - minMQ + minMQ * complement) / denominator : 1;
    const dra = (v.mu / scoreCount) * rows.length;
    return {
      userId,
      appearances: v.count,
      totalMu: ratingRound(v.mu),
      averageMu: ratingRound(v.mu / v.count),
      mq: ratingRound(mq),
      era: ratingRound(era),
      dra: ratingRound(dra),
      mra: ratingRound(0.7 * era + 0.3 * dra),
      rws: ratingRound(v.rws / v.count),
      rank: 0,
      eraIndex: null,
      draIndex: null,
      rwsIndex: null,
    };
  });
  midrankIndices(players, (a, b) => b.era - a.era, (p, index) => {
    p.eraIndex = index;
  });
  midrankIndices(players, (a, b) => b.dra - a.dra, (p, index) => {
    p.draIndex = index;
  });
  midrankIndices(
    players,
    (a, b) => b.rws - a.rws || b.dra - a.dra,
    (p, index) => {
      p.rwsIndex = index;
    },
  );
  players.sort((a, b) => b.mra - a.mra || a.userId - b.userId);
  players.forEach((p, i) => {
    p.rank = i && p.mra === players[i - 1].mra ? players[i - 1].rank : i + 1;
  });
  return {
    policy: YUMU_POLICY,
    players: issues.length ? [] : players,
    gameCount,
    scoreCount,
    playerCount: rows.length,
    issues: [...new Set(issues)].sort(),
  };
}
