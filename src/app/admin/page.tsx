import { Action, PageHeading } from "@/components/ui";
import { AdminOverviewTournaments } from "@/components/admin-overview-tournaments";
import { registrationStateLabel } from "@/i18n/registration-state";
import { getAppTranslations } from "@/i18n/server";
import { globalNavigation } from "@/lib/admin-navigation";
import { authorizedPage } from "@/lib/auth/page";
import { canRead, isDeveloper, staffAccess } from "@/lib/auth/staff";
import { requireStaff } from "@/lib/auth/staff-request";
import { remotePage } from "@/lib/remote-page";
import { listApplications, parseFilters } from "@/lib/staff-registration-reads";
import { compareTournamentSeasons } from "@/lib/tournament-order";
import { tournamentList } from "@/lib/tournament-reads";
import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "./admin-overview.module.css";

const SPOTLIGHT_LINK_PRIORITY = [
  "/matches",
  "/mappools",
  "/mappool-workbench",
  "/teams",
  "/awards",
  "/registrations",
  "/streaming",
  "/settings",
];

function spotlightShortcuts(
  slug: string,
  links: Awaited<ReturnType<typeof tournamentList>>["rows"][number]["links"],
) {
  const baseHref = `/admin/tournaments/${slug}`;
  const subLinks = links.filter((link) => link.href !== baseHref);
  const score = (href: string) => {
    const idx = SPOTLIGHT_LINK_PRIORITY.findIndex((suffix) =>
      href.endsWith(suffix),
    );
    return idx === -1 ? SPOTLIGHT_LINK_PRIORITY.length : idx;
  };
  return [...subLinks]
    .sort((a, b) => score(a.href) - score(b.href))
    .slice(0, 6);
}

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Administration overview") };
}

async function Issue271Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const actor = await requireStaff();
    const params = await searchParams;
    if (["q", "edition", "status", "page"].some((key) => key in params)) {
      const registrationParams = { ...params };
      for (const key of [
        "tournamentQuery",
        "tournamentStatus",
        "tournamentPage",
      ])
        delete registrationParams[key];
      const filters = parseFilters(registrationParams);
      redirect(
        `/admin/registrations?${new URLSearchParams({ q: filters.q, edition: filters.edition, status: filters.status, page: String(filters.page) })}`,
      );
    }
    const access = await staffAccess(actor);
    const isAdmin = access.some(
      (g) => g.role === "admin" || g.role === "developer",
    );
    const developerReadOnly = isDeveloper(access);
    const isGlobalAdmin = access.some(
      (g) => g.role === "admin" && !g.editionSlug,
    );
    const data = await tournamentList(actor);
    const pending = isAdmin
      ? await listApplications(actor, { status: "pending" })
      : null;
    const deferred = isAdmin
      ? await listApplications(actor, { status: "deferred" })
      : null;

    const sortedRows = [...data.rows].sort(compareTournamentSeasons);
    const ongoingRows = sortedRows.filter(
      (row) => row.status !== "completed" && row.published,
    );
    const draftRows = sortedRows.filter((row) => !row.published);
    const completedCount = sortedRows.filter(
      (row) => row.status === "completed" && row.published,
    ).length;

    const spotlight = ongoingRows[0] ?? draftRows[0] ?? null;
    const spotlightLinks = spotlight
      ? spotlightShortcuts(spotlight.slug, spotlight.links)
      : [];

    const globalQuickLinks = globalNavigation.filter(
      (link) =>
        link.href !== "/admin" &&
        (!link.capability ||
          (link.globalOnly
            ? canRead(access, link.capability)
            : access.some((grant) =>
                canRead(
                  [grant],
                  link.capability!,
                  grant.editionSlug ?? undefined,
                ),
              ))),
    );

    const reviewQueueTotal =
      pending && deferred ? pending.total + deferred.total : null;
    const roleSummaryLabel = developerReadOnly
      ? tr("Read-only Developer")
      : isGlobalAdmin
        ? tr("Global Admin")
        : isAdmin
          ? tr("Edition Admin")
          : tr("Tournament staff");
    const roleSummarySub = developerReadOnly
      ? tr("Saved-data read access only")
      : data.canCreate
        ? tr("Can create and manage editions")
        : tr("Scoped to assigned editions");

    return (
      <div className={styles.overviewStack}>
        <div className={styles.heroBar}>
          <div className={styles.heroHeading}>
            <PageHeading
              eyebrow={tr("OCLR OPERATIONS")}
              title={tr("Administration overview")}
            />
          </div>
          <div className={`actions ${styles.heroActions}`}>
            <Action href="/admin/tournaments">
              {isAdmin ? tr("Manage tournaments") : tr("Assigned tournaments")}
            </Action>
            {data.canCreate && (
              <Action href="/admin/tournaments/new" secondary>
                {tr("Create tournament")}
              </Action>
            )}
          </div>
        </div>

        {/* 1. Operations KPI Strip */}
        <section
          className={styles.kpiGrid}
          aria-label={tr("Operations summary")}
        >
          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>{tr("Authorized editions")}</span>
            <div className={styles.kpiValue}>{data.rows.length}</div>
            <span className={styles.kpiSub}>
              {tr("{ongoing} active · {draft} draft · {completed} completed", {
                ongoing: ongoingRows.length,
                draft: draftRows.length,
                completed: completedCount,
              })}
            </span>
          </div>

          <div
            className={styles.kpiCard}
            data-tone={ongoingRows.length > 0 ? "accent" : undefined}
          >
            <span className={styles.kpiLabel}>{tr("Ongoing editions")}</span>
            <div className={styles.kpiValue}>{ongoingRows.length}</div>
            <span className={styles.kpiSub}>
              {ongoingRows[0]
                ? ongoingRows[0].name
                : tr("No active published edition")}
            </span>
          </div>

          {reviewQueueTotal !== null && pending && deferred ? (
            <div
              className={styles.kpiCard}
              data-tone={reviewQueueTotal > 0 ? "attention" : "clear"}
            >
              <span className={styles.kpiLabel}>{tr("Review queue")}</span>
              <div className={styles.kpiValue}>{reviewQueueTotal}</div>
              <span className={styles.kpiSub}>
                {tr("{pending} pending · {deferred} deferred", {
                  pending: pending.total,
                  deferred: deferred.total,
                })}
              </span>
            </div>
          ) : (
            <div className={styles.kpiCard} data-tone="accent">
              <span className={styles.kpiLabel}>{tr("Quick workspaces")}</span>
              <div className={styles.kpiValue}>{spotlightLinks.length}</div>
              <span className={styles.kpiSub}>
                {spotlight
                  ? spotlight.name
                  : tr("Filtered by your edition roles")}
              </span>
            </div>
          )}

          <div className={styles.kpiCard}>
            <span className={styles.kpiLabel}>{tr("Access scope")}</span>
            <div className={`${styles.kpiValue} ${styles.kpiValueCompact}`}>
              {roleSummaryLabel}
            </div>
            <span className={styles.kpiSub}>{roleSummarySub}</span>
          </div>
        </section>

        {/* 2A. Side-by-Side Registration Review Queues */}
        {pending && deferred && (
          <div className={styles.queuesGrid}>
            <section
              className={`panel admin-task ${styles.queueCard}`}
              data-tone={pending.total > 0 ? "active" : "clear"}
            >
              <div className={styles.queueBody}>
                <div className={styles.queueTitleRow}>
                  <h2>{tr("Registration review")}</h2>
                  <span
                    className={styles.pill}
                    data-tone={pending.total > 0 ? "accent" : "muted"}
                  >
                    {pending.total}
                  </span>
                </div>
                <p className="muted small">
                  {tr(
                    "{count, plural, one {# pending application across your authorized editions.} other {# pending applications across your authorized editions.}}",
                    { count: pending.total },
                  )}
                </p>
              </div>
              <Link
                className={`button secondary ${styles.queueAction}`}
                href="/admin/registrations?status=pending"
              >
                {tr("Review applications")}
              </Link>
            </section>

            <section
              className={`panel admin-task ${styles.queueCard}`}
              data-tone={deferred.total > 0 ? "warning" : "clear"}
            >
              <div className={styles.queueBody}>
                <div className={styles.queueTitleRow}>
                  <h2>{tr("Deferred applications")}</h2>
                  <span
                    className={styles.pill}
                    data-tone={deferred.total > 0 ? "accent" : "muted"}
                  >
                    {deferred.total}
                  </span>
                </div>
                <p className="muted small">
                  {tr(
                    "{count, plural, one {# deferred application across your authorized editions.} other {# deferred applications across your authorized editions.}}",
                    { count: deferred.total },
                  )}
                </p>
              </div>
              <Link
                className={`button secondary ${styles.queueAction}`}
                href="/admin/registrations?status=deferred"
              >
                {tr("Review applications")}
              </Link>
            </section>
          </div>
        )}

        {/* 2B. Active Edition Command Spotlight */}
        {spotlight && (
          <section
            className={`panel ${styles.spotlightPanel}`}
            aria-labelledby="spotlight-edition-heading"
          >
            <div className={styles.spotlightTop}>
              <div className={styles.spotlightHeadingGroup}>
                <div className={styles.spotlightBadges}>
                  <span className={styles.pill} data-tone="accent">
                    {spotlight.published
                      ? tr("Current edition spotlight")
                      : tr("Draft edition spotlight")}
                  </span>
                  {spotlight.season && (
                    <span className={styles.pill}>
                      {tr("Season {value0}", { value0: spotlight.season })}
                    </span>
                  )}
                  <span className={styles.pill}>{tr(spotlight.status)}</span>
                  <span className={styles.pill} data-tone="muted">
                    {registrationStateLabel(spotlight.registrationState, tr)}
                  </span>
                </div>
                <h2
                  id="spotlight-edition-heading"
                  className={styles.spotlightTitle}
                >
                  {spotlight.name}
                </h2>
              </div>
              <Link
                className={`button ${styles.spotlightCta}`}
                href={`/admin/tournaments/${spotlight.slug}`}
              >
                {tr("Open dashboard")}
              </Link>
            </div>

            {spotlightLinks.length > 0 && (
              <div className={styles.shortcutsBlock}>
                <span className={styles.shortcutsLabel}>
                  {tr("Authorized workspace shortcuts")}
                </span>
                <div className={styles.shortcutsGrid}>
                  {spotlightLinks.map((link) => (
                    <Link
                      key={link.href}
                      className={styles.shortcutLink}
                      href={link.href}
                    >
                      <span>{tr(link.label)}</span>
                      <span className={styles.shortcutArrow} aria-hidden="true">
                        →
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {/* 2C. Global Operations Quick Strip */}
        {globalQuickLinks.length > 1 && (
          <section
            className={styles.globalStrip}
            aria-labelledby="global-tools-heading"
          >
            <h2 id="global-tools-heading" className={styles.globalStripTitle}>
              {tr("Global administration tools")}
            </h2>
            <div className={styles.globalLinks}>
              {globalQuickLinks.map((link) => (
                <Link
                  key={link.href}
                  className={styles.globalLink}
                  href={link.href}
                >
                  {tr(link.label)}
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* 3. Accessible Tournaments Directory */}
        <AdminOverviewTournaments
          rows={data.rows}
          params={params}
          isAdmin={isAdmin}
        />
      </div>
    );
  });
}

export default function Page(props: Parameters<typeof Issue271Page>[0]) {
  return remotePage(() => Issue271Page(props));
}
