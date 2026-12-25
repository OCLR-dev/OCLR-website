import { PageHeading } from "@/components/ui";
import { AdminOverviewTournaments } from "@/components/admin-overview-tournaments";
import { registrationStateLabel } from "@/i18n/registration-state";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { staffAccess } from "@/lib/auth/staff";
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

    const spotlight = ongoingRows[0] ?? draftRows[0] ?? null;
    const spotlightLinks = spotlight
      ? spotlightShortcuts(spotlight.slug, spotlight.links)
      : [];

    return (
      <div className={styles.overviewStack}>
        <PageHeading
          eyebrow={tr("OCLR OPERATIONS")}
          title={tr("Administration overview")}
        />

        {/* 1. Registration Review Queues (Option A: Compact Clickable Rows) */}
        {pending && deferred && (
          <section
            className={styles.queueList}
            aria-label={tr("Registration review")}
          >
            <Link
              className={styles.queueRow}
              href="/admin/registrations?status=pending"
            >
              <div className={styles.queueRowMain}>
                <div className={styles.queueTitleRow}>
                  <h2>{tr("Review pending applications")}</h2>
                  <span
                    className={styles.pill}
                    data-tone={pending.total > 0 ? "warn" : "muted"}
                  >
                    {pending.total}
                  </span>
                </div>
              </div>
              <span className={styles.queueRowArrow} aria-hidden="true">
                →
              </span>
            </Link>

            <Link
              className={styles.queueRow}
              href="/admin/registrations?status=deferred"
            >
              <div className={styles.queueRowMain}>
                <div className={styles.queueTitleRow}>
                  <h2>{tr("Review deferred applications")}</h2>
                  <span
                    className={styles.pill}
                    data-tone={deferred.total > 0 ? "accent" : "muted"}
                  >
                    {deferred.total}
                  </span>
                </div>
              </div>
              <span className={styles.queueRowArrow} aria-hidden="true">
                →
              </span>
            </Link>
          </section>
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
