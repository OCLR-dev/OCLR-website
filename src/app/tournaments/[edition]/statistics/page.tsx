import { unstable_cache } from "next/cache";
import { after } from "next/server";
import {
  EventStatistics,
  type SeriesProfile,
} from "@/components/event-statistics";
import { RoundRatings } from "@/components/round-ratings";
import { getAppTranslations } from "@/i18n/server";
import { archiveMatchLabel } from "@/lib/archive-match-label";
import {
  publicArchiveStatistics,
  type PublicArchiveStatistics,
} from "@/lib/archive-statistics-reads";
import { getPublicEdition } from "@/lib/content";
import { recordedArchiveMatch } from "@/lib/historical-archive";
import { publicMatchReferences } from "@/lib/public-url-aliases";
import { previewScores, type EventScore } from "@/lib/event-statistics";
import { HttpError } from "@/lib/http";
import {
  cachedDirectoryStatistics,
  refreshDirectoryStatistics,
} from "@/lib/osu-profiles";
import { playerLeaderboard } from "@/lib/player-leaderboard";
import { remotePage } from "@/lib/remote-page";
import { remoteMode } from "@/lib/data-source";
import { publicRoundRatings, publicSeasonSeries } from "@/lib/ratings";
import {
  seasonPerformances,
  type SeriesPerformance,
} from "@/lib/season-series-model";
import { archiveSeasonSeries } from "@/lib/season-series-source";
import { seasonPageTitle } from "@/lib/season-page-title";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();
  const { edition } = await params;
  return { title: seasonPageTitle(edition, tr("Statistics")) };
}

// Archive and round reports retain the existing short data cache. Live scores
// are read on request so a withdrawn result is absent from the next response.
const archiveStatisticsCache = unstable_cache(
  (slug: string) => publicArchiveStatistics(slug),
  ["statistics-archive"],
  { revalidate: 60 },
);
const roundRatingsCache = unstable_cache(
  (slug: string) => publicRoundRatings(slug),
  ["statistics-round-ratings"],
  { revalidate: 60 },
);
// Saved profiles supply both the cards' pp and their banner artwork. Read them on
// each render so profiles filled after a response appear on the next visit.
async function localSeriesProfiles(ids: number[]) {
  const { statistics, art, refreshIds } = await cachedDirectoryStatistics(ids);
  const profiles: Record<number, SeriesProfile> = {};
  for (const id of ids)
    profiles[id] = {
      coverUrl: art.get(id)?.coverUrl ?? null,
      pp: statistics.get(id)?.pp ?? null,
    };
  return { profiles, refreshIds };
}
// Remote deployments have no local profile cache. The saved career leaderboard
// already carries the saved pp and artwork used by its player cards.
async function remoteSeriesProfiles(ids: number[]) {
  try {
    const leaderboard = await playerLeaderboard();
    const players = new Map(
      leaderboard.players.map((player) => [player.osuId, player] as const),
    );
    const profiles: Record<number, SeriesProfile> = {};
    for (const id of ids)
      profiles[id] = {
        coverUrl: leaderboard.art.get(id)?.coverUrl ?? null,
        pp: players.get(id)?.pp ?? null,
      };
    return profiles;
  } catch {
    // A stale or unavailable saved leaderboard leaves the rating tables intact.
    return {};
  }
}

async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const { edition: slug } = await params;
  const edition = await getPublicEdition(slug);
  if (!edition) notFound();
  const preview = previewScores(slug);
  if (!remoteMode() && !process.env.DATABASE_URL)
    return (
      <EventStatistics
        edition={slug}
        scores={preview ?? []}
        archive={Boolean(edition.archive)}
      />
    );
  let scores: EventScore[] = preview ?? [];
  let coverage: PublicArchiveStatistics | undefined;
  try {
    const data = remoteMode()
      ? await publicArchiveStatistics(slug)
      : await archiveStatisticsCache(slug);
    coverage =
      slug === "s6"
        ? {
            ...data,
            fixtures: data.fixtures.map((fixture) => ({
              ...fixture,
              label: archiveMatchLabel({ editionSlug: slug }, fixture),
            })),
          }
        : data;
    // Preserve the first recorded label if a legacy archive repeats an ID.
    const playerNames = new Map<number, string>();
    for (const { osuId, username } of data.players)
      if (!playerNames.has(osuId)) playerNames.set(osuId, username);
    const teamNames = new Map<string, string>();
    for (const { id, name } of data.teams)
      if (!teamNames.has(id)) teamNames.set(id, name);
    scores = data.plays.map((p) => ({
      osuId: p.osuId,
      teamId: p.teamId,
      player: playerNames.get(p.osuId) ?? String(p.osuId),
      team: teamNames.get(p.teamId) ?? p.teamId,
      round: p.stage,
      slot: p.slot,
      title: p.title,
      mapId: p.beatmapId,
      score: p.score,
      rawScore: p.rawScore,
      scoreMultiplier: p.scoreMultiplier,
      accuracy: p.accuracy,
      combo: p.combo,
      mods: p.mods.join(" "),
      mp: p.offline ? null : p.mpId,
      ...(p.offline ? { offline: true } : {}),
      game: String(p.gameId),
      fixture: p.fixtureId,
    }));
  } catch (error) {
    if (!(error instanceof HttpError && error.status === 404)) throw error;
  }
  // Use one archive release for both projections. A missing archive selects the live reader;
  // an empty or partial release is not supplemented with games from another authority.
  let series: Awaited<ReturnType<typeof publicSeasonSeries>> = null;
  let rounds: Awaited<ReturnType<typeof publicRoundRatings>> | null = null;
  if (coverage) {
    series = archiveSeasonSeries(coverage);
  } else {
    const [live, roundReports] = await Promise.all([
      publicSeasonSeries(slug, true),
      remoteMode() ? publicRoundRatings(slug) : roundRatingsCache(slug),
    ]);
    rounds = roundReports;
    if (live) {
      const { statisticsScores, ...seriesData } = live;
      series = seriesData;
      if (statisticsScores?.length) scores = statisticsScores;
    }
  }
  // Each round's table reuses the series table columns, so aggregate the same
  // counted plays and team sides once per rating scope.
  const roundPerformances: Record<string, Record<number, SeriesPerformance>> = {};
  const roundTeams: Record<string, Record<number, string>> = {};
  if (series && rounds?.length) {
    const games = new Map(
      series.games.map((game) => [game.gameId, game] as const),
    );
    const teamNames = new Map(series.teams.map((team) => [team.id, team.name]));
    for (const scope of rounds) {
      const scoped = scope.report.evidence.flatMap(({ gameId }) => {
        const game = games.get(gameId);
        return game ? [game] : [];
      });
      const record: Record<number, SeriesPerformance> = {};
      for (const [userId, value] of seasonPerformances(scoped))
        record[userId] = value;
      const sides = new Map<number, Set<string>>();
      for (const game of scoped) {
        for (const score of game.scores) {
          const ids = sides.get(score.userId) ?? new Set<string>();
          ids.add(score.teamId);
          sides.set(score.userId, ids);
        }
      }
      const key = `${scope.roundId}/${scope.groupKey}`;
      roundPerformances[key] = record;
      roundTeams[key] = Object.fromEntries(
        [...sides].map(([userId, ids]) => [
          userId,
          [...ids]
            .sort()
            .map((id) => teamNames.get(id) ?? id)
            .join(" / "),
        ]),
      );
    }
  }
  // Public saved profiles only: the cards never refresh the provider during a
  // read. Missing snapshots are filled after the response by the same bounded
  // refresh the player directory schedules.
  const profileIds = series
    ? [...new Set(series.players.map((player) => player.userId))]
    : [];
  let profiles: Record<number, SeriesProfile> = {};
  let refreshIds: number[] = [];
  if (profileIds.length) {
    if (remoteMode()) profiles = await remoteSeriesProfiles(profileIds);
    else ({ profiles, refreshIds } = await localSeriesProfiles(profileIds));
  }
  if (refreshIds.length)
    after(async () => {
      try {
        await refreshDirectoryStatistics(
          refreshIds,
          async () => new Set(refreshIds),
        );
      } catch {
        // Stats refresh must never prevent an otherwise usable page.
      }
    });
  const roundPp: Record<number, number | null> = {};
  for (const [id, profile] of Object.entries(profiles))
    roundPp[Number(id)] = profile.pp;
  const references = publicMatchReferences(
    edition.archive?.matches.filter(recordedArchiveMatch) ?? [],
  );
  return (
    <EventStatistics
      edition={slug}
      archive={Boolean(edition.archive)}
      scores={scores}
      coverage={
        coverage && {
          slug: coverage.slug,
          fixtures: coverage.fixtures,
          poolFixtures: coverage.poolFixtures,
          stages: coverage.stages,
          teams: coverage.teams,
        }
      }
      matchReferences={coverage?.fixtures.map(({ id }) => [
        id,
        references.referenceFor(id),
      ])}
      series={series}
      profiles={profiles}
      roundRatings={
        rounds && (
          <RoundRatings
            slug={slug}
            data={rounds}
            flat
            performances={roundPerformances}
            teams={roundTeams}
            pp={roundPp}
            covers={Object.fromEntries(
              Object.entries(profiles).map(([id, profile]) => [
                Number(id),
                profile.coverUrl,
              ]),
            )}
          />
        )
      }
    />
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
