import maxCombos from "@/data/beatmap-max-combos.json" with { type: "json" };
import {
  calculateMraV4,
  countsForMraV4,
  type MraV4Game,
  type MraV4Report,
} from "./mra-v4";
import {
  midrankIndices,
  type PlayerRating,
  type RatingGame,
} from "./yumu-rating";

const comboTable = maxCombos.combos as Record<string, number>;

export function maxComboFor(beatmapId: number | null | undefined) {
  return beatmapId === null || beatmapId === undefined
    ? 0
    : (comboTable[String(beatmapId)] ?? 0);
}

/**
 * One adapter for approved rating rows. Single-fixture pages, rounds, series
 * and weekly awards all feed their scoped games through this shape so v4 never
 * mixes a different guidance or population rule between views.
 */
export function toMraV4Games(games: readonly RatingGame[]): MraV4Game[] {
  return games.map((game) => ({
    gameId: game.gameId,
    teamIds: game.teamIds ?? [],
    winnerTeamId: game.winnerTeamId ?? null,
    maxCombo: maxComboFor(game.beatmapId),
    scoringType: game.scoringType,
    ezScoreMultiplier: game.ezScoreMultiplier ?? 1.5,
    storedEzMultiplier: game.ezScoreMultiplier ?? 1,
    scores: game.scores.map((score) => ({
      userId: score.userId,
      teamId: score.teamId ?? "",
      total: score.total,
      rawTotal: score.rawTotal ?? null,
      accuracy: score.accuracy ?? null,
      combo: score.combo ?? null,
      mods: score.mods ?? [],
    })),
  }));
}

/** Display-only RWS over the counted v4 scores of the supplied games. */
function countedRws(games: readonly MraV4Game[], prepared: ReadonlySet<number>) {
  const totals = new Map<number, { sum: number; count: number }>();
  for (const game of games) {
    if (!prepared.has(game.gameId)) continue;
    const counted = game.scores.filter((score) =>
      countsForMraV4(game.scoringType, score),
    );
    const winningTotal =
      game.winnerTeamId === null
        ? 0
        : counted
            .filter((score) => score.teamId === game.winnerTeamId)
            .reduce((sum, score) => sum + score.total, 0);
    for (const score of counted) {
      const value = totals.get(score.userId) ?? { sum: 0, count: 0 };
      value.count++;
      if (game.winnerTeamId === score.teamId && winningTotal > 0)
        value.sum += score.total / winningTotal;
      totals.set(score.userId, value);
    }
  }
  return totals;
}

export type RatingV4Result = {
  report: MraV4Report;
  players: PlayerRating[];
};

/**
 * Aggregated v4 report with the existing player-rating row shape. The caller
 * supplies the whole comparison scope (one fixture, one round, one series or
 * one award week); v4 derives its guidance and scaling from that scope.
 */
export function calculateRatingV4(
  input: readonly MraV4Game[],
): RatingV4Result {
  const report = calculateMraV4(input);
  const prepared = new Set(report.preparedGameIds);
  const rws = countedRws(input, prepared);
  const players: PlayerRating[] = report.players.map((player) => {
    const value = rws.get(player.userId);
    return {
      userId: player.userId,
      appearances: player.appearances,
      totalMu: player.tra,
      averageMu: player.ara,
      mq: player.sra,
      era: player.era,
      dra: player.dra,
      mra: player.mra,
      rws: value && value.count ? value.sum / value.count : 0,
      rank: 0,
      eraIndex: null,
      draIndex: null,
      rwsIndex: null,
    };
  });
  midrankIndices(
    players,
    (a, b) => b.era - a.era,
    (row, index) => {
      row.eraIndex = index;
    },
  );
  midrankIndices(
    players,
    (a, b) => b.dra - a.dra,
    (row, index) => {
      row.draIndex = index;
    },
  );
  midrankIndices(
    players,
    (a, b) => b.rws - a.rws || b.dra - a.dra,
    (row, index) => {
      row.rwsIndex = index;
    },
  );
  players.sort((a, b) => b.mra - a.mra || a.userId - b.userId);
  players.forEach((row, index) => {
    row.rank =
      index && row.mra === players[index - 1].mra
        ? players[index - 1].rank
        : index + 1;
  });
  return { report, players };
}
