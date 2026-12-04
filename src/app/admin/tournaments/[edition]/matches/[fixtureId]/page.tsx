import { displayTimeZone } from "@/lib/edition-time";
import { competitionStageLabel } from "@/lib/competition-stage";
import Link from "next/link";
import { MatchReviewPanel } from "@/components/match-review";
import { MatchSourceCompletion } from "@/components/match-source-completion";
import { RefreshAt } from "@/components/refresh-at";
import { StreamingManager } from "@/components/streaming-manager";
import { PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { canRead, staffAccess } from "@/lib/auth/staff";
import { requireUser } from "@/lib/auth/user";
import { formatDate } from "@/lib/editions";
import { fixtureSlot } from "@/lib/fixture-views";
import { staffFixtures } from "@/lib/fixture-reads";
import { fixtureStatusAt, nextFixtureStart } from "@/lib/fixture-status";
import { HttpError } from "@/lib/http";
import { remotePage } from "@/lib/remote-page";
import { matchReview } from "@/lib/result-review";
import { canViewStreaming } from "@/lib/streaming-staff";
import { streamingWorkspace } from "@/lib/streaming-workspace";
import styles from "./fixture-overview.module.css";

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
      return (
        <>
          {nextStart !== null && <RefreshAt time={nextStart} />}
          <PageHeading eyebrow={tr("PLANNED MATCH")} title={fixture.label}>
            {fixtureSlot(workspace, fixture, "home").label} {tr(" vs")}{" "}
            {fixtureSlot(workspace, fixture, "away").label}
          </PageHeading>
          <div className="actions">
            <Link
              className="button"
              href={`/admin/tournaments/${edition}/matches/${fixtureId}/referee`}
            >
              {tr("Referee panel")}
            </Link>
          </div>
          {streamingPanel}
          <div className="panel form-stack planned-match-panel">
            <p>
              {fixture.scheduledAt
                ? tr(
                    formatDate(
                      fixture.scheduledAt,
                      fixture.timeZone,
                      tr.locale,
                    ),
                  )
                : tr("Match time TBA")}
            </p>
            <p>
              {tr("Assigned referees:")}{" "}
              {fixture.referees.map((r) => r.username).join(", ") || tr("None")}
            </p>
            <MatchSourceCompletion
              slug={edition}
              fixtureId={fixture.id}
              canManage={workspace.canManage}
            />
          </div>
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
    return (
      <>
        {nextStart !== null && <RefreshAt time={nextStart} />}
        <PageHeading
          eyebrow={tr("{value0} STAGE / {value1}", {
            value0: tr(competitionStageLabel(data.round.stage)),
            value1: data.round.name,
          })}
          title={data.fixture.label}
        >
          {data.teams.map((t) => t.name).join(" vs ")} ·{" "}
          {status === "in_progress"
            ? tr("In progress")
            : status === "ended"
              ? tr("Ended")
              : tr(status)}
        </PageHeading>
        <div className={`panel ${styles.overview}`}>
          <div className={styles.layout}>
            <dl className={styles.details}>
              <div>
                <dt>{tr("Match time")}</dt>
                <dd>
                  {data.fixture.scheduledAt ? (
                    <time
                      dateTime={new Date(
                        data.fixture.scheduledAt,
                      ).toISOString()}
                    >
                      {formatDate(
                        data.fixture.scheduledAt,
                        data.fixture.timeZone,
                        tr.locale,
                      )}
                    </time>
                  ) : (
                    <>
                      {tr("TBA")} · {displayTimeZone(data.fixture.timeZone)}
                    </>
                  )}
                </dd>
              </div>
              <div>
                <dt>{tr("Mappool")}</dt>
                <dd>{data.pool?.name ?? tr("No mappool associated")}</dd>
              </div>
            </dl>
            <div className={styles.action}>
              <Link
                className="button"
                href={`/admin/tournaments/${edition}/matches/${fixtureId}/referee`}
              >
                {tr("Referee panel")}
              </Link>
            </div>
          </div>
        </div>
        {streamingPanel}
        <MatchReviewPanel data={review} slug={edition} />
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
