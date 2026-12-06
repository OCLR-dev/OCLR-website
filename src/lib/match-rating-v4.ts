import maxCombos from "@/data/beatmap-max-combos.json" with { type: "json" };
import { createHash } from "node:crypto";
import {
  calculateMraV4,
  countsForMraV4,
  MRA_V4_POLICY,
  type MraV4Game,
} from "./mra-v4";
import { PLAYER_CLASS_POLICY, classifyPlayer } from "./player-class";
import type { MatchRatingSnapshot, RatingSnapshot } from "./rating-snapshot";
import { STATISTICS_SCORE_POLICY } from "./statistics-score";
import { midrankIndices, type RatingGame } from "./yumu-rating";

const comboTable = maxCombos.combos as Record<string, number>;

type PlayerRow = RatingSnapshot["players"][number];

function maxComboFor(game: RatingGame) {
  return game.beatmapId === null || game.beatmapId === undefined
    ? 0
    : (comboTable[String(game.beatmapId)] ?? 0);
}

/**
 * Single-fixture v4 game inputs. Only this fixture's approved games are passed
 * in, so every population, guidance and scaling input stays match-local.
 */
function v4Games(games: readonly RatingGame[]): MraV4Game[] {
  return games.map((game) => ({
    gameId: game.gameId,
    teamIds: game.teamIds,
    winnerTeamId: game.winnerTeamId,
    maxCombo: maxComboFor(game),
    scoringType: game.scoringType,
    ezScoreMultiplier: game.ezScoreMultiplier ?? 1.5,
    storedEzMultiplier: game.ezScoreMultiplier ?? 1,
    scores: game.scores.map((score) => ({
      userId: score.userId,
      teamId: score.teamId,
      total: score.total,
      rawTotal: score.rawTotal ?? null,
      accuracy: score.accuracy ?? null,
      combo: score.combo ?? null,
      mods: score.mods ?? [],
    })),
  }));
}

/** Display-only RWS, kept match-local and calculated from the counted v4 scores. */
function matchRws(games: readonly MraV4Game[], prepared: ReadonlySet<number>) {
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

/**
 * A v4 report shaped like the existing match snapshot. The v1-only fields are
 * filled from their v4 counterparts (tra/ara/sra) so shared display and read
 * code keeps working; MRA never reads them.
 */
export function matchRatingSnapshotV4(
  games: RatingGame[],
  identities: Map<number, string>,
): MatchRatingSnapshot {
  const uniqueGames = [
    ...new Map(games.map((game) => [game.gameId, game])).values(),
  ];
  const inputs = v4Games(uniqueGames);
  const report = calculateMraV4(inputs);
  const issues = [
    ...new Set(
      uniqueGames.flatMap((game) =>
        game.problem ? [`Game ${game.gameId}: ${game.problem}`] : [],
      ),
    ),
  ].sort();
  const prepared = new Set(report.preparedGameIds);
  const rws = matchRws(inputs, prepared);
  const evidence = uniqueGames
    .filter((game) => prepared.has(game.gameId))
    .sort((a, b) => a.gameId - b.gameId)
    .map((game) => ({
      gameId: game.gameId,
      fixtureId: game.fixtureId,
      revision: game.revision,
      fingerprint: game.approvalFingerprint ?? game.fingerprint,
      ...(game.ezScoreMultiplier === undefined
        ? {}
        : {
            ezScoreMultiplier: game.ezScoreMultiplier,
            statisticsScorePolicy: STATISTICS_SCORE_POLICY,
          }),
    }));
  const rows: PlayerRow[] = report.players.map((player) => {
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
      username: identities.get(player.userId) ?? String(player.userId),
      classification: null,
    };
  });
  midrankIndices(
    rows,
    (a, b) => b.era - a.era,
    (row, index) => {
      row.eraIndex = index;
    },
  );
  midrankIndices(
    rows,
    (a, b) => b.dra - a.dra,
    (row, index) => {
      row.draIndex = index;
    },
  );
  midrankIndices(
    rows,
    (a, b) => b.rws - a.rws || b.dra - a.dra,
    (row, index) => {
      row.rwsIndex = index;
    },
  );
  rows.sort((a, b) => b.mra - a.mra || a.userId - b.userId);
  rows.forEach((row, index) => {
    row.rank =
      index && row.mra === rows[index - 1].mra
        ? rows[index - 1].rank
        : index + 1;
  });
  const players = rows.map((row) => ({
    ...row,
    classification: classifyPlayer(row, report.playerCount),
  }));
  return {
    policy: MRA_V4_POLICY,
    classificationPolicy: PLAYER_CLASS_POLICY,
    players,
    evidence,
    fingerprint: createHash("sha256")
      .update(JSON.stringify([report, evidence, players]))
      .digest("hex"),
    gameCount: report.mapCount,
    scoreCount: report.scoreCount,
    playerCount: report.playerCount,
    issues,
  };
}
