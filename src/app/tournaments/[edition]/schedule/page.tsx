import { PlayoffStandings } from "@/components/playoff-guide";
import { playoffStandings, playoffFormat } from "@/lib/playoff-format";
import { EventSchedule } from "@/components/event-schedule";
import { historicalPage } from "@/components/historical-archive";
import { RefreshAt } from "@/components/refresh-at";
import { ScheduleLiveRefresh } from "@/components/schedule-live-refresh";
import { getAppTranslations } from "@/i18n/server";
import { beatmapListCoverUrl } from "@/lib/beatmap-artwork";
import { getPublicEdition } from "@/lib/content";
import { formatDate } from "@/lib/editions";
import { eventPreview, type EventMatch } from "@/lib/event-preview";
import { nextFixtureStart } from "@/lib/fixture-status";
import { publicMappools } from "@/lib/mappool-reads";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import {
  publicCompetition,
  type PublicFixture,
} from "@/lib/public-competition";
import {
  publicMatchHref,
  publicMatchReferences,
} from "@/lib/public-url-aliases";
import { remotePage } from "@/lib/remote-page";
import { seasonPageTitle } from "@/lib/season-page-title";
import { notFound } from "next/navigation";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();
  return { title: seasonPageTitle((await params).edition, tr("Schedule")) };
}

function openingStage(fixtures: PublicFixture[], now = Date.now()) {
  const live = fixtures.find((fixture) => fixture.status === "in_progress");
  if (live) return live.stage;

  const dated = fixtures
    .map((fixture) => ({
      fixture,
      startsAt: Date.parse(fixture.scheduledAt ?? ""),
    }))
    .filter(
      ({ fixture, startsAt }) =>
        fixture.status !== "cancelled" && Number.isFinite(startsAt),
    )
    .sort((a, b) => a.startsAt - b.startsAt);
  const upcoming = dated.find(
    ({ fixture, startsAt }) =>
      startsAt >= now && fixture.status === "scheduled" && !fixture.result,
  )?.fixture;
  const unscheduled = fixtures.find(
    (fixture) =>
      !fixture.scheduledAt && fixture.status === "scheduled" && !fixture.result,
  );
  return (upcoming ?? unscheduled ?? dated.at(-1)?.fixture)?.stage;
}

async function Issue271Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<{ status?: string }>;
}) {
  const { edition: slug } = await params;
  const { status } = await searchParams;
  const statusFilter =
    status === "recorded" || status === "unconfirmed" ? status : "all";
  const archive = await historicalPage(
    slug,
    "schedule",
    undefined,
    statusFilter,
  );
  if (archive) return archive;
  if (!(await getPublicEdition(slug))) notFound();
  const preview = eventPreview(slug);
  if (preview)
    return (
      <EventSchedule
        key={statusFilter}
        edition={slug}
        matches={preview.matches}
        timeZone="UTC+8"
        initialStatus={statusFilter}
        showMatchTools
      />
    );
  const [competition, tr, pools] = await Promise.all([
    publicCompetition(slug),
    getAppTranslations(),
    publicMappools(slug),
  ]);
  const stageArtwork = { group: [], knockout: [], exhibition: [] } as Record<
    "group" | "knockout" | "exhibition",
    string[]
  >;
  for (const pool of pools) {
    for (const { metadata } of pool.entries) {
      const cover = beatmapListCoverUrl(metadata.setId);
      if (cover) stageArtwork[pool.stage].push(cachedImageUrl(cover));
    }
  }
  for (const stage of Object.keys(
    stageArtwork,
  ) as (keyof typeof stageArtwork)[])
    stageArtwork[stage] = [...new Set(stageArtwork[stage])];
  const fixtures = competition?.fixtures ?? [];
  const references = publicMatchReferences(fixtures);
  const nextStart = nextFixtureStart(fixtures);
  const matches: EventMatch[] = fixtures.map((f) => {
    const scheduledAt =
      f.confirmed || f.stage === "knockout"
        ? (f.scheduledAt ?? undefined)
        : undefined;
    const bans = (f.result?.bans ?? [])
      .map((ban, index) => ({ ban, position: ban.order ?? index + 1 }))
      .sort((a, b) => a.position - b.position)
      .map(({ ban }) => ban);
    const bansForTeam = (teamId: string | undefined) =>
      bans
        .filter((ban) => ban.teamId === teamId)
        .map((ban) => ban.slot ?? `${ban.category} #${ban.beatmapId}`)
        .join(" · ") || undefined;
    const teamName = (id: string | undefined) =>
      [f.home.team, f.away.team].find((team) => team?.id === id)?.name;
    return {
      id: f.id,
      label: f.label,
      round:
        f.stage === "knockout"
          ? [
              f.roundName,
              playoffFormat(slug)?.games.find((game) => game.label === f.label)
                ?.round,
            ]
              .filter(Boolean)
              .join(" · ")
          : f.roundName,
      roundId: f.roundId,
      stage: f.stage,
      sides: [f.home, f.away],
      pool: f.pool?.name ?? "—",
      time: scheduledAt ? formatDate(scheduledAt, f.timeZone, tr.locale) : "—",
      scheduledAt,
      red: f.home.team?.name ?? f.home.label,
      blue: f.away.team?.name ?? f.away.label,
      score: f.result ? [f.result.homeWins, f.result.awayWins] : null,
      recorded: Boolean(f.result),
      winner: f.result?.winnerTeamId
        ? f.result.winnerTeamId === f.home.team?.id
          ? 0
          : f.result.winnerTeamId === f.away.team?.id
            ? 1
            : null
        : null,
      status: f.status,
      firstPick: teamName(f.result?.firstPickTeamId),
      firstBan: teamName(
        f.result?.firstBanTeamId ?? bans.find((ban) => ban.order === 1)?.teamId,
      ),
      redBan: bansForTeam(f.home.team?.id),
      blueBan: bansForTeam(f.away.team?.id),
      referee: f.referees?.join(" · ") || undefined,
      streamer: f.streamer,
      streamerUrl: f.streamerUrl,
      commentators: f.commentators?.join(" · ") || undefined,
      mp: f.result?.mpUrl ?? undefined,
      mpId: f.result?.mpId ?? undefined,
      vod: f.result?.vodUrl ?? undefined,
      sourceRed: f.home.sourceId ?? undefined,
      sourceBlue: f.away.sourceId ?? undefined,
      href: publicMatchHref(slug, references.referenceFor(f.id)),
    };
  });
  return (
    <>
      {nextStart !== null && <RefreshAt time={nextStart} />}
      <ScheduleLiveRefresh edition={slug} />
      <PlayoffStandings places={playoffStandings(slug, fixtures)} />
      <EventSchedule
        key={statusFilter}
        edition={slug}
        matches={matches}
        groups={competition?.groups}
        defaultPhase={openingStage(fixtures)}
        initialStatus={statusFilter}
        stageArtwork={stageArtwork}
        liveBracket
      />
    </>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
