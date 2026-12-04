"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { CandidateHistory as History } from "@/lib/mappool-history";
import { mappoolDisplayName } from "@/lib/mappool-label";
import { slotCategory } from "@/lib/mappool-model";
import { parseCandidateRows } from "@/lib/mappool-workbench-model";
import { WorkbenchActionIcon } from "./workbench-action-icon";
import styles from "./mappool-workbench.module.css";

type LookupRow = { beatmapId: number | null; line: number; input: string };
type LookupResult = {
  row: LookupRow;
  result?: History;
  error?: string;
};
type StatusFilter = "all" | "used" | "clean" | "error";

const concurrentLookups = 4;

function resultStatus(item: LookupResult): Exclude<StatusFilter, "all"> {
  if (item.error) return "error";
  if (item.result?.matches.length) return "used";
  return "clean";
}

export function CandidateHistory({
  slug,
  candidate,
  text = "",
  disabled,
}: {
  slug: string;
  candidate?: { id: string; beatmapId: number };
  text?: string;
  disabled?: boolean;
}) {
  const tr = useAppTranslations();
  const titleId = useId();
  const defaultError = tr("Could not check historical mappool usage.");
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<LookupRow[]>([]);
  const [results, setResults] = useState<LookupResult[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [validationError, setValidationError] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const node = dialog.current!;
    const opener = trigger.current;
    node.showModal();
    return () => {
      node.close();
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);
  function close() {
    controller.current?.abort();
    setOpen(false);
  }

  async function search(lookupRows: LookupRow[]) {
    controller.current?.abort();
    const request = new AbortController();
    controller.current = request;
    setOpen(true);
    setBusy(true);
    setRows(lookupRows);
    setResults([]);
    setStatusFilter("all");
    setValidationError("");

    const base = `/api/admin/tournaments/${slug}/mappool-workbench`;
    const lookup = async (row: LookupRow): Promise<LookupResult> => {
      if (row.beatmapId === null) return { row, error: "Invalid BID" };
      try {
        const response = await fetch(
          candidate
            ? `${base}/${candidate.id}/history`
            : `${base}?beatmap=${row.beatmapId}`,
          { cache: "no-store", signal: request.signal },
        );
        const data = await response.json();
        if (!response.ok) throw new Error(data.error ?? defaultError);
        return { row, result: data };
      } catch (error) {
        return {
          row,
          error:
            error instanceof TypeError
              ? defaultError
              : (error as Error).message,
        };
      }
    };
    for (let i = 0; i < lookupRows.length; i += concurrentLookups) {
      const batch = await Promise.all(
        lookupRows.slice(i, i + concurrentLookups).map(lookup),
      );
      if (request.signal.aborted) return;
      setResults((current) => [...current, ...batch]);
    }
    setBusy(false);
  }

  function start() {
    if (candidate) {
      void search([
        {
          beatmapId: candidate.beatmapId,
          line: 1,
          input: String(candidate.beatmapId),
        },
      ]);
      return;
    }
    try {
      void search(
        parseCandidateRows(text).filter(({ status }) => status !== "duplicate"),
      );
    } catch (error) {
      setResults([]);
      setRows([]);
      setStatusFilter("all");
      setBusy(false);
      setValidationError((error as Error).message);
      setOpen(true);
    }
  }

  const usedCount = results.filter(
    (item) => resultStatus(item) === "used",
  ).length;
  const cleanCount = results.filter(
    (item) => resultStatus(item) === "clean",
  ).length;
  const errorCount = results.filter(
    (item) => resultStatus(item) === "error",
  ).length;
  const hasRetryableErrors =
    !busy && results.some(({ row, error }) => row.beatmapId !== null && error);
  const filteredResults =
    statusFilter === "all"
      ? results
      : results.filter((item) => resultStatus(item) === statusFilter);
  const progressPct =
    rows.length > 0 ? Math.round((results.length / rows.length) * 100) : 0;

  const label = tr("Check history");
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={candidate ? `secondary ${styles.iconButton}` : "secondary"}
        aria-label={candidate ? label : undefined}
        title={candidate ? label : undefined}
        disabled={disabled || (!candidate && !text.trim())}
        onClick={start}
      >
        {candidate ? <WorkbenchActionIcon kind="history" /> : label}
      </button>
      {open && (
        <dialog
          ref={dialog}
          className={`map-dialog ${styles.historyDialog}`}
          aria-labelledby={titleId}
          onCancel={(event) => {
            event.preventDefault();
            close();
          }}
          onClick={(event) => {
            if (event.target !== dialog.current) return;
            const box = dialog.current.getBoundingClientRect();
            if (
              event.clientX < box.left ||
              event.clientX > box.right ||
              event.clientY < box.top ||
              event.clientY > box.bottom
            )
              close();
          }}
        >
          <header className={styles.historyHeading}>
            <div className={styles.historyTitleWrap}>
              <span className={styles.historyIconBadge} aria-hidden="true">
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                  <path d="M3 3v5h5" />
                  <path d="M12 7v5l4 2" />
                </svg>
              </span>
              <div className={styles.historyTitleStack}>
                <div className={styles.historyTitleRow}>
                  <h3 id={titleId}>{tr("Historical mappool usage")}</h3>
                  {rows.length > 0 && (
                    <span
                      className={styles.historyCountPill}
                      aria-hidden="true"
                    >
                      {busy
                        ? `${results.length} / ${rows.length}`
                        : `${results.length}`}
                    </span>
                  )}
                </div>
                <p className={styles.historySubtitle}>
                  {tr("Published historical mappools only.")}
                </p>
              </div>
            </div>
            <button
              type="button"
              className={`secondary ${styles.historyClose}`}
              aria-label={tr("Close")}
              onClick={close}
            >
              {"×"}
            </button>
          </header>

          <div className={styles.historyBody}>
            {validationError && (
              <p className="notice error-text" role="alert">
                {tr(validationError)}
              </p>
            )}

            {busy && (
              <div className={styles.historyLoadingCard} role="status">
                <div className={styles.historyLoadingTop}>
                  <span>{tr("Checking history…")}</span>
                  {rows.length > 1 && (
                    <span>
                      {results.length}
                      {" / "}
                      {rows.length}
                    </span>
                  )}
                </div>
                {rows.length > 1 && (
                  <div className={styles.historyProgressTrack}>
                    <div
                      className={styles.historyProgressFill}
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                )}
              </div>
            )}

            {results.length > 1 && (
              <div
                className={styles.historyFilterBar}
                role="group"
                aria-label={tr("Filter history results")}
              >
                <button
                  type="button"
                  className={`secondary ${styles.historyFilterChip}`}
                  data-active={statusFilter === "all" ? "true" : undefined}
                  onClick={() => setStatusFilter("all")}
                >
                  {tr("All")}
                  <span className={styles.historyFilterNum}>
                    {results.length}
                  </span>
                </button>
                {usedCount > 0 && (
                  <button
                    type="button"
                    className={`secondary ${styles.historyFilterChip}`}
                    data-tone="used"
                    data-active={statusFilter === "used" ? "true" : undefined}
                    onClick={() => setStatusFilter("used")}
                  >
                    <span className={styles.historyDot} aria-hidden="true" />
                    {tr("Used before")}
                    <span className={styles.historyFilterNum}>{usedCount}</span>
                  </button>
                )}
                {cleanCount > 0 && (
                  <button
                    type="button"
                    className={`secondary ${styles.historyFilterChip}`}
                    data-tone="clean"
                    data-active={statusFilter === "clean" ? "true" : undefined}
                    onClick={() => setStatusFilter("clean")}
                  >
                    <span className={styles.historyDot} aria-hidden="true" />
                    {tr("Unused")}
                    <span className={styles.historyFilterNum}>
                      {cleanCount}
                    </span>
                  </button>
                )}
                {errorCount > 0 && (
                  <button
                    type="button"
                    className={`secondary ${styles.historyFilterChip}`}
                    data-tone="error"
                    data-active={statusFilter === "error" ? "true" : undefined}
                    onClick={() => setStatusFilter("error")}
                  >
                    <span className={styles.historyDot} aria-hidden="true" />
                    {tr("Errors")}
                    <span className={styles.historyFilterNum}>
                      {errorCount}
                    </span>
                  </button>
                )}
              </div>
            )}

            <div className={styles.historyResults}>
              {filteredResults.map((item) => {
                const { row, result, error } = item;
                const status = resultStatus(item);
                const matchCount = result?.matches.length ?? 0;
                return (
                  <section
                    key={row.line}
                    className={styles.historyResult}
                    data-status={status}
                  >
                    <div className={styles.historyResultHead}>
                      <div className={styles.historyBidGroup}>
                        <h4>
                          {row.beatmapId === null
                            ? `${tr("Row {count}", { count: row.line })} · ${row.input}`
                            : `${tr("BID")} ${row.beatmapId}`}
                        </h4>
                        {row.beatmapId !== null && (
                          <a
                            className={styles.historyOsuLink}
                            href={`https://osu.ppy.sh/b/${row.beatmapId}`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {"osu! ↗"}
                          </a>
                        )}
                      </div>
                      <span
                        className={styles.historyStatusPill}
                        data-status={status}
                      >
                        {status === "used"
                          ? tr(
                              "{count, plural, one {Used # time} other {Used # times}}",
                              { count: matchCount },
                            )
                          : status === "clean"
                            ? tr("Unused")
                            : row.beatmapId === null
                              ? tr("Invalid")
                              : tr("Lookup failed")}
                      </span>
                    </div>
                    {error ? (
                      <p className={styles.historyErrorNote} role="alert">
                        {tr(error)}
                      </p>
                    ) : result?.matches.length ? (
                      <ul className={styles.historyMatches}>
                        {result.matches.map((match) => {
                          const poolHref = `/tournaments/${match.editionSlug}/mappools?pool=${encodeURIComponent(match.poolId)}`;
                          const category =
                            slotCategory(match.slot) ?? undefined;
                          const roundLabel = [
                            ...new Set(
                              (match.roundName
                                ? [match.roundName, match.poolName]
                                : [
                                    mappoolDisplayName(
                                      tr,
                                      match.poolName,
                                      match.poolId,
                                    ),
                                  ]
                              ).filter(Boolean),
                            ),
                          ].join(" · ");
                          return (
                            <li
                              key={`${match.editionSlug}/${match.poolId}/${match.slot}`}
                              className={styles.historyMatchRow}
                            >
                              <div className={styles.historyMatchLeft}>
                                <span
                                  className={styles.historyModBadge}
                                  data-category={category}
                                >
                                  {match.slot}
                                </span>
                                <div className={styles.historyMatchMeta}>
                                  <a
                                    className={styles.historyEditionLink}
                                    href={poolHref}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    {match.editionName}
                                  </a>
                                  <p className={styles.historyRoundSub}>
                                    <span>{roundLabel}</span>
                                    {match.matchedBy === "original" && (
                                      <span className={styles.historyOrigPill}>
                                        {tr("Original BID")}
                                      </span>
                                    )}
                                  </p>
                                </div>
                              </div>
                              <a
                                className={styles.historyPoolLink}
                                href={poolHref}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {tr("Pool")}
                                {" ↗"}
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    ) : (
                      <p className={styles.historyCleanNote}>
                        {tr("No historical records found.")}
                      </p>
                    )}
                  </section>
                );
              })}
            </div>
          </div>

          {hasRetryableErrors && (
            <footer className={styles.historyFooter}>
              <span className="small muted">
                {tr("Some history checks failed.")}
              </span>
              <button
                type="button"
                className={`secondary ${styles.historyRetryBtn}`}
                onClick={() => void search(rows)}
              >
                {tr("Retry")}
              </button>
            </footer>
          )}
        </dialog>
      )}
    </>
  );
}
