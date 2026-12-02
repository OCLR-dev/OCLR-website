import { currentUser } from "@/lib/auth/user";
import { frontendPlayers, frontendTournament } from "@/lib/frontend-data";
import { remoteMode } from "@/lib/data-source";
import { remotePage } from "@/lib/remote-page";

import { EventPlayers } from "@/components/event-players";
import { eventPreview } from "@/lib/event-preview";
import {
  HistoricalArchiveView,
  historicalPage,
} from "@/components/historical-archive";
import { getAppTranslations } from "@/i18n/server";
import { publicPlayers, publicPlayerFilters } from "@/lib/players";
import {
  directoryKeys,
  publicDirectoryEtx,
  publicDirectoryPlayer,
} from "@/lib/player-directory";
import { HttpError } from "@/lib/http";
import { databasePublishedTeamOrder } from "@/lib/team-reads";
import { getPublicEdition } from "@/lib/content";
import { notFound } from "next/navigation";
import { Action, PageHeading } from "@/components/ui";
import { after } from "next/server";
import { refreshDirectoryStatistics } from "@/lib/osu-profiles";
import { getDirectoryOtrRatings } from "@/lib/otr-rating";
import { readDirectoryEtxRatings } from "@/lib/etx-rating";
import { importedRatingsEdition } from "@/lib/player-rating-import-contract";
import { playerReactionDirectory } from "@/lib/tournament-player-reactions";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Players"),
    description: tr(
      "Accepted players and announced teams for this OCLR tournament.",
    ),
  };
}

async function PlayersContent({
  searchParams,
  params,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tr = await getAppTranslations();

  const { edition } = await params;
  const remote = remoteMode();
  let teamOrder: string[] = [];
  if (remote) {
    const archivePage = await historicalPage(edition, "players");
    if (archivePage) return archivePage;
    const tournament = await frontendTournament(edition);
    if (!tournament) notFound();
    const { overview } = tournament;
    if (overview.kind === "database")
      teamOrder = overview.teams.map((team) => team.id);
    else if (overview.kind === "preview")
      teamOrder = overview.document.teams.map((team) => team.name);
  } else {
    // The edition layout already uses this request-scoped read.
    const currentEdition = await getPublicEdition(edition);
    if (!currentEdition) notFound();
    if (currentEdition.archive)
      return (
        <HistoricalArchiveView
          edition={currentEdition}
          archive={currentEdition.archive}
          section="players"
        />
      );
  }
  const preview = remote ? null : eventPreview(edition);
  if (preview)
    return (
      <>
        <PageHeading title={tr("Players")} />
        <EventPlayers
          edition={edition}
          players={preview.players}
          teamOrder={preview.teams}
          preview
        />
      </>
    );
  const base = `/tournaments/${edition}/players`;
  try {
    const query = await searchParams;
    publicPlayerFilters({ edition, page: query.page });
    if (
      Object.keys(query).some(
        (key) => ![...directoryKeys, "page", "view"].includes(key),
      ) ||
      (query.view !== undefined &&
        !["cards", "list"].includes(String(query.view)))
    )
      throw new HttpError(400, "Choose valid player filters and sorting.");
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 400) throw error;
    return (
      <div className="directory-page edition-players">
        <PageHeading title={tr("Players")}>{tr(error.message)}</PageHeading>
        <Action href={base}>{tr("Clear filters")}</Action>
      </div>
    );
  }
  // Filtering runs over the complete public collection, including remote pages.
  const { rows, refreshIds } = await frontendPlayers(edition);
  if (
    !remote &&
    rows.some((player) => player.team || player.coachedTeams.length)
  )
    teamOrder = await databasePublishedTeamOrder(edition);
  const showRatings = edition === importedRatingsEdition;
  const osuIds = rows.map((player) => player.osuId);
  const otrRatings =
    showRatings && !remote ? getDirectoryOtrRatings(osuIds) : undefined;
  const etxRatings =
    showRatings && !remote ? await readDirectoryEtxRatings(osuIds) : undefined;
  if (refreshIds.length)
    after(async () => {
      try {
        await refreshDirectoryStatistics(refreshIds, async () => {
          // A publication or registration decision may change after rendering.
          const current = await publicPlayers({ edition });
          return new Set(current.rows.map((p) => p.osuId));
        });
      } catch {
        // Stats refresh must never prevent an otherwise usable public directory.
      }
    });
  const viewer = await currentUser();
  const reactionDirectory = remote
    ? undefined
    : await playerReactionDirectory(edition, viewer?.osuId);
  return (
    <div className="directory-page edition-players">
      <PageHeading title={tr("Players")} />
      <EventPlayers
        edition={edition}
        remote={remote}
        teamOrder={teamOrder}
        signedIn={Boolean(viewer)}
        viewerId={viewer?.osuId}
        reactionDirectory={reactionDirectory}
        grouped={rows.some((p) => p.participation === "finalized_roster")}
        otrRatings={otrRatings}
        showImportedRatings={showRatings}
        players={rows.map((p) => {
          const etx = publicDirectoryEtx(p, etxRatings?.get(p.osuId));
          return {
            ...publicDirectoryPlayer(p),
            etx: etx?.value,
            etxProvisional: etx?.provisional,
            etxOutdated: etx?.outdated,
            team: p.team?.name ?? null,
            captain: p.captain,
            bio: p.bio ?? undefined,
            href: `/players/${p.osuId}?edition=${edition}`,
            fetchedAt: p.statistics.fetchedAt ?? undefined,
          };
        })}
      />
    </div>
  );
}

export default function Players(props: Parameters<typeof PlayersContent>[0]) {
  return remotePage(() => PlayersContent(props));
}
