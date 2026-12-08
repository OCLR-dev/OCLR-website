import { publicSeasonPerformance } from "./public-season-performance";
import { publicSeasonScores } from "./season-statistics-source";
import { and, eq, ne } from "drizzle-orm";
import { db } from "@/db";
import { fixtures as fixtureTable } from "@/db/schema";
import { approvedRatingGames } from "./approved-rating-games";
import type { User } from "./auth/sessions";
import { assertReadCapability } from "./auth/staff";
import { remoteMode } from "./data-source";
import { RemoteDataError } from "./remote-errors";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { assertRemoteSubject, frontendResource } from "./frontend-resource";
import { HttpError } from "./http-error";
import { supportsRankingReads } from "./player-leaderboard";
import { publicCompetition } from "./public-competition";
import { ratingIdentities } from "./rating-data";
import { seasonSeriesBuilder } from "./season-series-source";
import { matchRatingSnapshotV4 } from "./match-rating-v4";
import {
  ratingSnapshot,
  type MatchRatingSnapshot,
} from "./rating-snapshot";
import { readTournament } from "./tournament-reads";

type PublicMatchRating = ExplicitReadData<"publicMatchRating">;
type PublicRoundRatings = ExplicitReadData<"publicRoundRatings">;

async function databaseMatchRatingWorkspace(
  actor: User,
  slug: string,
  fixtureId: string,
): Promise<MatchRatingSnapshot> {
  await assertReadCapability(actor, "approve_results", slug);
  return db().transaction(
    async (tx) => {
      await assertReadCapability(actor, "approve_results", slug, tx);
      if (!(await readTournament(slug, tx)))
        throw new HttpError(404, "Tournament not found.");
      const games = (await approvedRatingGames(slug, tx)).filter(
        (g) => g.fixtureId === fixtureId,
      );
      return matchRatingSnapshotV4(
        games,
        await ratingIdentities(slug, tx),
      );
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function matchRatingWorkspace(
  actor: User,
  slug: string,
  fixtureId: string,
): Promise<MatchRatingSnapshot> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    return frontendResource<MatchRatingSnapshot>("matchRatingWorkspace", {
      slug,
      fixtureId,
    });
  }
  return databaseMatchRatingWorkspace(actor, slug, fixtureId);
}

async function databasePublicMatchRating(
  slug: string,
  fixtureId: string,
): Promise<PublicMatchRating> {
  if (!process.env.DATABASE_URL) return null;
  return db().transaction(
    async (tx) => {
      const competition = await publicCompetition(slug, tx);
      const fixture = competition?.fixtures.find(
        (f) => f.id === fixtureId && f.result && f.stage !== "exhibition",
      );
      if (!fixture?.result) return null;
      const identities = await ratingIdentities(slug, tx, [
        fixture.home.team!.id,
        fixture.away.team!.id,
      ]);
      const games = (await approvedRatingGames(slug, tx)).filter(
        (g) =>
          g.fixtureId === fixtureId && g.revision === fixture.result!.revision,
      );
      // No public record may identify a private substitute, even via the source evidence.
      if (games.some((g) => g.scores.some((s) => !identities.has(s.userId))))
        return null;
      return matchRatingSnapshotV4(games, identities);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function publicMatchRating(
  slug: string,
  fixtureId: string,
): Promise<PublicMatchRating> {
  if (remoteMode()) {
    return frontendResource<PublicMatchRating>("publicMatchRating", {
      slug,
      fixtureId,
    });
  }
  return databasePublicMatchRating(slug, fixtureId);
}

type PublicSeasonSeries = ExplicitReadData<"publicSeasonSeries">;

async function databasePublicSeasonSeries(
  slug: string,
  includeStatistics: boolean,
): Promise<PublicSeasonSeries> {
  if (!process.env.DATABASE_URL) return null;
  return db().transaction(
    async (tx) => {
      const performance = await publicSeasonPerformance(slug, tx);
      if (!performance) return null;
      const { fixtures, names, teams, games } = performance;
      const series = seasonSeriesBuilder(
        fixtures.map((f) => ({
          id: f.id,
          roundId: f.roundId,
          roundName: f.roundName,
          complete: !!f.result?.games.length,
        })),
        names,
        teams,
      );
      for (const { fixture, gameId, sides, rating } of games) {
        if (!rating) {
          series.exclude(fixture.id, gameId);
          continue;
        }
        series.add({
          fixtureId: fixture.id,
          gameId,
          slot: rating.slot ?? null,
          beatmapId: rating.beatmapId ?? null,
          teamIds: sides,
          winnerTeamId: rating.winnerTeamId,
          scoringType: rating.scoringType ?? null,
          ...(rating.ezScoreMultiplier === undefined
            ? {}
            : { ezScoreMultiplier: rating.ezScoreMultiplier }),
          scores: rating.scores,
        });
      }
      return {
        ...series.finish(),
        ...(includeStatistics
          ? { statisticsScores: publicSeasonScores(performance) }
          : {}),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function publicSeasonSeries(
  slug: string,
  includeStatistics = false,
): Promise<PublicSeasonSeries> {
  if (remoteMode()) {
    if (!(await supportsRankingReads(40))) return null;
    try {
      return await frontendResource<PublicSeasonSeries>("publicSeasonSeries", {
        slug,
        ...(includeStatistics && (await supportsRankingReads(64))
          ? { statistics: "1" }
          : {}),
      });
    } catch (error) {
      if (error instanceof RemoteDataError && error.code === "NOT_FOUND")
        return null;
      throw error;
    }
  }
  return databasePublicSeasonSeries(slug, includeStatistics);
}

/** Same population and approval gates as single fixtures, with raw-game reaggregation. */
async function databasePublicRoundRatings(
  slug: string,
): Promise<PublicRoundRatings> {
  if (!process.env.DATABASE_URL) return [];
  return db().transaction(
    async (tx) => {
      const competition = await publicCompetition(slug, tx);
      if (!competition) return [];
      const fixtures = competition.fixtures.filter(
        (f) => f.status !== "cancelled" && f.stage !== "exhibition",
      );
      const identities = await ratingIdentities(slug, tx, [
        ...new Set(
          fixtures.flatMap((f) =>
            [f.home.team?.id, f.away.team?.id].filter(
              (id): id is string => !!id,
            ),
          ),
        ),
      ]);
      const games = await approvedRatingGames(slug, tx);
      const allFixtures = await tx
        .select({ id: fixtureTable.id, roundId: fixtureTable.roundId })
        .from(fixtureTable)
        .where(
          and(
            eq(fixtureTable.editionSlug, slug),
            ne(fixtureTable.status, "cancelled"),
          ),
        );
      return [...new Set(fixtures.map((f) => f.roundId))].flatMap((roundId) => {
        const round = fixtures.filter((f) => f.roundId === roundId);
        const scopes = [
          { key: "", name: "", teamIds: null as string[] | null },
          ...competition.groups.map((g) => ({
            key: g.key,
            name: g.name,
            teamIds: g.rows.map((r) => r.team.id),
          })),
        ];
        return scopes
          .filter((scope) => !scope.key || round[0].stage === "group")
          .flatMap((scope) => {
            const selected = round.filter(
              (f) =>
                !scope.teamIds ||
                (scope.teamIds.includes(f.home.team?.id ?? "") &&
                  scope.teamIds.includes(f.away.team?.id ?? "")),
            );
            if (!selected.length) return [];
            const available = selected.filter((f) => f.result);
            const ids = new Set(available.map((f) => f.id));
            const source = games.filter((g) => ids.has(g.fixtureId));
            const withheld = source.some((g) =>
              g.scores.some((s) => !identities.has(s.userId)),
            );
            const report = ratingSnapshot(withheld ? [] : source, identities);
            const complete =
              available.length === selected.length &&
              !report.issues.length &&
              !withheld &&
              available.every((f) =>
                source.some((g) => g.fixtureId === f.id),
              ) &&
              allFixtures
                .filter((f) => f.roundId === roundId)
                .every((f) => round.some((p) => p.id === f.id));
            return [
              {
                roundId,
                roundName: round[0].roundName,
                stage: round[0].stage,
                groupKey: scope.key,
                groupName: scope.name,
                publishedFixtures: selected.length,
                ratedFixtures: withheld
                  ? 0
                  : available.filter((f) =>
                      source.some((g) => g.fixtureId === f.id),
                    ).length,
                complete,
                report,
              },
            ];
          });
      });
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function publicRoundRatings(
  slug: string,
): Promise<PublicRoundRatings> {
  if (remoteMode()) {
    return frontendResource<PublicRoundRatings>("publicRoundRatings", { slug });
  }
  return databasePublicRoundRatings(slug);
}
