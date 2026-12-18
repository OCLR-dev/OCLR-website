import Link from "next/link";
import { MatchReviewHeading } from "@/components/match-review-heading";
import { MatchReviewPanel } from "@/components/match-review";
import { MatchSourceCompletion } from "@/components/match-source-completion";
import completionStyles from "@/components/match-source-completion.module.css";
import { RefreshAt } from "@/components/refresh-at";
import { StreamingManager } from "@/components/streaming-manager";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { canRead, staffAccess } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/user";
import { fixtureSlot } from "@/lib/fixture-views";
import { staffFixtures } from "@/lib/fixture-reads";
import { fixtureStatusAt, nextFixtureStart } from "@/lib/fixture-status";
import { HttpError } from "@/lib/http";
import { remotePage } from "@/lib/remote-page";
import { matchReview } from "@/lib/result-review";
import { canViewStreaming } from "@/lib/streaming-staff";
import { streamingWorkspace } from "@/lib/streaming-workspace";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Fixture review") };
}

async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string; fixtureId: string }>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireUser();
    const { edition, fixtureId } = await params;
    const access = await staffAccess(actor);
    const streaming = canViewStreaming(access, edition)
      ? await streamingWorkspace(actor, edition, {}, fixtureId)
      : null;
    const streamingPanel = streaming ? (
      <StreamingManager slug={edition} data={streaming} detail />
    ) : null;
    if (
      streaming &&
      !canRead(access, "manage_fixtures", edition) &&
      !canRead(access, "record_results", edition)
    ) {
      return (
        <>
          <PageHeading
            eyebrow={tr("COMPETITION")}
            title={streaming.fixtures[0].label}
          />
          {streamingPanel}
        </>
      );
    }
    const review = await matchReview(actor, edition, fixtureId).catch(
      async (error: unknown) => {
        if (!(error instanceof HttpError) || error.status !== 409) throw error;
        const workspace = await staffFixtures(actor, edition);
        const fixture = workspace.fixtures.find((f) => f.id === fixtureId);
        if (
          !fixture ||
          fixture.exhibitionSides ||
          (workspace.teams.some((t) => t.id === fixture.homeTeamId) &&
            workspace.teams.some((t) => t.id === fixture.awayTeamId))
        )
          throw error;
        return { planned: { fixture, workspace } };
      },
    );
    if ("planned" in review) {
      const { fixture, workspace } = review.planned;
      const nextStart = nextFixtureStart([fixture]);
      const homeTeam = workspace.teams.find((t) => t.id === fixture.homeTeamId);
      const awayTeam = workspace.teams.find((t) => t.id === fixture.awayTeamId);
      return (
        <>
          {nextStart !== null && <RefreshAt time={nextStart} />}
          <MatchReviewHeading
            fixture={fixture}
            stage={tr("PLANNED MATCH")}
            teams={[
              {
                id: homeTeam?.id ?? "home",
                name: fixtureSlot(workspace, fixture, "home").label,
                avatarKey: homeTeam?.avatarKey ?? null,
                captainId: homeTeam?.captainId ?? null,
              },
              {
                id: awayTeam?.id ?? "away",
                name: fixtureSlot(workspace, fixture, "away").label,
                avatarKey: awayTeam?.avatarKey ?? null,
                captainId: awayTeam?.captainId ?? null,
              },
            ]}
          />
          <div className={`planned-match-panel ${completionStyles.plannedPanel}`}>
            <div className={completionStyles.plannedBar}>
              <div className={completionStyles.plannedMeta}>
                <span className={completionStyles.plannedBadge}>
                  {tr("PLANNED MATCH")}
                </span>
                <span className={completionStyles.refChip}>
                  <span>{tr("Assigned referees:")}</span>
                  <strong>
                    {fixture.referees.map((r) => r.username).join(", ") ||
                      tr("None")}
                  </strong>
                </span>
              </div>
              <Link
                className={`button secondary ${completionStyles.refereeBtn}`}
                href={`/admin/tournaments/${edition}/matches/${fixtureId}/referee`}
              >
                {tr("Referee panel")} {"↗"}
              </Link>
            </div>
            <MatchSourceCompletion
              slug={edition}
              fixtureId={fixture.id}
              canManage={workspace.canManage}
            />
          </div>
          {streamingPanel}
        </>
      );
    }
    const data = review.context;
    const status = fixtureStatusAt(
      data.fixture,
      Date.now(),
      data.result?.state === "approved" ||
        data.result?.publishedRevision != null,
    );
    const nextStart = nextFixtureStart([{ ...data.fixture, status }]);
    const streamingFixture = streaming?.fixtures[0];
    const streamingSummary = streamingFixture
      ? {
          streamerName: streamingFixture.assignment?.username ?? null,
          commentatorCount: streamingFixture.commentators.length,
          hasVod: Boolean(streamingFixture.vodUrl),
        }
      : undefined;
    return (
      <>
        {nextStart !== null && <RefreshAt time={nextStart} />}
        <MatchReviewPanel
          data={review}
          slug={edition}
          matchStatus={status}
          streamingPanel={streamingPanel}
          streamingSummary={streamingSummary}
        />
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
