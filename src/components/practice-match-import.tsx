"use client";

import { useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { practiceImportWrite } from "@/lib/player-workspace-contracts";
import type { PracticeMatchCandidate } from "@/lib/practice-match-import";
import { SheetIcon } from "./sheet-icon";
import styles from "./practice-match-import.module.css";

export type ImportScore = (
  candidate: PracticeMatchCandidate,
) => Promise<boolean>;

export function PracticeMatchImport({
  slug,
  poolId,
  applyScore,
  drawerOnly = false,
}: {
  slug: string;
  poolId: string;
  applyScore: ImportScore;
  drawerOnly?: boolean;
}) {
  const tr = useAppTranslations();
  const [match, setMatch] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  async function importScores() {
    if (!match.trim() || active.current) return;
    const request = new AbortController();
    active.current = request;
    setBusy(true);
    setError("");
    setMessage(tr("Reading match scores…"));
    try {
      const response = await fetch(
        practiceImportWrite.path.replace("{edition}", slug),
        {
          method: practiceImportWrite.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ poolId, match: match.trim() }),
          signal: request.signal,
        },
      );
      const body: unknown = await response.json();
      if (!response.ok) {
        const failure = practiceImportWrite.error.safeParse(body);
        setMessage("");
        setError(
          failure.success
            ? tr(failure.data.error)
            : tr("Could not read this match. Try again."),
        );
        return;
      }
      const { candidates } = practiceImportWrite.response.parse(body);
      if (!candidates.length) {
        setMessage(
          tr(
            "No new scores. Check that you played a beatmap in this pool with matching mods.",
          ),
        );
        return;
      }
      let saved = 0;
      setMessage(tr("Saving scores…"));
      for (const candidate of candidates) {
        if (request.signal.aborted) return;
        if (await applyScore(candidate)) saved++;
      }
      setMessage(tr("Scores imported: {count}.", { count: saved }));
      if (saved < candidates.length) {
        setError(
          tr("Could not save {count} records. Check your edits and retry.", {
            count: candidates.length - saved,
          }),
        );
      }
    } catch {
      if (request.signal.aborted) return;
      setMessage("");
      setError(tr("Could not read this match. Try again."));
    } finally {
      if (!request.signal.aborted) {
        active.current = null;
        setBusy(false);
      }
    }
  }

  const content = (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void importScores();
        }}
      >
        <label className="field">
          <span>{tr("osu! MP link or match ID")}</span>
          <input
            type="text"
            autoComplete="off"
            spellCheck={false}
            maxLength={250}
            placeholder="https://osu.ppy.sh/community/matches/…"
            value={match}
            disabled={busy}
            onChange={(event) => {
              setMatch(event.target.value);
              setError("");
              setMessage("");
            }}
          />
        </label>
        <button type="submit" disabled={busy || !match.trim()}>
          {tr("Import scores")}
        </button>
      </form>
      <p className="muted small">
        {tr(
          "Your highest score for each matching beatmap and mod is kept. Your feel and notes are preserved.",
        )}
      </p>
      <div role="status">{message}</div>
      {error && (
        <p role="alert" className="error-text small">
          {error}
        </p>
      )}
    </>
  );

  if (drawerOnly) {
    return <div className={styles.drawer}>{content}</div>;
  }

  return (
    <details className={styles.importer}>
      <summary>
        <SheetIcon kind="download" />
        {tr("Import from osu! match")}
      </summary>
      {content}
    </details>
  );
}
