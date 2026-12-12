import type { ExplicitReadData } from "./explicit-read-contracts";
import type { MatchStandout } from "./match-standouts-model";
import { eventMapKey } from "./event-statistics-model";
import { countsForMraV4, type MraV4Game } from "./mra-v4";
import { calculateRatingV4, maxComboFor } from "./rating-v4";

export type SeasonSeries = NonNullable<ExplicitReadData<"publicSeasonSeries">>;
export type SeriesGame = SeasonSeries["games"][number];

/** Match-details style aggregates over any set of series games. */
export type SeriesPerformance = {
  attendance: number;
  wins: number;
  losses: number;
  score: number | null;
  accuracy: number | null;
  combo: number | null;
  mods: { mod: string; count: number }[];
  grades: { grade: string; count: number }[];
};

const gradeOrder = ["SSH", "SS", "SH", "S", "A", "B", "C", "D", "F"];

const emptyPerformance: SeriesPerformance = {
  attendance: 0,
  wins: 0,
  losses: 0,
  score: null,
  accuracy: null,
  combo: null,
  mods: [],
  grades: [],
};

/**
 * Same shape as the match team table: average score, accuracy and combo over
 * the player's counted plays, plus attendance, wins/losses and mod tallies.
 */
export function seasonPerformances(
  games: readonly SeriesGame[],
  eligibleGameIds?: ReadonlySet<number>,
): Map<number, SeriesPerformance> {
  const plays = new Map<
    number,
    { game: SeriesGame; score: SeriesGame["scores"][number] }[]
  >();
  const gamesByTeam = new Map<string, number[]>();
  for (const game of games) {
    if (eligibleGameIds?.has(game.gameId) !== false) {
      for (const teamId of game.teamIds) {
        const teamGames = gamesByTeam.get(teamId) ?? [];
        teamGames.push(game.gameId);
        gamesByTeam.set(teamId, teamGames);
      }
    }
    for (const score of game.scores) {
      const list = plays.get(score.userId);
      if (list) list.push({ game, score });
      else plays.set(score.userId, [{ game, score }]);
    }
  }
  const average = (values: (number | null | undefined)[]) => {
    const known = values.filter(
      (value): value is number =>
        value !== null && value !== undefined && Number.isFinite(value),
    );
    return known.length
      ? known.reduce((sum, value) => sum + value, 0) / known.length
      : null;
  };
  return new Map(
    [...plays].map(([userId, list]) => {
      let wins = 0;
      let losses = 0;
      const mods = new Map<string, number>();
      const grades = new Map<string, number>();
      const teamIds = new Set<string>();
      const appearedIn = new Set<number>();
      for (const { game, score } of list) {
        teamIds.add(score.teamId);
        if (
          eligibleGameIds?.has(game.gameId) !== false &&
          countsForMraV4(game.scoringType, {
            total: score.total,
            rawTotal: score.rawTotal,
            accuracy: score.accuracy ?? null,
            combo: score.combo ?? null,
          })
        )
          appearedIn.add(game.gameId);
        if (game.winnerTeamId !== null) {
          if (game.winnerTeamId === score.teamId) wins += 1;
          else losses += 1;
        }
        const set = new Set(
          (score.mods ?? [])
            .map((mod) => mod.trim().toUpperCase())
            .filter(Boolean),
        );
        set.delete("NF");
        for (const mod of set.size ? set : ["NM"])
          mods.set(mod, (mods.get(mod) ?? 0) + 1);
        if (score.grade)
          grades.set(score.grade, (grades.get(score.grade) ?? 0) + 1);
      }
      const teamGames = new Set(
        [...teamIds].flatMap((teamId) => gamesByTeam.get(teamId) ?? []),
      );
      return [
        userId,
        {
          attendance: teamGames.size ? appearedIn.size / teamGames.size : 0,
          wins,
          losses,
          score: average(list.map(({ score }) => score.total)),
          accuracy: average(list.map(({ score }) => score.accuracy)),
          combo: average(list.map(({ score }) => score.combo)),
          mods: [...mods]
            .map(([mod, count]) => ({ mod, count }))
            .sort(
              (a, b) => b.count - a.count || a.mod.localeCompare(b.mod),
            ),
          grades: gradeOrder.flatMap((grade) => {
            const count = grades.get(grade);
            return count ? [{ grade, count }] : [];
          }),
        },
      ];
    }),
  );
}

function mapKey(game: SeriesGame, round: string) {
  if (!game.slot && game.beatmapId === null) return "";
  return eventMapKey({
    round,
    slot: game.slot ?? "—",
    mapId: game.beatmapId,
    title: "",
  });
}

export function seasonSeriesOptions(series: SeasonSeries | null) {
  const rounds = new Map<string, string>();
  const fixtures = new Map((series?.fixtures ?? []).map((f) => [f.id, f]));
  for (const f of fixtures.values()) rounds.set(f.roundId, f.roundName);
  const maps = new Map<
    string,
    { value: string; label: string; round: string }
  >();
  for (const g of series?.games ?? []) {
    const f = fixtures.get(g.fixtureId);
    if (!f) continue;
    const value = mapKey(g, f.roundId);
    if (value && !maps.has(value))
      maps.set(value, {
        value,
        label: [f.roundName, g.slot ?? "—", g.beatmapId]
          .filter((v) => v !== null)
          .join(" · "),
        round: f.roundId,
      });
  }
  return {
    rounds: [...rounds].map(([value, label]) => ({ value, label })),
    teams: (series?.teams ?? []).map((t) => ({ value: t.id, label: t.name })),
    maps: [...maps.values()],
  };
}

export function seriesRatingGame(game: SeriesGame): MraV4Game {
  return {
    gameId: game.gameId,
    teamIds: game.teamIds,
    winnerTeamId: game.winnerTeamId,
    maxCombo: maxComboFor(game.beatmapId),
    scoringType: game.scoringType ?? null,
    ezScoreMultiplier: game.ezScoreMultiplier ?? 1.5,
    storedEzMultiplier:
      game.storedEzMultiplier ?? game.ezScoreMultiplier ?? 1,
    scores: game.scores.map((score) => ({
      userId: score.userId,
      teamId: score.teamId,
      total: score.total,
      rawTotal: score.rawTotal ?? null,
      accuracy: score.accuracy ?? null,
      combo: score.combo ?? null,
      mods: score.mods ?? [],
    })),
  };
}

/** Round and map select whole games, never individual score rows. */
export function rateSeasonSeries(
  series: SeasonSeries | null,
  round = "",
  slot = "",
) {
  const fixtures = new Map(
    (series?.fixtures ?? [])
      .filter((f) => !round || f.roundId === round)
      .map((f) => [f.id, f]),
  );
  const games = (series?.games ?? []).filter((g) => {
    const f = fixtures.get(g.fixtureId);
    return f && (!slot || mapKey(g, f.roundId) === slot);
  });
  const inputs = games.map(seriesRatingGame);
  const { report, players: rated } = calculateRatingV4(inputs);
  const names = new Map(
    (series?.players ?? []).map((p) => [p.userId, p.username]),
  );
  const teams = new Map((series?.teams ?? []).map((t) => [t.id, t.name]));
  const performances = seasonPerformances(
    games,
    new Set(report.preparedGameIds),
  );
  const appearances = new Map<number, Set<string>>();
  for (const g of games) {
    for (const s of g.scores) {
      const sides = appearances.get(s.userId) ?? new Set<string>();
      sides.add(s.teamId);
      appearances.set(s.userId, sides);
    }
  }
  return {
    publicFixtures: fixtures.size,
    fullyRated: [...fixtures.values()].filter((f) => f.complete).length,
    gameCount: report.mapCount,
    scoreCount: report.scoreCount,
    players: rated.map((p) => {
      const teamIds = [...appearances.get(p.userId)!].sort();
      return {
        ...p,
        username: names.get(p.userId)!,
        teamIds,
        team: teamIds.map((id) => teams.get(id)!).join(" / "),
        performance: performances.get(p.userId) ?? emptyPerformance,
      };
    }),
  };
}

/** Present series aggregates with the match team table's shape. */
export function performanceStandout(
  player: { userId: number; username: string; mra: number; rws: number },
  performance: SeriesPerformance,
): MatchStandout {
  return {
    userId: player.userId,
    username: player.username,
    teamId: "",
    mra: player.mra,
    losses: performance.losses,
    grades: [],
    mods: performance.mods,
    metrics: {
      wins: performance.wins,
      rws: player.rws,
      attendance: performance.attendance,
      score: performance.score,
      accuracy: performance.accuracy,
      combo: performance.combo,
    },
  };
}

export function visibleSeriesPlayers(
  players: ReturnType<typeof rateSeasonSeries>["players"],
  team: string,
  query: string,
) {
  const needle = query.trim().toLowerCase();
  return players.filter(
    (p) =>
      (!team || p.teamIds.includes(team)) &&
      (p.username.toLowerCase().includes(needle) ||
        String(p.userId).includes(needle)),
  );
}
