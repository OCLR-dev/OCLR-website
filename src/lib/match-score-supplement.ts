import { HttpError } from "./http-error";
import type {
  MatchGame,
  MatchScore,
  MatchSource,
  ReviewedResult,
  SupplementalMatchScore,
} from "./match-model";

/** Supplement only games represented in the published result. */
export function scoreSupplementGames(
  games: readonly MatchGame[],
  proposal: ReviewedResult,
) {
  const outcomes = proposal.referee?.games;
  return games.filter((game) => {
    if (!game.endTime || game.beatmapId === null) return false;
    if (!outcomes) return proposal.games.some((row) => row.gameId === game.id);
    return (
      outcomes.filter((row) => row.beatmapId === game.beatmapId).length === 1 &&
      games.filter((row) => row.beatmapId === game.beatmapId).length === 1
    );
  });
}

export function applyScoreSupplements(
  game: MatchGame,
  supplements: readonly SupplementalMatchScore[] = [],
): MatchGame {
  const additions = supplements
    .filter((score) => score.gameId === game.id)
    .map((score): MatchScore => ({
      osuId: score.osuId,
      total: score.total,
      team: score.team,
      slot: score.slot,
      passed: score.passed,
      mods: score.mods,
      accuracy: score.accuracy,
      combo: score.combo,
      ...(score.hitCounts ? { hitCounts: score.hitCounts } : {}),
      providerFields: {},
      problems: [],
    }));
  return additions.length
    ? {
        ...game,
        scores: [...game.scores, ...additions].sort(
          (a, b) => (a.slot ?? Infinity) - (b.slot ?? Infinity),
        ),
      }
    : game;
}

export function validateScoreSupplements(
  games: readonly MatchGame[],
  proposal: ReviewedResult,
  scores: readonly SupplementalMatchScore[],
) {
  validateGameScores(scoreSupplementGames(games, proposal), proposal, scores);
}

export function withDraftScores(
  source: MatchSource,
  scores: readonly SupplementalMatchScore[] = [],
) {
  if (!scores.length) return source;
  return {
    ...source,
    games: source.games.map((game) => applyScoreSupplements(game, scores)),
  };
}

export function validateGameScores(
  eligible: readonly MatchGame[],
  proposal: {
    rosterSnapshot: ReviewedResult["rosterSnapshot"];
    teamIds: readonly string[];
  },
  scores: readonly SupplementalMatchScore[],
) {
  for (const gameId of new Set(scores.map((score) => score.gameId))) {
    const game = eligible.find((entry) => entry.id === gameId);
    if (!game?.endTime || game.beatmapId === null || !game.scores.length)
      throw new HttpError(400, "Select a completed game with recorded scores.");

    const additions = scores.filter((score) => score.gameId === gameId);
    const merged = applyScoreSupplements(game, additions);
    const slots = new Set(game.scores.map((score) => score.slot));
    const players = new Set(game.scores.map((score) => score.osuId));
    for (const score of additions) {
      const teams = proposal.rosterSnapshot.filter((roster) =>
        roster.osuIds.includes(score.osuId),
      );
      const team = teams[0];
      if (teams.length !== 1 || !proposal.teamIds.includes(team.teamId))
        throw new HttpError(
          400,
          "Select a player on one published match roster.",
        );
      if (players.has(score.osuId))
        throw new HttpError(
          409,
          "This player already has a score in the game.",
        );
      if (score.slot !== null && slots.has(score.slot))
        throw new HttpError(
          409,
          "This lobby slot already has a score in the game.",
        );
      const inconsistentSide = merged.scores.some((row) => {
        if (!row.osuId || (row.team !== "red" && row.team !== "blue"))
          return false;
        const matchedTeam = proposal.rosterSnapshot.filter((roster) =>
          roster.osuIds.includes(row.osuId!),
        );
        return (
          matchedTeam.length === 1 &&
          (matchedTeam[0].teamId === team.teamId) !== (row.team === score.team)
        );
      });
      if (inconsistentSide)
        throw new HttpError(
          400,
          "The lobby side conflicts with the published roster.",
        );
      if (score.slot !== null) slots.add(score.slot);
      players.add(score.osuId);
    }
    if (
      merged.scores.length > 64 ||
      ["red", "blue"].some(
        (side) =>
          !Number.isSafeInteger(
            merged.scores
              .filter((score) => score.team === side)
              .reduce((sum, score) => sum + (score.total ?? 0), 0),
          ),
      )
    )
      throw new HttpError(
        400,
        "The supplemental score exceeds the game limits.",
      );
  }
}
