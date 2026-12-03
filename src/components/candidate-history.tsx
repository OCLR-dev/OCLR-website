"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { CandidateHistory as History } from "@/lib/mappool-history";
import { mappoolDisplayName } from "@/lib/mappool-label";
import { parseCandidateRows } from "@/lib/mappool-workbench-model";
import { WorkbenchActionIcon } from "./workbench-action-icon";
import styles from "./mappool-workbench.module.css";

type LookupRow = { beatmapId: number | null; line: number; input: string };
type LookupResult = {
  row: LookupRow;
  result?: History;
  error?: string;
};

const concurrentLookups = 4;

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
      setBusy(false);
      setValidationError((error as Error).message);
      setOpen(true);
    }
  }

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
        >
          <div className={styles.historyHeading}>
            <h3 id={titleId}>{tr("Historical mappool usage")}</h3>
            <p className="small muted">
              {tr("Published historical mappools only.")}
            </p>
            <button type="button" className="secondary" onClick={close}>
              {tr("Close")}
            </button>
          </div>
          {validationError && (
            <p className="error" role="alert">
              {tr(validationError)}
            </p>
          )}
          <div className={styles.historyResults}>
            {results.map(({ row, result, error }) => (
              <section key={row.line} className={styles.historyResult}>
                <h4>
                  {row.beatmapId === null
                    ? `${tr("Row {count}", { count: row.line })} · ${row.input}`
                    : `${tr("BID")} ${row.beatmapId}`}
                </h4>
                {error ? (
                  <p className="error" role="alert">
                    {tr(error)}
                  </p>
                ) : result?.matches.length ? (
                  <ul className={styles.historyMatches}>
                    {result.matches.map((match) => (
                      <li
                        key={`${match.editionSlug}/${match.poolId}/${match.slot}`}
                      >
                        <a
                          className="text-link"
                          href={`/tournaments/${match.editionSlug}/mappools?pool=${encodeURIComponent(match.poolId)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {match.editionName}
                        </a>
                        <p>
                          {[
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
                          ].join(" · ")}{" "}
                          · <strong>{match.slot}</strong>
                          {match.matchedBy === "original" && (
                            <> · {tr("Original BID")}</>
                          )}
                        </p>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>{tr("No historical records found.")}</p>
                )}
              </section>
            ))}
          </div>
          {busy && <p role="status">{tr("Checking history…")}</p>}
          {!busy &&
            results.some(
              ({ row, error }) => row.beatmapId !== null && error,
            ) && (
              <button
                type="button"
                className="secondary"
                onClick={() => void search(rows)}
              >
                {tr("Retry")}
              </button>
            )}
        </dialog>
      )}
    </>
  );
}
