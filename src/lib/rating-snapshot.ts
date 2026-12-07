import { createHash } from "node:crypto";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { MRA_V4_POLICY } from "./mra-v4";
import { classifyPlayer, PLAYER_CLASS_POLICY } from "./player-class";
import { calculateRatingV4, toMraV4Games } from "./rating-v4";
import { STATISTICS_SCORE_POLICY } from "./statistics-score";
import type { RatingGame } from "./yumu-rating";

type MatchRatingWorkspace = ExplicitReadData<"matchRatingWorkspace">;

/** Existing workspace shape; read contracts still accept a stored v1 policy. */
export type RatingSnapshot = MatchRatingWorkspace;
/** Approved-game report for one comparison scope, always using MRA v4 now. */
export type MatchRatingSnapshot = Omit<RatingSnapshot, "policy"> & {
  policy: typeof MRA_V4_POLICY;
};
export type DisplayRatingSnapshot = RatingSnapshot | MatchRatingSnapshot;

/**
 * Build one v4 report from the games in the current scope. A single fixture
 * passes only that fixture's games; a round, series or award week passes its
 * whole union, so guidance and scaling stay inside the displayed comparison.
 */
export function ratingSnapshot(
  games: RatingGame[],
  identities: Map<number, string>,
): MatchRatingSnapshot {
  const uniqueGames = [
    ...new Map(games.map((game) => [game.gameId, game])).values(),
  ];
  const inputs = toMraV4Games(uniqueGames);
  const { report, players: rows } = calculateRatingV4(inputs);
  const issues = [
    ...new Set(
      uniqueGames.flatMap((game) =>
        game.problem ? [`Game ${game.gameId}: ${game.problem}`] : [],
      ),
    ),
  ].sort();
  const prepared = new Set(report.preparedGameIds);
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
  const players = rows.map((row) => ({
    ...row,
    username: identities.get(row.userId) ?? String(row.userId),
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

/** Compatibility alias used by the single-fixture page. */
export const matchRatingSnapshotV4 = ratingSnapshot;
