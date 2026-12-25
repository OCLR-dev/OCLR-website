import controls from "./compact-controls.module.css";
import type { CSSProperties } from "react";
import Link from "next/link";
import { getAppTranslations } from "@/i18n/server";
import {
  overviewTournamentHref,
  overviewTournaments,
  overviewTournamentStatuses,
  type OverviewParams,
} from "@/lib/admin-overview-tournaments";
import { seasonAppearanceFor } from "@/lib/player-timeline";
import { seasonAccentPair } from "@/lib/season-accent";
import type { tournamentList } from "@/lib/tournament-reads";
import styles from "./admin-overview-tournaments.module.css";

export async function AdminOverviewTournaments({
  rows,
  params,
  isAdmin,
}: {
  rows: Awaited<ReturnType<typeof tournamentList>>["rows"];
  params: OverviewParams;
  isAdmin: boolean;
}) {
  const tr = await getAppTranslations();
  const list = overviewTournaments(rows, params);
  const filtered = Boolean(list.query || list.status);
  return (
    <section
      className={styles.overview}
      id="accessible-tournaments"
      aria-labelledby="accessible-tournaments-title"
    >
      <h2 id="accessible-tournaments-title">
        {isAdmin ? tr("Accessible tournaments") : tr("Your tournaments")}
      </h2>
      <form
        action="/admin#accessible-tournaments"
        method="get"
        className={`${styles.filters} ${controls.fields}`}
        key={JSON.stringify([list.query, list.status])}
      >
        <label className="field" htmlFor="overview-tournament-query">
          <span id="overview-tournament-query-label">
            {tr("Search tournaments")}
          </span>
          <input
            id="overview-tournament-query"
            aria-labelledby="overview-tournament-query-label"
            type="search"
            name="tournamentQuery"
            maxLength={100}
            defaultValue={list.query}
          />
        </label>
        <label className="field" htmlFor="overview-tournament-status">
          <span id="overview-tournament-status-label">
            {tr("Tournament status")}
          </span>
          <select
            id="overview-tournament-status"
            aria-labelledby="overview-tournament-status-label"
            name="tournamentStatus"
            defaultValue={list.status}
          >
            <option value="">{tr("All statuses")}</option>
            {overviewTournamentStatuses.map((status) => (
              <option key={status} value={status}>
                {tr(status)}
              </option>
            ))}
          </select>
        </label>
        <div className={styles.actions}>
          <button type="submit" className={controls.primary}>
            {tr("Filter")}
          </button>
          {filtered && (
            <Link
              className="context-link"
              href={overviewTournamentHref({ query: "", status: "" })}
            >
              {tr("Clear filters")}
            </Link>
          )}
        </div>
      </form>
      <p className={`muted small ${styles.count}`}>
        {tr("{count, plural, one {# tournament} other {# tournaments}}", {
          count: list.total,
        })}
      </p>
      {list.rows.length ? (
        <>
          <div className={styles.rowList}>
            {list.rows.map((row) => {
              const accent = seasonAccentPair(seasonAppearanceFor(row.season));
              return (
                <article className={styles.rowItem} key={row.slug}>
                  <Link
                    className={styles.rowLink}
                    href={`/admin/tournaments/${row.slug}`}
                  >
                    <span className="sr-only">{tr("Open tournament")} </span>
                    <div className={styles.rowMain}>
                      <div className={styles.rowHeading}>
                        <h3>{row.name}</h3>
                        {row.season && (
                          <span
                            className={`${styles.badge} ${styles.seasonBadge}`}
                            style={
                              accent
                                ? ({
                                    "--season-accent-light": accent.light,
                                    "--season-accent-dark": accent.dark,
                                  } as CSSProperties)
                                : undefined
                            }
                          >
                            {tr("Season {value0}", { value0: row.season })}
                          </span>
                        )}
                      </div>
                      <div className={styles.badgeRow}>
                        <span
                          className={
                            row.published
                              ? styles.routineMeta
                              : `${styles.badge} ${styles.exceptionBadge}`
                          }
                          data-published={row.published}
                        >
                          {row.published ? tr("Published") : tr("Unpublished")}
                        </span>
                        <span className={styles.metaSep} aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={styles.routineMeta}
                          data-status={row.status}
                        >
                          {tr(row.status)}
                        </span>
                      </div>
                    </div>
                    <span className={styles.rowArrow} aria-hidden="true">
                      →
                    </span>
                  </Link>
                </article>
              );
            })}
          </div>
          <nav
            className={styles.pagination}
            aria-label={tr("Tournament pages")}
          >
            {list.page > 1 ? (
              <Link
                className="button secondary"
                rel="prev"
                href={overviewTournamentHref(list, list.page - 1)}
              >
                {tr("← Previous")}
              </Link>
            ) : (
              <span className="button secondary" aria-disabled="true">
                {tr("← Previous")}
              </span>
            )}
            <p role="status">
              {tr("Page {page} of {pages}", {
                page: list.page,
                pages: list.pages,
              })}
            </p>
            {list.page < list.pages ? (
              <Link
                className="button secondary"
                rel="next"
                href={overviewTournamentHref(list, list.page + 1)}
              >
                {tr("Next →")}
              </Link>
            ) : (
              <span className="button secondary" aria-disabled="true">
                {tr("Next →")}
              </span>
            )}
          </nav>
        </>
      ) : (
        <div className="notice">
          <p>
            {rows.length
              ? tr("No matching tournaments")
              : isAdmin
                ? tr("No tournaments yet. Create a private edition to begin.")
                : tr("No tournaments have been assigned to you yet.")}
          </p>
        </div>
      )}
    </section>
  );
}
