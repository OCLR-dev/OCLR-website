"use client";

import { useAppTranslations } from "@/i18n/shared";
import {
  importPlayerRatingsWrite,
  playerRatingCsvLimit,
} from "@/lib/player-rating-import-contract";
import { useId, useRef, useState, type FormEvent } from "react";
import type { z } from "zod";
import { PendingButtonLabel } from "./pending-button-label";

type Result = z.infer<typeof importPlayerRatingsWrite.response>;

export function PlayerRatingImport({ edition }: { edition: string }) {
  const tr = useAppTranslations();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const title = tr("Import ETX ratings");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result>();
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("file");
    setError("");
    setResult(undefined);
    if (!(file instanceof File) || !file.size) {
      setError(tr("Choose a CSV export to import."));
      return;
    }
    if (file.size > playerRatingCsvLimit) {
      setError(tr("The request is too large."));
      return;
    }
    setPending(true);
    try {
      const response = await fetch(
        importPlayerRatingsWrite.path.replace("{edition}", edition),
        {
          method: importPlayerRatingsWrite.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            source: "etx",
            csv: await file.text(),
          }),
        },
      );
      const data = await response.json();
      if (!response.ok) {
        setError(
          tr(
            data.error ??
              "This request could not be completed. Please try again.",
          ),
        );
        return;
      }
      setResult(importPlayerRatingsWrite.response.parse(data));
      form.reset();
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setPending(false);
    }
  }
  return (
    <>
      <button
        type="button"
        className="secondary"
        aria-haspopup="dialog"
        aria-controls={id}
        onClick={() => dialog.current?.showModal()}
      >
        {title}
      </button>
      <dialog
        ref={dialog}
        id={id}
        className="oclr-dialog oclr-dialog--md"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-help`}
        onCancel={(event) => {
          if (pending) event.preventDefault();
        }}
      >
        <form
          className="oclr-dialog-form"
          onSubmit={submit}
          aria-busy={pending}
        >
          <header className="oclr-dialog-header">
            <div className="oclr-dialog-title-stack">
              <h2 id={`${id}-title`}>{title}</h2>
              <p id={`${id}-help`}>
                {tr(
                  "Import matches accepted players in this tournament by osu! ID.",
                )}
              </p>
            </div>
            <button
              type="button"
              className="secondary oclr-dialog-close"
              aria-label={tr("Close")}
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              {"×"}
            </button>
          </header>
          <div className="oclr-dialog-body">
            <div className="oclr-dialog-card">
              <label className="field">
                <span>{tr("CSV export")}</span>
                <input
                  name="file"
                  type="file"
                  accept=".csv,text/csv"
                  required
                  disabled={pending}
                />
              </label>
            </div>
            {error && (
              <p className="notice error-text" role="alert">
                {error}
              </p>
            )}
            {result && (
              <div role="status" className="oclr-dialog-card small">
                <dl className="oclr-import-stats">
                  <div className="oclr-import-stat">
                    <dt>{tr("Matched")}</dt>
                    <dd>{result.matched}</dd>
                  </div>
                  <div className="oclr-import-stat">
                    <dt>{tr("Updated")}</dt>
                    <dd>{result.updated}</dd>
                  </div>
                  <div className="oclr-import-stat">
                    <dt>{tr("Unmatched")}</dt>
                    <dd>{result.unmatched}</dd>
                  </div>
                  <div className="oclr-import-stat">
                    <dt>{tr("Missing")}</dt>
                    <dd>{result.missing}</dd>
                  </div>
                </dl>
                <p className="muted">
                  {tr(
                    "Matched {matched} players, updated {updated} ratings, skipped {unmatched} unmatched rows and {missing} rows without a rating.",
                    {
                      matched: result.matched,
                      updated: result.updated,
                      unmatched: result.unmatched,
                      missing: result.missing,
                    },
                  )}
                </p>
                {result.unmatchedRows.length > 0 && (
                  <p>
                    {tr("First unmatched CSV rows: {rows}", {
                      rows: result.unmatchedRows.join(", "),
                    })}
                  </p>
                )}
              </div>
            )}
          </div>
          <footer className="actions oclr-dialog-footer">
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              {tr("Cancel")}
            </button>
            <button type="submit" disabled={pending}>
              <PendingButtonLabel pending={pending}>
                {tr("Import ratings")}
              </PendingButtonLabel>
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
