import { slotLabel } from "./mappool-model";
import type { MatchSource, ReviewedResult } from "./match-model";
import type { FixtureReviewContext } from "./fixture-read-contracts";

type Result = Pick<
  ReviewedResult,
  | "sourceFingerprint"
  | "teamIds"
  | "games"
  | "decisions"
  | "referee"
  | "poolSnapshot"
>;

type Source = Pick<MatchSource, "fingerprint" | "games">;
type Pool = FixtureReviewContext["pool"];

export type ProgressGame = {
  id: number | string;
  beatmapId: number | null;
  setId?: number | null;
  title?: string | null;
  artist?: string | null;
  startTime?: string | null;
  slot?: string;
  winnerTeamId: string | null;
  scores?: [number, number];
  excluded?: boolean;
  reason?: string;
  substitutions?: { osuId: number; teamId: string }[];
};

function savedGames(result: Result, source: Source | null) {
  const games = new Map<number | string, ProgressGame>();
  if (result.referee) {
    for (const game of result.referee.games) {
      games.set(game.attemptId, {
        id: game.attemptId,
        beatmapId: game.beatmapId,
        slot: game.category,
        winnerTeamId: game.winnerTeamId,
      });
    }
    return { games, ordered: [...games.values()], excluded: 0 };
  }

  // Submitted decisions can arrive in any order. Only the matching snapshot
  // can place excluded attempts among the saved, ordered scoring games.
  for (const game of result.games) {
    games.set(game.gameId, {
      id: game.gameId,
      beatmapId: game.beatmapId,
      setId: game.beatmap?.setId,
      title: game.beatmap?.title,
      artist: game.beatmap?.artist,
      scores: [game.homeScore, game.awayScore],
      winnerTeamId: game.winnerTeamId,
    });
  }
  const counted = [...games.values()];
  for (const decision of result.decisions) {
    const saved = games.get(decision.gameId);
    if (saved && decision.substitutions.length) {
      saved.substitutions = decision.substitutions
        .map(({ osuId, teamId }) => ({ osuId, teamId }))
        .sort((a, b) => a.osuId - b.osuId);
    }
    if (decision.included || saved) continue;
    games.set(decision.gameId, {
      id: decision.gameId,
      beatmapId: null,
      winnerTeamId: null,
      excluded: true,
      reason: decision.reason,
    });
  }
  const excluded = games.size - counted.length;
  if (source?.fingerprint === result.sourceFingerprint) {
    const ordered: ProgressGame[] = [];
    const seen = new Set<number>();
    for (const row of source.games) {
      const game = games.get(row.id);
      if (!game || seen.has(row.id)) continue;
      seen.add(row.id);
      const sameMap =
        game.excluded ||
        (row.beatmapId != null && row.beatmapId === game.beatmapId);
      ordered.push({
        ...game,
        startTime: row.startTime,
        setId: game.setId ?? (sameMap ? row.beatmap?.setId : null),
        ...(game.excluded && {
          beatmapId: row.beatmapId,
          title: row.beatmap?.title,
          artist: row.beatmap?.artist,
        }),
      });
    }
    if (ordered.length === games.size) return { games, ordered, excluded };
  }
  return { games, ordered: counted, excluded };
}

/** Count a saved outcome once, even if the same beatmap was played repeatedly. */
export function matchReviewProgress(
  result: Result,
  source: Source | null,
  pool: Pool,
  published?: Result | null,
) {
  const { games, ordered, excluded } = savedGames(result, source);
  const previous = published ? savedGames(published, null).games : null;
  const slots = new Map<number, string | null>();
  for (const entry of result.poolSnapshot?.entries ?? pool?.entries ?? []) {
    slots.set(
      entry.beatmapId,
      slots.has(entry.beatmapId)
        ? null
        : slotLabel(entry.category, entry.position),
    );
  }
  const titles = new Map(
    pool?.entries.map((entry) => [entry.beatmapId, entry.title]),
  );
  let homeWins = 0;
  let awayWins = 0;
  // Pair only the next counted play with the latest excluded attempt on
  // this map. Indices refer to the complete timeline, even when filtered.
  const excludedAttempts = new Map<number, number>();
  const steps = ordered.map((game, index) => {
    let replayOf: number | undefined;
    if (game.beatmapId != null) {
      if (game.excluded) excludedAttempts.set(game.beatmapId, index);
      else {
        replayOf = excludedAttempts.get(game.beatmapId);
        excludedAttempts.delete(game.beatmapId);
      }
    }
    const side = game.excluded
      ? "excluded"
      : game.winnerTeamId === result.teamIds[0]
        ? "home"
        : game.winnerTeamId === result.teamIds[1]
          ? "away"
          : "tie";
    if (side === "home") homeWins++;
    if (side === "away") awayWins++;
    const prior = previous?.get(game.id);
    const changed =
      !!previous &&
      (!prior ||
        prior.excluded !== game.excluded ||
        (!game.excluded && prior.beatmapId !== game.beatmapId) ||
        prior.winnerTeamId !== game.winnerTeamId ||
        prior.scores?.[0] !== game.scores?.[0] ||
        prior.scores?.[1] !== game.scores?.[1] ||
        JSON.stringify(prior.substitutions) !==
          JSON.stringify(game.substitutions));
    return {
      ...game,
      index,
      replayOf,
      title: game.title || (game.beatmapId ? titles.get(game.beatmapId) : null),
      slot: (game.beatmapId && slots.get(game.beatmapId)) || game.slot,
      homeWins,
      awayWins,
      side,
      changed,
      prior,
    };
  });
  // An old counted game may be absent or excluded in a later snapshot whose
  // source is no longer loaded. Keep its published score available to compare.
  const displayed = new Set(steps.map((game) => game.id));
  const removed = previous
    ? [...previous.values()].filter(
        (game) => !game.excluded && !displayed.has(game.id),
      )
    : [];
  return {
    steps,
    removed,
    excluded,
    missingHistory: games.size !== steps.length,
  };
}
