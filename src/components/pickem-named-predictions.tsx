"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { PickemOutcome } from "@/lib/pickem-model";
import { pickemStatusText } from "@/lib/pickem-labels";
import type { PickemFixture, PickemNamedPage } from "@/lib/pickem-types";
import { LeaderboardAvatar } from "./pickem-leaderboard-table";
import styles from "./pickem.module.css";

function outcomeDisplayName(
  card: PickemFixture,
  outcomeKey: PickemOutcome,
  drawLabel: string,
) {
  return outcomeKey === "draw" ? drawLabel : card[outcomeKey].name;
}

function isExactHit(
  card: PickemFixture,
  score: { homeWins: number; awayWins: number } | null,
) {
  if (!card.result || !score) return false;
  return (
    score.homeWins === card.result.officialScore.homeWins &&
    score.awayWins === card.result.officialScore.awayWins
  );
}

function NamedPredictionsTable({
  card,
  rows,
  compact = false,
}: {
  card: PickemFixture;
  rows: PickemNamedPage["rows"];
  compact?: boolean;
}) {
  const tr = useAppTranslations();
  const drawLabel = tr("Draw");
  return (
    <div className={styles.tableWrap}>
      <table
        className={`${styles.table} ${styles.namedTable}${compact ? ` ${styles.inspectorTable}` : ""}`}
      >
        <caption className={compact ? styles.sr : undefined}>
          {tr("Scores list {home} first, then {away}.", {
            home: card.home.name,
            away: card.away.name,
          })}
        </caption>
        <thead>
          <tr>
            <th scope="col">{tr("osu! name")}</th>
            <th scope="col">{tr("Prediction")}</th>
            <th scope="col" className={styles.numericCell}>
              {tr("Score")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ osuId, username, outcomeKey, score }, index) => {
            const hit =
              card.result !== null && card.result.outcomeKey === outcomeKey;
            const exact = isExactHit(card, score);
            const label = outcomeDisplayName(card, outcomeKey, drawLabel);
            return (
              <tr key={osuId ?? `${username}-${index}`}>
                <th scope="row">
                  <span className={styles.namedUser}>
                    <LeaderboardAvatar
                      osuId={osuId}
                      username={username}
                      size="xs"
                    />
                    <span className={styles.namedUsername} title={username}>
                      {username}
                    </span>
                  </span>
                </th>
                <td className={styles.namedChoice}>
                  <span
                    className={styles.namedPickChip}
                    data-hit={hit ? "true" : undefined}
                    title={label}
                  >
                    {label}
                  </span>
                </td>
                <td className={styles.numericCell}>
                  {score ? `${score.homeWins} : ${score.awayWins}` : "—"}
                  {exact && (
                    <span
                      className={styles.namedExactMark}
                      title={tr("Exact score")}
                      aria-label={tr("Exact score")}
                    >
                      ★
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function PickemNamedPredictionsPanel({
  slug,
  card,
  mode,
  panelId,
  cache,
  onClose,
  onJumpToCard,
}: {
  slug: string;
  card: PickemFixture;
  mode: "sidebar" | "sheet";
  panelId?: string;
  cache: Map<string, PickemNamedPage>;
  onClose: () => void;
  onJumpToCard?: () => void;
}) {
  const tr = useAppTranslations();
  const cachedInitial = cache.get(card.windowId) ?? null;
  const [page, setPage] = useState<PickemNamedPage | null>(cachedInitial);
  const [busy, setBusy] = useState(cachedInitial === null);
  const [failed, setFailed] = useState(false);
  const [filterKey, setFilterKey] = useState<"all" | PickemOutcome>("all");
  const pendingRef = useRef(false);
  const activeControllerRef = useRef<AbortController | null>(null);

  const fetchPage = useCallback(
    async (cursor: number, controller: AbortController) => {
      try {
        const query = new URLSearchParams({
          window: card.windowId,
          cursor: String(cursor),
        });
        const response = await fetch(
          `/api/tournaments/${slug}/pickem/fixtures/${card.fixtureId}/predictions?${query}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) throw new Error("Predictions unavailable");
        const next: PickemNamedPage = await response.json();
        if (controller.signal.aborted) return;
        setPage((previous) => {
          const merged: PickemNamedPage = {
            rows:
              cursor === 0
                ? next.rows
                : [...(previous?.rows ?? []), ...next.rows],
            nextCursor: next.nextCursor,
          };
          cache.set(card.windowId, merged);
          return merged;
        });
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") {
          return;
        }
        setFailed(true);
      } finally {
        if (activeControllerRef.current === controller) {
          activeControllerRef.current = null;
        }
        pendingRef.current = false;
        setBusy(false);
      }
    },
    [cache, card.fixtureId, card.windowId, slug],
  );

  const load = useCallback(
    async (cursor: number) => {
      if (pendingRef.current) return;
      pendingRef.current = true;
      const controller = new AbortController();
      activeControllerRef.current = controller;
      setBusy(true);
      setFailed(false);
      await fetchPage(cursor, controller);
    },
    [fetchPage],
  );

  useEffect(() => {
    if (cachedInitial || pendingRef.current) return;
    pendingRef.current = true;
    const controller = new AbortController();
    activeControllerRef.current = controller;
    void fetchPage(0, controller);
    return () => {
      controller.abort();
      if (activeControllerRef.current === controller) {
        activeControllerRef.current = null;
      }
      pendingRef.current = false;
    };
  }, [cachedInitial, fetchPage]);

  const allRows = page?.rows ?? [];
  const initialLoading = busy && !page;
  const filteredRows =
    filterKey === "all"
      ? allRows
      : allRows.filter((row) => row.outcomeKey === filterKey);
  const drawLabel = tr("Draw");
  const outcomeCounts = new Map<PickemOutcome, number>();
  for (const row of allRows) {
    outcomeCounts.set(row.outcomeKey, (outcomeCounts.get(row.outcomeKey) ?? 0) + 1);
  }

  return (
    <section
      id={panelId}
      className={
        mode === "sidebar" ? styles.inspectorCard : styles.inspectorSheetInner
      }
      data-group-tone={card.group?.tone}
      aria-busy={busy}
      aria-label={`${card.label} · ${tr("Named predictions")}`}
    >
      <header className={styles.inspectorTop}>
        <div className={styles.inspectorHeadRow}>
          <span className={styles.inspectorEyebrow}>
            {card.group && <span className="group-swatch" aria-hidden="true" />}
            <span>{tr("Named predictions")}</span>
          </span>
          <div className={styles.inspectorActions}>
            {mode === "sidebar" && onJumpToCard && (
              <button
                type="button"
                className={styles.inspectorActionBtn}
                onClick={onJumpToCard}
              >
                {tr("Locate match")}
              </button>
            )}
            <button
              type="button"
              className={styles.inspectorActionBtn}
              onClick={onClose}
            >
              {mode === "sidebar" ? tr("Back to overview") : tr("Close")}
            </button>
          </div>
        </div>

        <div className={styles.matchContextBox}>
          <div className={styles.matchContextTitle}>
            <div className={styles.matchContextLeft}>
              <strong className={styles.matchContextLabel}>{card.label}</strong>
              <span className={styles.roundTag}>{card.roundName}</span>
            </div>
            <span className={styles.status} data-status={card.status}>
              {pickemStatusText(tr, card.status)}
            </span>
          </div>
          <div className={styles.matchupScoreLine}>
            <span
              className={styles.matchupTeam}
              data-winner={
                card.result?.outcomeKey === "home" ? "true" : undefined
              }
              title={card.home.name}
            >
              {card.home.name}
            </span>
            <span className={styles.matchupScoreBadge}>
              {card.result
                ? `${card.result.officialScore.homeWins} : ${card.result.officialScore.awayWins}`
                : "VS"}
            </span>
            <span
              className={styles.matchupTeam}
              data-side="away"
              data-winner={
                card.result?.outcomeKey === "away" ? "true" : undefined
              }
              title={card.away.name}
            >
              {card.away.name}
            </span>
          </div>
        </div>
      </header>

      {initialLoading ? (
        <div className={styles.inspectorFilters} aria-hidden="true">
          <span className={`${styles.skeletonPill} ${styles.skeletonPillSm}`} />
          <span className={`${styles.skeletonPill} ${styles.skeletonPillMd}`} />
          <span className={`${styles.skeletonPill} ${styles.skeletonPillMd}`} />
        </div>
      ) : (
        allRows.length > 0 && (
          <div
            className={styles.inspectorFilters}
            role="group"
            aria-label={tr("Filter predictions by pick")}
          >
            <button
              type="button"
              className={styles.inspectorFilterPill}
              aria-pressed={filterKey === "all"}
              onClick={() => setFilterKey("all")}
            >
              {tr("All")} ({allRows.length})
            </button>
            {card.outcomes.map((outcomeKey) => {
              const label = outcomeDisplayName(card, outcomeKey, drawLabel);
              const count = outcomeCounts.get(outcomeKey) ?? 0;
              return (
                <button
                  key={outcomeKey}
                  type="button"
                  className={styles.inspectorFilterPill}
                  aria-pressed={filterKey === outcomeKey}
                  onClick={() => setFilterKey(outcomeKey)}
                >
                  <span className={styles.inspectorFilterText} title={label}>
                    {label}
                  </span>
                  <span>({count})</span>
                </button>
              );
            })}
          </div>
        )
      )}

      <div className={styles.inspectorScroll}>
        {initialLoading ? (
          <>
            <span className={styles.sr} role="status">
              {tr("Loading…")}
            </span>
            <div className={styles.tableWrap} aria-hidden="true">
              <table
                className={`${styles.table} ${styles.namedTable} ${styles.inspectorTable}`}
              >
                <thead>
                  <tr>
                    <th scope="col">{tr("osu! name")}</th>
                    <th scope="col">{tr("Prediction")}</th>
                    <th scope="col" className={styles.numericCell}>
                      {tr("Score")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 7 }, (_, index) => (
                    <tr key={index} className={styles.skeletonRow}>
                      <th scope="row">
                        <span className={styles.namedUser}>
                          <span className={styles.skeletonAvatar} />
                          <span
                            className={styles.skeletonBar}
                            style={{
                              width: `${56 + ((index * 17) % 30)}%`,
                            }}
                          />
                        </span>
                      </th>
                      <td>
                        <span
                          className={`${styles.skeletonPill} ${styles.skeletonChoice}`}
                        />
                      </td>
                      <td className={styles.numericCell}>
                        <span className={styles.skeletonScore} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : filteredRows.length > 0 ? (
          <NamedPredictionsTable card={card} rows={filteredRows} compact />
        ) : page ? (
          <p className={styles.inspectorEmpty}>
            {allRows.length > 0
              ? tr("No predictions for this selection in the loaded rows.")
              : tr("No named predictions yet.")}
          </p>
        ) : null}

        {failed && (
          <p className={`${styles.problem} ${styles.inspectorProblem}`} role="alert">
            {tr("Could not load named predictions.")}
          </p>
        )}
      </div>

      {(initialLoading ||
        failed ||
        page?.nextCursor != null ||
        allRows.length > 0) && (
        <footer className={styles.inspectorFoot}>
          {initialLoading ? (
            <span className={styles.skeletonFooterText} aria-hidden="true" />
          ) : (
            <span>
              {tr("{count} shown", { count: filteredRows.length })}
            </span>
          )}
          {(failed || page?.nextCursor != null) && (
            <button
              type="button"
              className={styles.inspectorLoadMore}
              disabled={busy}
              onClick={() => void load(page?.nextCursor ?? 0)}
            >
              {busy
                ? tr("Loading…")
                : failed
                  ? tr("Try again")
                  : tr("Load more")}
            </button>
          )}
        </footer>
      )}
    </section>
  );
}

/** Standalone inline disclosure fallback when PickemMatchCard is rendered without PickemMatchesWorkspace. */
export function PickemNamedPredictions({
  slug,
  card,
}: {
  slug: string;
  card: PickemFixture;
}) {
  const tr = useAppTranslations();
  const [page, setPage] = useState<PickemNamedPage | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const pending = useRef(false);

  async function load(cursor: number) {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const query = new URLSearchParams({
        window: card.windowId,
        cursor: String(cursor),
      });
      const response = await fetch(
        `/api/tournaments/${slug}/pickem/fixtures/${card.fixtureId}/predictions?${query}`,
        { cache: "no-store" },
      );
      if (!response.ok) throw new Error("Predictions unavailable");
      const next: PickemNamedPage = await response.json();
      setPage((previous) => ({
        rows:
          cursor === 0 ? next.rows : [...(previous?.rows ?? []), ...next.rows],
        nextCursor: next.nextCursor,
      }));
    } catch {
      setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <details
      className={styles.namedDetails}
      onToggle={(event) => {
        if (event.currentTarget.open && !page && !failed) void load(0);
      }}
    >
      <summary className={styles.namedSummary}>
        <span>{tr("View named predictions")}</span>
      </summary>
      <div className={styles.namedBody}>
        {busy && !page ? (
          <>
            <span className={styles.sr} role="status">
              {tr("Loading…")}
            </span>
            <div className={styles.tableWrap} aria-hidden="true">
              <table className={`${styles.table} ${styles.namedTable}`}>
                <thead>
                  <tr>
                    <th scope="col">{tr("osu! name")}</th>
                    <th scope="col">{tr("Prediction")}</th>
                    <th scope="col" className={styles.numericCell}>
                      {tr("Score")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: 4 }, (_, index) => (
                    <tr key={index} className={styles.skeletonRow}>
                      <th scope="row">
                        <span className={styles.namedUser}>
                          <span className={styles.skeletonAvatar} />
                          <span
                            className={styles.skeletonBar}
                            style={{
                              width: `${56 + ((index * 17) % 30)}%`,
                            }}
                          />
                        </span>
                      </th>
                      <td>
                        <span
                          className={`${styles.skeletonPill} ${styles.skeletonChoice}`}
                        />
                      </td>
                      <td className={styles.numericCell}>
                        <span className={styles.skeletonScore} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        ) : page?.rows.length ? (
          <NamedPredictionsTable card={card} rows={page.rows} />
        ) : (
          page && (
            <p className={styles.muted}>{tr("No named predictions yet.")}</p>
          )
        )}
        {failed && (
          <p className={styles.problem} role="alert">
            {tr("Could not load named predictions.")}
          </p>
        )}
        {(failed || page?.nextCursor != null) && (
          <button
            type="button"
            className="secondary"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void load(page?.nextCursor ?? 0)}
          >
            {busy
              ? tr("Loading…")
              : failed
                ? tr("Try again")
                : tr("Load more")}
          </button>
        )}
      </div>
    </details>
  );
}
