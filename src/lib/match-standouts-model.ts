import type {
  MatchDetailGame,
  MatchDetailScore,
  MatchDetails,
} from "./match-details-model";
import { countsForMraV4, MRA_V4_POLICY } from "./mra-v4";
import { replayPerformance } from "./replay-score";

const gradeOrder = ["SSH", "SS", "SH", "S", "A", "B", "C", "D", "F"] as const;
export type StandoutGrade = (typeof gradeOrder)[number];
type StandoutPlay = {
  game: Pick<MatchDetailGame, "mode" | "mods" | "modsKnown">;
  score: Pick<MatchDetailScore, "hits" | "passed" | "mods" | "modsKnown">;
};

function playGrade(
  { game, score }: StandoutPlay,
  mods: ReadonlySet<string>,
): StandoutGrade | null {
  if (score.passed === false) return "F";
  const { mode } = game;
  const hits = score.hits;
  // Saved match judgements contain the standard/taiko hit counts only.
  if (!hits || (mode !== "osu" && mode !== "taiko")) return null;
  const required: (keyof typeof hits)[] = ["great", "ok", "miss"];
  if (mode === "osu") required.push("meh");
  if (required.some((key) => hits[key] === null)) return null;
  // Only flags used by the shared grade calculation are needed here.
  const flags =
    (mods.has("HD") ? 1 << 3 : 0) |
    (mods.has("FL") ? 1 << 10 : 0) |
    (mods.has("FI") ? 1 << 20 : 0) |
    (mods.has("TP") ? 1 << 23 : 0);
  const { grade } = replayPerformance(
    mode,
    flags,
    [hits.great ?? 0, hits.ok ?? 0, hits.meh ?? 0, 0, 0, hits.miss ?? 0],
    0,
    false,
  );
  // Missing mod data cannot distinguish the silver and regular S/SS grades.
  if (
    (!game.modsKnown || !score.modsKnown) &&
    (grade === "SSH" || grade === "SS" || grade === "SH" || grade === "S")
  )
    return null;
  return grade;
}

/** Grade for one recorded play; the per-map scoreboard reuses this calculation. */
export function playGradeFor(
  game: StandoutPlay["game"],
  score: StandoutPlay["score"],
): StandoutGrade | null {
  const mods = new Set(
    [...game.mods, ...score.mods]
      .map((mod) => mod.trim().toUpperCase())
      .filter(Boolean),
  );
  return playGrade({ game, score }, mods);
}

/** Counts only the same included plays used for this player's match rating. */
export function standoutPlayCounts(plays: readonly StandoutPlay[]) {
  const grades = new Map<StandoutGrade, number>();
  const modCounts = new Map<string, number>();
  for (const play of plays) {
    const mods = new Set(
      [...play.game.mods, ...play.score.mods]
        .map((mod) => mod.trim().toUpperCase())
        .filter(Boolean),
    );
    const grade = playGrade(play, mods);
    if (grade) grades.set(grade, (grades.get(grade) ?? 0) + 1);
    if (!play.game.modsKnown || !play.score.modsKnown) continue;
    mods.delete("NF");
    for (const mod of mods.size ? mods : ["NM"])
      modCounts.set(mod, (modCounts.get(mod) ?? 0) + 1);
  }
  return {
    grades: gradeOrder.flatMap((grade) => {
      const count = grades.get(grade);
      return count ? [{ grade, count }] : [];
    }),
    mods: [...modCounts]
      .map(([mod, count]) => ({ mod, count }))
      .sort((a, b) => b.count - a.count || a.mod.localeCompare(b.mod)),
  };
}

export const standoutMetrics = [
  "wins",
  "rws",
  "attendance",
  "score",
  "accuracy",
  "combo",
] as const;
export type StandoutMetric = (typeof standoutMetrics)[number];
export type StandoutBand = "excellent" | "good" | "okay" | "poor";
export type MatchStandout = {
  userId: number;
  username: string;
  teamId: string;
  mra: number;
  /** Losses in reviewed appearances; ties count as neither wins nor losses. */
  losses: number | null;
  grades: { grade: StandoutGrade; count: number }[];
  mods: { mod: string; count: number }[];
  metrics: Record<StandoutMetric, number | null>;
};
export type StandoutPlacement = {
  band: StandoutBand;
  /** Mappool percentile, increasing left-to-right; ties share their best position. */
  position: number;
};
export type StandoutComparison = Record<
  StandoutMetric,
  StandoutPlacement | null
>;

/** Compare identical player-match summaries, never match totals with career totals. */
export function matchPerformances(
  details: MatchDetails | null,
): MatchStandout[] {
  const report = details?.rating;
  if (!details || !report || report.issues.length || !report.gameCount)
    return [];
  const evidence = new Set(report.evidence.map((g) => g.gameId));
  const v4 = report.policy === MRA_V4_POLICY;
  const games = details.games.filter(
    (g) => g.included && evidence.has(g.gameId),
  );
  // Do not silently rank a partial projection as a complete match.
  if (
    games.length !== report.gameCount ||
    new Set(games.map((g) => g.gameId)).size !== games.length
  )
    return [];
  return report.players.flatMap((player) => {
    const plays = games.flatMap((game) =>
      game.scores
        .filter(
          (s) =>
            s.osuId === player.userId &&
            s.included &&
            s.teamId !== null &&
            s.effectiveTotal !== null &&
            (!v4 ||
              countsForMraV4(game.scoringType, {
                total: s.statisticsTotal ?? s.effectiveTotal ?? Number.NaN,
                rawTotal: s.total,
                accuracy: s.accuracy,
                combo: s.combo,
              })),
        )
        .map((score) => ({ game, score })),
    );
    const teams = new Set(plays.map(({ score }) => score.teamId!));
    if (
      teams.size !== 1 ||
      plays.length !== player.appearances ||
      !Number.isFinite(player.mra)
    )
      return [];
    const teamId = [...teams][0];
    const average = (values: (number | null)[]) => {
      const known = values.filter(
        (v): v is number => v !== null && Number.isFinite(v),
      );
      return known.length
        ? known.reduce((sum, v) => sum + v, 0) / known.length
        : null;
    };
    let wins = 0;
    let losses = 0;
    let knownOutcomes = true;
    for (const { game } of plays) {
      const [home, away] = game.effectiveTotals;
      if (home === null || away === null) {
        knownOutcomes = false;
        continue;
      }
      if (home !== away) {
        if (details.teamIds[home > away ? 0 : 1] === teamId) wins++;
        else losses++;
      }
    }
    return [
      {
        userId: player.userId,
        username: player.username,
        teamId,
        mra: player.mra,
        losses: knownOutcomes ? losses : null,
        ...standoutPlayCounts(plays),
        metrics: {
          wins: knownOutcomes ? wins : null,
          rws: Number.isFinite(player.rws) ? player.rws : null,
          attendance: plays.length / games.length,
          score: average(
            plays.map(
              ({ score }) => score.statisticsTotal ?? score.effectiveTotal,
            ),
          ),
          accuracy: average(plays.map(({ score }) => score.accuracy)),
          combo: average(plays.map(({ score }) => score.combo)),
        },
      },
    ];
  });
}

/** Percentile and band share one calculation, including ties and exact boundaries. */
export function standoutPlacement(
  value: number | null,
  population: readonly (number | null)[],
): StandoutPlacement | null {
  if (value === null || !Number.isFinite(value)) return null;
  const known = population.filter(
    (v): v is number => v !== null && Number.isFinite(v),
  );
  if (known.length < 2) return null;
  const above = known.filter((v) => v > value).length;
  // Cross multiplication keeps exact 1/6, 1/3 and 2/3 boundaries in the higher band.
  const span = known.length - 1;
  const band =
    above * 6 <= span
      ? "excellent"
      : above * 3 <= span
        ? "good"
        : above * 3 <= span * 2
          ? "okay"
          : "poor";
  return { band, position: Math.max(0, Math.min(1, 1 - above / span)) };
}

export function standoutBand(
  value: number | null,
  population: readonly (number | null)[],
): StandoutBand | null {
  return standoutPlacement(value, population)?.band ?? null;
}

export function compareStandout(
  player: MatchStandout,
  population: readonly MatchStandout[],
): StandoutComparison {
  return Object.fromEntries(
    standoutMetrics.map((metric) => [
      metric,
      standoutPlacement(
        player.metrics[metric],
        population.map((p) => p.metrics[metric]),
      ),
    ]),
  ) as StandoutComparison;
}

export function teamStandouts(details: MatchDetails | null) {
  const players = matchPerformances(details);
  return (details?.teamIds ?? []).map(
    (teamId) =>
      players
        .filter((p) => p.teamId === teamId)
        .sort((a, b) => b.mra - a.mra || a.userId - b.userId)[0] ?? null,
  );
}
