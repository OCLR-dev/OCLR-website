import { PlayerContactSettings } from "@/components/player-contact-settings";
import { discordLinkReady, publicPlayerContacts } from "@/lib/player-contacts";
import { Avatar } from "@/components/avatar";
import { CountryFlag } from "@/components/country-flag";
import { ConfirmMutation } from "@/components/confirm-mutation";
import { PlayerHistory } from "@/components/player-history";
import { CompactPlayerRatings } from "@/components/player-profile-ratings";
import { frontendDashboardRatings } from "@/lib/frontend-data";
import { HistoricalStaffHistory } from "@/components/historical-staff-history";
import { historicalStaffHistory } from "@/lib/archive-staff-history";
import { getPublicEditions } from "@/lib/content";
import { Action, EmptyState, PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { applicationAnswers } from "@/lib/application-answers";
import { currentUser } from "@/lib/auth/user";
import { playerApplications, statusCopy } from "@/lib/dashboard";
import { remoteMode } from "@/lib/data-source";
import { formatDate } from "@/lib/editions";
import { getOsuUserProfile } from "@/lib/osu-profiles";
import { remotePage } from "@/lib/remote-page";
import { playerParticipationHistory } from "@/lib/player-history";
import { RemoteDataError } from "@/lib/remote-errors";
import Image from "next/image";
import Link from "next/link";
import { redirect, unstable_rethrow } from "next/navigation";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Player dashboard"),
    robots: { index: false, follow: false },
  };
}

async function Issue271Page({
  searchParams,
}: {
  searchParams: Promise<{ submitted?: string; discord?: string }>;
}) {
  const tr = await getAppTranslations();

  const user = await currentUser();
  if (!user) redirect("/login");
  const unavailableHistory = (error: unknown) => {
    unstable_rethrow(error);
    if (
      error instanceof RemoteDataError &&
      !["REMOTE_UNAVAILABLE", "REMOTE_TIMEOUT"].includes(error.code)
    )
      throw error;
    return null;
  };
  const [applications, snapshot, history, staffHistory, ratings, contacts] =
    await Promise.all([
      playerApplications(user.osuId),
      getOsuUserProfile(user.osuId, "osu").catch(() => null),
      playerParticipationHistory(user.osuId).catch(unavailableHistory),
      getPublicEditions()
        .then((editions) => historicalStaffHistory(user.osuId, editions))
        .catch(unavailableHistory),
      frontendDashboardRatings(user.osuId).catch(unavailableHistory),
      remoteMode() ? null : publicPlayerContacts(user.osuId),
    ]);
  const profile = snapshot?.profile;
  const country = profile?.countryCode;
  const stats = profile?.statistics;
  const number = new Intl.NumberFormat(tr.locale, { maximumFractionDigits: 2 });
  const params = await searchParams;
  return (
    <div className="container page player-workspace">
      <div className="workspace-main">
        <div className="player-page-heading">
          <PageHeading title={tr("Player dashboard")} />
          {remoteMode() ? (
            <Action href="/remote">{tr("Manage remote connection")}</Action>
          ) : (
            <form action="/auth/logout" method="post">
              <button className="secondary">{tr("Sign out")}</button>
            </form>
          )}
        </div>
        {params.submitted && (
          <p className="notice" role="status">
            {tr("Application submitted. Your saved status appears below.")}
          </p>
        )}
        <section
          className="panel identity-panel"
          id="identity"
          aria-label={tr("osu! identity")}
        >
          <Avatar
            osuId={user.osuId}
            username={user.username}
            avatarUrl={profile?.avatarUrl ?? undefined}
          />
          <div className="player-identity">
            <p className="eyebrow">{tr("OSU! IDENTITY")}</p>
            <h2>
              <a
                href={`https://osu.ppy.sh/users/${user.osuId}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {user.username}{" "}
                <span
                  className="muted"
                  aria-label={tr("opens osu! profile in a new tab")}
                >
                  ↗
                </span>
              </a>
            </h2>
            <p className="muted small">
              {tr("osu! ID: ")}
              {user.osuId}
            </p>
            <p className="small">
              <Link
                className="text-link"
                href={`/players/${user.osuId}`}
                prefetch={false}
              >
                {tr("OCLR profile")} →
              </Link>
            </p>
            <div className="identity-contact-row">
              {country && (
                <span className="small">
                  <CountryFlag code={country} decorative />{" "}
                  {profile?.countryName ?? country}
                </span>
              )}
              {!remoteMode() && (
                <PlayerContactSettings
                  contacts={contacts}
                  discordReady={discordLinkReady()}
                  discordStatus={params.discord}
                />
              )}
            </div>
          </div>
          <div className="player-statistics">
            <p className="eyebrow">
              {tr("OSU! · ")}
              {snapshot?.stale ? tr("SAVED SNAPSHOT") : tr("PROFILE")}
            </p>
            <dl>
              <div>
                <dt>{tr("Global rank")}</dt>
                <dd>
                  {stats?.globalRank != null
                    ? `#${number.format(stats.globalRank)}`
                    : tr("Unavailable")}
                </dd>
              </div>
              <div>
                <dt>PP</dt>
                <dd>
                  {stats?.pp != null
                    ? number.format(stats.pp)
                    : tr("Unavailable")}
                </dd>
              </div>
              <div>
                <dt>{tr("Accuracy")}</dt>
                <dd>
                  {stats?.accuracy != null
                    ? `${number.format(stats.accuracy)}%`
                    : tr("Unavailable")}
                </dd>
              </div>
            </dl>
            <CompactPlayerRatings ratings={ratings} etxFractionDigits={2} />
            <p className="muted small">
              {profile
                ? tr("Updated {value0}{value1}", {
                    value0: tr(formatDate(profile.fetchedAt, "UTC", tr.locale)),
                    value1: snapshot?.stale
                      ? " · Refresh temporarily unavailable"
                      : "",
                  })
                : tr("osu! statistics are temporarily unavailable.")}
            </p>
          </div>
        </section>
        <PlayerHistory history={history} />
        <HistoricalStaffHistory history={staffHistory} personal />
        <section className="section-space" id="registrations">
          <div className="section-title">
            <h2>{tr("My registrations")}</h2>
          </div>
          {applications.length ? (
            <div className="stack">
              {applications.map(
                ({
                  registration: r,
                  lastOperation,
                  edition,
                  withdrawable,
                  reapplyAvailable,
                  captainAssigned,
                  acknowledgedConfiguration,
                }) => (
                  <article className="panel registration-card" key={r.id}>
                    <header className="registration-heading">
                      <div className="registration-cover" aria-hidden="true">
                        {edition?.branding?.logo ? (
                          <Image
                            src={edition.branding.logo}
                            alt=""
                            width={120}
                            height={120}
                            unoptimized
                          />
                        ) : (
                          <span>OCLR</span>
                        )}
                      </div>
                      <div className="registration-details">
                        <h3>
                          {edition?.name ??
                            tr("Edition: {value0}", { value0: r.editionSlug })}
                        </h3>
                        <p className="small muted">
                          {tr("Submitted")}{" "}
                          {tr(
                            formatDate(
                              r.createdAt,
                              edition?.timeZone ?? "UTC",
                              tr.locale,
                            ),
                          )}
                        </p>
                      </div>
                      <span className={`badge status-${r.status}`}>
                        {tr(r.status)}
                      </span>
                    </header>
                    <p className="muted small">
                      {r.status === "withdrawn" &&
                      lastOperation === "staff_remove"
                        ? tr(
                            "Staff withdrew this registration. Your application history is retained.",
                          )
                        : r.status === "deferred"
                          ? tr(
                              "Your rank eligibility is awaiting further review. You have not been accepted or rejected.",
                            )
                          : tr(statusCopy[r.status])}
                    </p>
                    {r.source === "staff" && (
                      <p className="small muted">
                        {tr(
                          "Staff-assisted entry. No player answers or acknowledgments are recorded.",
                        )}
                      </p>
                    )}
                    {r.statusReason && r.status !== "withdrawn" && (
                      <p className="notice small">
                        {tr("Staff explanation: ")}
                        {r.statusReason}
                      </p>
                    )}
                    {Object.keys(r.answers).length > 0 && (
                      <details className="registration-answers">
                        <summary>{tr("My application")}</summary>
                        <dl className="detail-list">
                          {applicationAnswers(
                            r.answers,
                            acknowledgedConfiguration,
                          ).map(({ id, label, value }) => (
                            <div key={id}>
                              <dt>{label}</dt>
                              <dd className="preserve-lines">
                                {value || tr("No answer")}
                              </dd>
                            </div>
                          ))}
                        </dl>
                      </details>
                    )}
                    <div className="actions">
                      {edition && reapplyAvailable && (
                        <Action href={`/tournaments/${edition.slug}/register`}>
                          {tr("Apply again")}
                        </Action>
                      )}
                      {edition?.published &&
                        !edition.archive &&
                        !remoteMode() &&
                        (r.status === "accepted" || captainAssigned) && (
                          <Action
                            href={`/tournaments/${edition.slug}/player/practice`}
                            secondary={captainAssigned}
                          >
                            {tr("PLAYER WORKSPACE")}
                          </Action>
                        )}
                      {edition && captainAssigned && (
                        <>
                          <Action
                            href={`/tournaments/${edition.slug}/team`}
                            secondary
                          >
                            {tr("My captain team")}
                          </Action>
                          <Action
                            href={`/tournaments/${edition.slug}/draft/captain`}
                          >
                            {tr("Captain draft room")}
                          </Action>
                        </>
                      )}
                      {edition && (
                        <Action href={`/tournaments/${edition.slug}`} secondary>
                          {tr("Edition details")}
                        </Action>
                      )}
                      {withdrawable && (
                        <ConfirmMutation
                          loadingFeedback="button"
                          label={tr("Withdraw application")}
                          title={tr("Withdraw your application?")}
                          description={tr(
                            "This removes your application from consideration. You cannot resubmit automatically. Contact staff if you need help.",
                          )}
                          url={`/api/registrations/${r.id}/withdraw`}
                          payload={{ confirmed: true }}
                        />
                      )}
                    </div>
                  </article>
                ),
              )}
            </div>
          ) : (
            <EmptyState title={tr("Your stage starts here.")}>
              {tr(
                "You have no applications yet. Browse the tournaments and apply individually when registration is open.",
              )}
            </EmptyState>
          )}
        </section>
      </div>
    </div>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
