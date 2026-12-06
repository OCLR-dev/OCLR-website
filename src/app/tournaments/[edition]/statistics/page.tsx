import { EventStatistics } from "@/components/event-statistics";
import { RoundRatings } from "@/components/round-ratings";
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
import { remotePage } from "@/lib/remote-page";
import { remoteMode } from "@/lib/data-source";
import { publicRoundRatings, publicSeasonSeries } from "@/lib/ratings";
import { archiveSeasonSeries } from "@/lib/season-series-source";
import { notFound } from "next/navigation";

export const dynamic = "force-dynamic";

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
    return <EventStatistics edition={slug} scores={preview ?? []} />;
  let scores: EventScore[] = [];
  let coverage: PublicArchiveStatistics | undefined;
  try {
    const data = await publicArchiveStatistics(slug);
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
    scores = data.plays.map((p) => ({
      osuId: p.osuId,
      teamId: p.teamId,
      player:
        data.players.find((u) => u.osuId === p.osuId)?.username ??
        String(p.osuId),
      team: data.teams.find((t) => t.id === p.teamId)?.name ?? p.teamId,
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
  const [series, rounds] = coverage
    ? ([archiveSeasonSeries(coverage), null] as const)
    : await Promise.all([publicSeasonSeries(slug), publicRoundRatings(slug)]);
  const references = publicMatchReferences(
    edition.archive?.matches.filter(recordedArchiveMatch) ?? [],
  );
  return (
    <EventStatistics
      edition={slug}
      scores={coverage ? scores : (preview ?? [])}
      coverage={coverage}
      matchReferences={coverage?.fixtures.map(({ id }) => [
        id,
        references.referenceFor(id),
      ])}
      series={series}
      roundRatings={rounds && <RoundRatings slug={slug} data={rounds} />}
    />
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
