import { getAppTranslations } from "@/i18n/server";
import Link from "next/link";
import { Avatar } from "@/components/avatar";
import { authorizedPage } from "@/lib/auth/page";
import type { User } from "@/lib/auth/sessions";
import { canRead, permits, staffAccess } from "@/lib/auth/staff";
import { listApplications } from "@/lib/staff-registration-reads";
import { getEditionChoices } from "@/lib/content";
import { formatDate } from "@/lib/editions";
import { BulkManualRegistration } from "./bulk-manual-registration";
import { ManualRegistration } from "./manual-registration";
import { RegistrationExport } from "./registration-export";
import { PlayerRatingImport } from "./player-rating-import";
import { seasonSettings } from "@/lib/season-settings";
import { getEdition } from "@/lib/content";
import { PageHeading } from "@/components/ui";
import styles from "./registration-list.module.css";

const PAGE_SIZE = 25;

const statusTabs = [
  { value: "active", label: "Active registrations", dot: null },
  { value: "pending", label: "pending", dot: "pending" },
  { value: "deferred", label: "deferred", dot: "deferred" },
  { value: "accepted", label: "accepted", dot: "accepted" },
  { value: "rejected", label: "rejected", dot: "rejected" },
  { value: "withdrawn", label: "withdrawn", dot: "withdrawn" },
  { value: "", label: "All statuses", dot: null },
] as const;

export async function RegistrationList({
  actor,
  editionSlug,
  filtersInput,
}: {
  actor: User;
  editionSlug?: string;
  filtersInput: Record<string, string | string[] | undefined>;
}) {
  const tr = await getAppTranslations();

  return authorizedPage(async () => {
    const access = await staffAccess(actor);
    const result = await listApplications(
      actor,
      editionSlug ? { ...filtersInput, edition: editionSlug } : filtersInput,
    );
    const { rows, total, filters } = result;
    const basePath = editionSlug
      ? `/admin/tournaments/${editionSlug}/registrations`
      : "/admin/registrations";
    const query = new URLSearchParams({
      q: filters.q,
      edition: filters.edition,
      status: filters.status,
    });
    const editions = (await getEditionChoices()).filter((e) =>
      canRead(access, "manage_registrations", e.slug),
    );
    const currentEdition = editionSlug
      ? editions.find((e) => e.slug === editionSlug)
      : undefined;
    const canManualAdd = Boolean(
      editionSlug &&
      permits(access, "manage_registrations", editionSlug) &&
      currentEdition,
    );
    const target =
      editionSlug && canManualAdd ? await getEdition(editionSlug) : undefined;
    const canImportRatings =
      target && !target.archive && seasonSettings(target).ratingImport;
    const canExport =
      total > 0 &&
      access.some((grant) =>
        permits(
          [grant],
          "manage_registrations",
          grant.editionSlug ?? undefined,
        ),
      );
    const activeTab =
      statusTabs.find((tab) => tab.value === filters.status) ?? statusTabs[0];
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const rangeStart = total > 0 ? (filters.page - 1) * PAGE_SIZE + 1 : 0;
    const rangeEnd = total > 0 ? rangeStart + rows.length - 1 : 0;
    const hasSearchOrEdition = Boolean(
      filters.q || (!editionSlug && filters.edition),
    );

    function statusHref(nextStatus: string) {
      const next = new URLSearchParams();
      if (filters.q) next.set("q", filters.q);
      if (!editionSlug && filters.edition) next.set("edition", filters.edition);
      next.set("status", nextStatus);
      return `${basePath}?${next.toString()}`;
    }

    function clearHref() {
      const next = new URLSearchParams();
      if (filters.status && filters.status !== "active") {
        next.set("status", filters.status);
      }
      const qs = next.toString();
      return qs ? `${basePath}?${qs}` : basePath;
    }

    return (
      <section
        className={`registration-review${editionSlug ? " edition-registration-review" : ""} ${styles.root}`}
      >
        <PageHeading
          eyebrow={tr("REGISTRATION REVIEW")}
          title={tr("Registrations")}
        />

        {/* 1. Grouped Action Command Bar */}
        <div className={styles.actionBar}>
          <div className={styles.actionSummary}>
            <p className={styles.totalReadout}>
              {tr(
                "{count, plural, one {# matching application} other {# matching applications}}",
                { count: total },
              )}
            </p>
            <span className={styles.scopePill}>{tr(activeTab.label)}</span>
          </div>
          {(canManualAdd || canExport || canImportRatings) && (
            <div
              className="actions registration-review-actions"
              role="group"
              aria-label={tr("Registration actions")}
            >
              {canManualAdd && currentEdition && (
                <>
                  <ManualRegistration edition={currentEdition} />
                  <BulkManualRegistration edition={currentEdition} />
                </>
              )}
              {canManualAdd && (canExport || canImportRatings) && (
                <span className={styles.actionDivider} aria-hidden="true" />
              )}
              {(canExport || canImportRatings) && (
                <div className="registration-transfer-actions">
                  {canExport && (
                    <RegistrationExport
                      label={tr("Export registrations")}
                      summaryHint={tr(
                        "Exports {count, plural, one {# matching application} other {# matching applications}}",
                        { count: total },
                      )}
                      links={[
                        {
                          label: tr("Export CSV"),
                          href: `/api/admin/registrations/export?${query}`,
                        },
                        {
                          label: tr("Export UID (ETX bot)"),
                          href: `/api/admin/registrations/export?${query}&format=uid`,
                        },
                        {
                          label: tr("Export username (SIP bot)"),
                          href: `/api/admin/registrations/export?${query}&format=username`,
                        },
                      ]}
                    />
                  )}
                  {canImportRatings && (
                    <PlayerRatingImport edition={target!.slug} />
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 2. Unified Registration Queue Frame */}
        <div className={styles.queueFrame}>
          {/* 1-Click Status Tabs */}
          <nav
            className={styles.statusStrip}
            aria-label={tr("Filter by status")}
          >
            {statusTabs.map((tab) => {
              const isCurrent = tab.value === filters.status;
              return (
                <Link
                  key={tab.value || "all"}
                  href={statusHref(tab.value)}
                  className={styles.statusTab}
                  aria-current={isCurrent ? "page" : undefined}
                >
                  {tab.dot && (
                    <span
                      className={styles.statusTabDot}
                      data-status={tab.dot}
                      aria-hidden="true"
                    />
                  )}
                  <span>{tr(tab.label)}</span>
                  {isCurrent && (
                    <span className={styles.tabCount}>{total}</span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* Compact Search Toolbar */}
          <div className={styles.searchToolbar}>
            <form className={styles.searchForm} action={basePath} method="get">
              <input type="hidden" name="status" value={filters.status} />
              <label className={styles.searchField}>
                <span className="sr-only">
                  {tr("Search player or osu! ID")}
                </span>
                <input
                  className={styles.searchInput}
                  name="q"
                  defaultValue={filters.q}
                  maxLength={100}
                  placeholder={tr("Username or stable osu! ID")}
                />
              </label>
              {!editionSlug && (
                <label className={styles.editionField}>
                  <span className="sr-only">{tr("Edition")}</span>
                  <select
                    className={styles.editionSelect}
                    name="edition"
                    defaultValue={filters.edition}
                  >
                    <option value="">{tr("All editions")}</option>
                    {editions.map((e) => (
                      <option key={e.slug} value={e.slug}>
                        {e.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button
                type="submit"
                className={`secondary ${styles.filterSubmit}`}
              >
                {tr("Filter")}
              </button>
              {hasSearchOrEdition && (
                <Link className={styles.clearLink} href={clearHref()}>
                  {tr("Clear")}
                </Link>
              )}
            </form>
            {total > 0 && (
              <p className={styles.rangeMeta}>
                {tr("Showing {from}–{to} of {total}", {
                  from: rangeStart,
                  to: rangeEnd,
                  total,
                })}
              </p>
            )}
          </div>

          {rows.length ? (
            <div
              className="table-scroll"
              role="region"
              tabIndex={0}
              aria-label={tr(
                "Registration table; scroll horizontally on small screens",
              )}
            >
              <table>
                <caption className="sr-only">
                  {tr("Private registration review, page ")}
                  {filters.page}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("Player")}</th>
                    <th scope="col">{tr("osu! ID")}</th>
                    {!editionSlug && <th scope="col">{tr("Edition")}</th>}
                    <th scope="col">{tr("Status")}</th>
                    <th scope="col">{tr("Submitted")}</th>
                    <th scope="col" className={styles.colRight}>
                      {tr("Review")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className={styles.tdPlayer}>
                        {Number.isSafeInteger(r.userId) && r.userId > 0 ? (
                          <a
                            className="registration-player context-link"
                            href={`https://osu.ppy.sh/users/${r.userId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={tr("opens osu! profile in a new tab")}
                          >
                            <Avatar osuId={r.userId} username={r.username} />
                            <span>{r.username}</span>
                          </a>
                        ) : (
                          <span>{r.username}</span>
                        )}
                      </td>
                      <td className={styles.tdId}>
                        {Number.isSafeInteger(r.userId) && r.userId > 0 ? (
                          <a
                            href={`https://osu.ppy.sh/users/${r.userId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={tr("opens osu! profile in a new tab")}
                          >
                            {r.userId}
                          </a>
                        ) : (
                          r.userId
                        )}
                      </td>
                      {!editionSlug && (
                        <td className={styles.tdEdition}>
                          {editions.find((e) => e.slug === r.editionSlug)
                            ?.name ?? r.editionSlug}
                        </td>
                      )}
                      <td className={styles.tdStatus}>
                        <span className={`badge status-${r.status}`}>
                          {tr(r.status)}
                        </span>
                      </td>
                      <td className={`${styles.tdTime} ${styles.timeCell}`}>
                        {tr(formatDate(r.createdAt, "UTC", tr.locale))}
                      </td>
                      <td className={`${styles.tdAction} ${styles.colRight}`}>
                        <Link
                          className={`button secondary ${styles.reviewLink}`}
                          href={`/admin/tournaments/${r.editionSlug}/registrations/${r.id}`}
                        >
                          {tr("Review")}
                          <span className="sr-only"> {r.username}</span>
                          <span aria-hidden="true">→</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.emptyState}>
              {filters.q || filters.status
                ? tr("No matching registrations.")
                : tr("No registrations yet.")}
            </p>
          )}

          {total > 0 && (
            <nav aria-label={tr("Application pages")} className={styles.pager}>
              <p className={styles.pagerInfo}>
                {tr("Page {page} of {pages}", {
                  page: filters.page,
                  pages: totalPages,
                })}
              </p>
              <div className={styles.pagerBtns}>
                {filters.page > 1 && (
                  <Link
                    className="button secondary"
                    href={`${basePath}?${query}&page=${filters.page - 1}`}
                  >
                    {tr("← Previous")}
                  </Link>
                )}
                {filters.page * PAGE_SIZE < total && (
                  <Link
                    className="button secondary"
                    href={`${basePath}?${query}&page=${filters.page + 1}`}
                  >
                    {tr("Next →")}
                  </Link>
                )}
              </div>
            </nav>
          )}
        </div>
      </section>
    );
  });
}
