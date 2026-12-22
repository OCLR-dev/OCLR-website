import { editionBrand } from "@/lib/edition-brand";
import { displayTimeZone, formatTimeZoneLabel } from "@/lib/edition-time";
import { getAppTranslations } from "@/i18n/server";
import { registrationStateLabel } from "@/i18n/registration-state";
import { authorizedPage } from "@/lib/auth/page";
import { canRead, permits, staffAccess } from "@/lib/auth/staff";
import { requireStaff } from "@/lib/auth/staff-request";
import { formatDate } from "@/lib/editions";
import { HttpError } from "@/lib/http";
import { remotePage } from "@/lib/remote-page";
import { tournamentForAdmin, tournamentList } from "@/lib/tournament-reads";
import Link from "next/link";
import { TournamentDashboardSummary } from "@/components/tournament-dashboard-summary";
import { RefreshAt } from "@/components/refresh-at";
import { staffTeams } from "@/lib/team-reads";
import styles from "@/components/tournament-dashboard-summary.module.css";
import { staffFixtures } from "@/lib/fixture-reads";
import { nextFixtureStart } from "@/lib/fixture-status";
import { mappoolWorkspace } from "@/lib/mappool-reads";
import { streamingWorkspace } from "@/lib/streaming-workspace";
export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Tournament dashboard") };
}

async function Issue271Page({
  params,
}: {
  params: Promise<{ edition: string }>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireStaff();
    const { edition: slug } = await params;
    const grants = await staffAccess(actor);
    const row = (await tournamentList(actor)).rows.find((r) => r.slug === slug);
    if (!row) throw new HttpError(404, "Tournament not found.");
    const hasFixtures =
      canRead(grants, "manage_fixtures", slug) ||
      canRead(grants, "record_results", slug);
    const hasTeams = canRead(grants, "manage_teams", slug);
    const [data, teams, pools, fixtures, streams] = await Promise.all([
      canRead(grants, "configure_tournament", slug)
        ? tournamentForAdmin(actor, slug)
        : null,
      hasTeams ? staffTeams(actor, slug) : null,
      canRead(grants, "view_replays", slug)
        ? mappoolWorkspace(actor, slug)
        : null,
      hasFixtures ? staffFixtures(actor, slug) : null,
      canRead(grants, "view_streaming", slug)
        ? streamingWorkspace(actor, slug)
        : null,
    ]);
    const now = new Date();
    const nextStart = nextFixtureStart(fixtures?.fixtures ?? []);
    const primary = data
      ? row.links.find((link) => link.label === "Settings")
      : (row.links.find((link) => link.label === "Mappools") ??
        row.links.find((link) => link.label === "Fixtures & results") ??
        row.links.find((link) => link.group === "Competition"));
    return (
      <>
        {nextStart !== null && <RefreshAt time={nextStart} />}
        <header
          className={styles.hero}
          data-season-art={
            editionBrand(
              data?.edition ?? {
                slug,
                seasonSettings: { branding: row.brandPreset },
              },
              "dashboard",
            ).dashboard
              ? "nebula"
              : undefined
          }
        >
          <div>
            <p className={styles.heroEyebrow}>
              <span>{row.name}</span>
              <span className={styles.heroPill}>
                {registrationStateLabel(row.registrationState, tr)}
              </span>
            </p>
            <h1>{tr("Tournament dashboard")}</h1>
            <p className={styles.heroSub}>
              {tr("Time zone: ")}
              {formatTimeZoneLabel(row.timeZone, now.toISOString())}
            </p>
          </div>
          <div className={styles.heroActions}>
            {primary && (
              <Link
                className={
                  data
                    ? `button secondary ${styles.heroBtn}`
                    : `button ${styles.heroBtn} ${styles.heroBtnPrimary}`
                }
                href={primary.href}
              >
                {data
                  ? tr("Configure tournament")
                  : tr("Open {value0}", {
                      value0: tr(primary.label),
                    })}
              </Link>
            )}
            {row.published && (
              <Link
                className={`button secondary ${styles.heroBtn} ${styles.heroBtnPrimary}`}
                href={`/tournaments/${slug}`}
              >
                {tr("View public tournament")} ↗
              </Link>
            )}
          </div>
        </header>
        <TournamentDashboardSummary
          base={`/admin/tournaments/${slug}`}
          teams={teams?.teams ?? null}
          applications={data?.applications}
          registrationStateLabel={
            data ? registrationStateLabel(row.registrationState, tr) : undefined
          }
          timeZone={row.timeZone}
          canReviewResults={permits(grants, "approve_results", slug)}
          pools={pools}
          fixtures={fixtures}
          streams={streams}
          tr={tr}
          now={now.getTime()}
        />
        <section aria-labelledby="registration-heading">
          <details
            className={styles.registration}
            open={row.registrationState !== "closed"}
          >
            <summary>
              <h2 id="registration-heading">{tr("Registration")}</h2>
              <span
                className={`badge registration-state state-${row.registrationState}`}
              >
                {registrationStateLabel(row.registrationState, tr)}
              </span>
            </summary>
            <div
              className={styles.registrationBody}
              data-readiness={Boolean(data)}
            >
              <div>
                <div className={styles.registrationWindowHeading}>
                  <h3>{tr("Registration window")}</h3>
                  <span
                    className={styles.caption}
                    title={tr("Time zone: ") + displayTimeZone(row.timeZone)}
                  >
                    {displayTimeZone(row.timeZone)}
                  </span>
                </div>
                {row.registration ? (
                  <dl className={styles.registrationDates}>
                    <div>
                      <dt>{tr("Opens")}</dt>
                      <dd>
                        <time
                          dateTime={new Date(
                            row.registration.opensAt,
                          ).toISOString()}
                        >
                          {formatDate(
                            row.registration.opensAt,
                            row.timeZone,
                            tr.locale,
                          )}
                        </time>
                      </dd>
                    </div>
                    <div>
                      <dt>{tr("Closes")}</dt>
                      <dd>
                        <time
                          dateTime={new Date(
                            row.registration.closesAt,
                          ).toISOString()}
                        >
                          {formatDate(
                            row.registration.closesAt,
                            row.timeZone,
                            tr.locale,
                          )}
                        </time>
                      </dd>
                    </div>
                  </dl>
                ) : (
                  <p className="muted small">
                    {tr("Registration dates have not been configured.")}
                  </p>
                )}
                {data && (
                  <Link
                    className={`button secondary ${styles.applicationsLink}`}
                    href={`/admin/tournaments/${slug}/registrations`}
                  >
                    {tr("View applications ({count})", {
                      count: data.applications,
                    })}
                  </Link>
                )}
              </div>
              {data && (
                <div className={styles.registrationChecks}>
                  <h3>{tr("Registration checks")}</h3>
                  <ul>
                    {data.readiness.map((item) => (
                      <li key={item.label}>
                        <span>{tr(item.label)}</span>
                        <span className={styles.readinessOutcome}>
                          {!item.ready &&
                            item.label === "Registration dates" && (
                              <Link
                                className="text-link"
                                href={`/admin/tournaments/${slug}/settings?section=registration`}
                              >
                                {tr("Configure")}
                                <span className="sr-only">
                                  {" "}
                                  {tr(" registration dates")}
                                </span>
                              </Link>
                            )}
                          <span
                            className={styles.readinessStatus}
                            data-ready={item.ready}
                          >
                            {item.ready ? tr("Ready") : tr("Pending")}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
        </section>
      </>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
