import { PlayerContactSettings } from "@/components/player-contact-settings";
import { discordLinkReady, publicPlayerContacts } from "@/lib/player-contacts";
import { Avatar } from "@/components/avatar";
import { CountryFlag } from "@/components/country-flag";
import { OsuIcon } from "@/components/osu-icon";
import { PlayerIdBadge } from "@/components/player-id-badge";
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
import styles from "./dashboard.module.css";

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
    <div className={`container page player-workspace ${styles.dashboard}`}>
      <div className="workspace-main">
        <div className={`player-page-heading ${styles.header}`}>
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
          className={`panel ${styles.heroCard}`}
          id="identity"
          aria-label={tr("osu! identity")}
        >
          <div className={styles.heroIdentity}>
            <div className={styles.identityTop}>
              <div className={styles.avatarWrap}>
                <Avatar
                  osuId={user.osuId}
                  username={user.username}
                  avatarUrl={profile?.avatarUrl ?? undefined}
                />
              </div>
              <div className={styles.identityMeta}>
                <h2 className={styles.identityName}>
                  <a
                    href={`https://osu.ppy.sh/users/${user.osuId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <span>{user.username}</span>
                    <span
                      className={styles.externalMark}
                      aria-label={tr("opens osu! profile in a new tab")}
                    >
                      ↗
                    </span>
                  </a>
                </h2>
                {country && (
                  <p className={styles.countryPill}>
                    <CountryFlag code={country} size="small" decorative />
                    {profile?.countryName ?? country}
                  </p>
                )}
                <div className={styles.identitySubRow}>
                  <PlayerIdBadge
                    osuId={user.osuId}
                    palette={null}
                    icon={
                      <span className={styles.osuBadgeIcon} aria-hidden="true">
                        <OsuIcon />
                      </span>
                    }
                    className={styles.osuIdBadge}
                  />
                  <span className={styles.metaDot} aria-hidden="true" />
                  <Link
                    className={styles.profileLink}
                    href={`/players/${user.osuId}`}
                    prefetch={false}
                  >
                    {tr("OCLR profile")} →
                  </Link>
                </div>
              </div>
            </div>
            {!remoteMode() && (
              <div className={styles.contactsBar}>
                <p className={styles.contactsLabel}>
                  {tr("Public contact details")}
                </p>
                <PlayerContactSettings
                  contacts={contacts}
                  discordReady={discordLinkReady()}
                  discordStatus={params.discord}
                  variant="chips"
                />
              </div>
            )}
          </div>
          <div className={styles.heroStats}>
            <div className={styles.statsHead}>
              <p className={styles.statsTitle}>
                {snapshot?.stale
                  ? tr("osu! & tournament ratings (saved snapshot)")
                  : tr("osu! & tournament ratings")}
              </p>
              <p className={styles.statsUpdated}>
                {profile
                  ? tr("Updated {value0}{value1}", {
                      value0: tr(
                        formatDate(profile.fetchedAt, "UTC", tr.locale),
                      ),
                      value1: snapshot?.stale
                        ? " · Refresh temporarily unavailable"
                        : "",
                    })
                  : tr("osu! statistics are temporarily unavailable.")}
              </p>
            </div>
            <div className={styles.metricsGrid}>
              <dl className={styles.osuMetrics}>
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
            </div>
          </div>
        </section>

        <div className={styles.body}>
          <section className={styles.section} id="registrations">
            <div className={styles.sectionHead}>
              <div className={styles.sectionTitleWrap}>
                <h2>{tr("My registrations")}</h2>
                {applications.length > 0 && (
                  <span className={styles.countPill}>
                    {applications.length}
                  </span>
                )}
              </div>
            </div>
            {applications.length ? (
              <div className={styles.registrationStack}>
                {applications.map(
                  ({
                    registration: r,
                    lastOperation,
                    edition,
                    withdrawable,
                    reapplyAvailable,
                    captainAssigned,
                    acknowledgedConfiguration,
                  }) => {
                    const answers =
                      Object.keys(r.answers).length > 0
                        ? applicationAnswers(
                            r.answers,
                            acknowledgedConfiguration,
                          )
                        : [];
                    return (
                      <article
                        className={`panel registration-card ${styles.registrationCard}`}
                        data-status={r.status}
                        key={r.id}
                      >
                        <header className={styles.registrationTop}>
                          <div
                            className={styles.registrationCover}
                            aria-hidden="true"
                          >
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
                          <div className={styles.registrationMeta}>
                            <div className={styles.registrationTitleRow}>
                              <h3>
                                {edition?.name ??
                                  tr("Edition: {value0}", {
                                    value0: r.editionSlug,
                                  })}
                              </h3>
                              <span
                                className={`badge status-${r.status} ${styles.statusBadge}`}
                                data-status={r.status}
                              >
                                {tr(r.status)}
                              </span>
                            </div>
                            <p className={styles.registrationTime}>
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
                        </header>
                        <p className={styles.registrationCopy}>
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
                          <p className={styles.registrationCopy}>
                            {tr(
                              "Staff-assisted entry. No player answers or acknowledgments are recorded.",
                            )}
                          </p>
                        )}
                        {r.statusReason && r.status !== "withdrawn" && (
                          <div
                            className={styles.staffReasonBox}
                            data-tone={
                              r.status === "rejected" ? "danger" : undefined
                            }
                          >
                            <span className={styles.staffReasonLabel}>
                              {tr("Staff explanation: ")}
                            </span>
                            <p className={styles.staffReasonBody}>
                              {r.statusReason}
                            </p>
                          </div>
                        )}
                        {answers.length > 0 && (
                          <details
                            className={`registration-answers ${styles.registrationDetails}`}
                          >
                            <summary>
                              <span className={styles.summaryLeft}>
                                <span>{tr("My application")}</span>
                                <span className={styles.summaryCount}>
                                  {tr(
                                    "{count, plural, one {# answer} other {# answers}}",
                                    { count: answers.length },
                                  )}
                                </span>
                              </span>
                              <svg
                                className={styles.summaryChevron}
                                viewBox="0 0 16 16"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                aria-hidden="true"
                              >
                                <path d="m4 6 4 4 4-4" />
                              </svg>
                            </summary>
                            <dl className="detail-list">
                              {answers.map(({ id, label, value }) => (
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
                        <div className={`actions ${styles.registrationActions}`}>
                          {edition && reapplyAvailable && (
                            <Action
                              href={`/tournaments/${edition.slug}/register`}
                            >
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
                            <Action
                              href={`/tournaments/${edition.slug}`}
                              secondary
                            >
                              {tr("Edition details")}
                            </Action>
                          )}
                          {withdrawable && (
                            <span className={styles.withdrawSlot}>
                              <ConfirmMutation
                                loadingFeedback="button"
                                label={tr("Withdraw application")}
                                confirmLabel={tr("Withdraw application")}
                                title={tr("Withdraw your application?")}
                                description={tr(
                                  "This removes your application from consideration. You cannot resubmit automatically. Contact staff if you need help.",
                                )}
                                url={`/api/registrations/${r.id}/withdraw`}
                                payload={{ confirmed: true }}
                              />
                            </span>
                          )}
                        </div>
                      </article>
                    );
                  },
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

          <div className={styles.historySplit}>
            <PlayerHistory history={history} compact />
            <HistoricalStaffHistory history={staffHistory} personal compact />
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
