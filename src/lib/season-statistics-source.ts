import type { EventScore } from "./event-statistics";
import type { publicSeasonPerformance } from "./public-season-performance";

type PublicSeasonPerformance = NonNullable<
  Awaited<ReturnType<typeof publicSeasonPerformance>>
>;

/** Project the reviewed scores before applying rating-specific eligibility. */
export function publicSeasonScores({
  games,
  names,
  teams,
}: PublicSeasonPerformance): EventScore[] {
  const scores: EventScore[] = [];
  for (const copies of Map.groupBy(games, (game) => game.gameId).values()) {
    const [{ fixture, gameId, sides, exMode, rating }] = copies;
    if (
      copies.length !== 1 ||
      !rating ||
      new Set(rating.scores.map(({ userId }) => userId)).size !==
        rating.scores.length ||
      rating.scores.some(
        ({ userId, teamId, total }) =>
          !names.has(userId) ||
          !teams.has(teamId) ||
          !sides.includes(teamId) ||
          !Number.isSafeInteger(total) ||
          total < 0,
      )
    )
      continue;
    const mapId = rating.beatmapId ?? null;
    const beatmap = rating.beatmap;
    const title =
      [beatmap?.artist, beatmap?.title, beatmap?.difficulty]
        .filter(Boolean)
        .join(" - ") || (mapId === null ? "—" : `#${mapId}`);
    for (const score of rating.scores) {
      scores.push({
        osuId: score.userId,
        teamId: score.teamId,
        player: names.get(score.userId)!,
        team: teams.get(score.teamId)!,
        round: fixture.roundName,
        roundId: fixture.roundId,
        slot: rating.slot ?? "—",
        title,
        mapId,
        score: score.total,
        rawScore: score.rawTotal,
        scoreMultiplier: score.scoreMultiplier,
        accuracy: score.accuracy ?? null,
        combo: score.combo ?? null,
        ...(score.hits ? { hits: score.hits } : {}),
        mods: score.mods?.join(" ") ?? "",
        grade: score.grade ?? undefined,
        mp: fixture.result?.mpId ?? null,
        ...(exMode ? { exMode: true } : {}),
        game: String(gameId),
        fixture: fixture.id,
        fixtureLabel: fixture.label,
        fixturePosition: fixture.position,
      });
    }
  }
  return scores;
}
