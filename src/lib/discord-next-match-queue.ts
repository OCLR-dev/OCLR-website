import { and, eq, exists, sql } from "drizzle-orm";
import type { db } from "@/db";
import {
  discordNextMatches as deliveries,
  discordResultSettings as settings,
  tournamentRounds,
  tournamentStages,
} from "@/db/schema";
import { publicCompetition, type PublicFixture } from "./public-competition";

type Writer = Pick<ReturnType<typeof db>, "select" | "insert">;

export function knockoutPair(match: PublicFixture) {
  if (
    match.stage !== "knockout" ||
    !match.confirmed ||
    !match.home.team ||
    !match.away.team
  )
    return null;
  // A side swap is still the same matchup for the two captains.
  const [teamOneId, teamTwoId] = [
    match.home.team.id,
    match.away.team.id,
  ].sort();
  return { fixtureId: match.id, teamOneId, teamTwoId };
}

export function upcomingKnockout(match: PublicFixture) {
  return (
    match.status === "scheduled" &&
    !match.result &&
    (!match.scheduledAt || Date.parse(match.scheduledAt) > Date.now())
  );
}

// The caller holds the edition write lock. Compare public identities across the
// actual write so enabling a webhook cannot backfill already-known opponents.
export async function prepareNextMatchNotices(
  tx: Writer,
  slug: string,
  roundId?: string,
) {
  const [target] = await tx
    .select({ id: settings.proposalDestinationId })
    .from(settings)
    .where(
      and(
        eq(settings.editionSlug, slug),
        eq(settings.proposalsEnabled, true),
        exists(
          tx
            .select({ id: tournamentRounds.id })
            .from(tournamentRounds)
            .innerJoin(
              tournamentStages,
              eq(tournamentStages.id, tournamentRounds.stageId),
            )
            .where(
              and(
                eq(tournamentStages.editionSlug, slug),
                roundId ? eq(tournamentRounds.id, roundId) : undefined,
                eq(tournamentStages.kind, "knockout"),
              ),
            ),
        ),
      ),
    );
  const destinationId = target?.id;
  if (!destinationId) return;
  const before = new Map(
    (await publicCompetition(slug, tx))?.fixtures.map((match) => [
      match.id,
      knockoutPair(match),
    ]),
  );
  return async () => {
    const competition = await publicCompetition(slug, tx);
    const notices = (competition?.fixtures ?? []).flatMap((match) => {
      const pair = knockoutPair(match);
      const previous = before.get(match.id);
      if (
        !pair ||
        !upcomingKnockout(match) ||
        (pair.teamOneId === previous?.teamOneId &&
          pair.teamTwoId === previous?.teamTwoId)
      )
        return [];
      return [{ ...pair, destinationId }];
    });
    if (notices.length) {
      await tx
        .insert(deliveries)
        .values(notices)
        .onConflictDoUpdate({
          target: [
            deliveries.fixtureId,
            deliveries.teamOneId,
            deliveries.teamTwoId,
          ],
          // A stale, unsent pairing can become valid again. Never repeat a sent
          // or ambiguous message, including after a withdrawal or side swap.
          set: {
            status: "pending",
            destinationId,
            failure: null,
            attempts: 0,
            updatedAt: new Date(),
            nextAttemptAt: new Date(),
          },
          setWhere: sql`${deliveries.status} = 'cancelled' AND ${deliveries.failure} IS NULL`,
        });
    }
  };
}
