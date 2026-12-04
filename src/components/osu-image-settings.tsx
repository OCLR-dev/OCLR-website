"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type {
  OsuImageCommand,
  OsuImagePolicy,
} from "@/lib/admin-operations-write-contracts";
import styles from "./site-settings.module.css";

export function OsuImageSettings({ initial }: { initial: OsuImagePolicy }) {
  const tr = useAppTranslations();
  const [policy, setPolicy] = useState(initial);
  const [hours, setHours] = useState(String(initial.ttlHours));
  const [capacity, setCapacity] = useState(String(initial.capacityMiB));
  const [pending, setPending] = useState<OsuImageCommand["action"] | null>(
    null,
  );
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const avatar = initial.kind === "avatar";
  const dirty =
    Number(hours) !== policy.ttlHours ||
    Number(capacity) !== policy.capacityMiB;

  async function submit(command: OsuImageCommand) {
    if (pending) return;
    setPending(command.action);
    setError("");
    setFeedback("");
    try {
      const response = await fetch("/api/admin/settings/osu-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(tr(body.error));
        return;
      }
      // A refresh must not silently rebase another admin's pending policy edit.
      if (command.action === "save") setPolicy(body);
      setFeedback(
        command.action === "save"
          ? tr("Cache settings saved.")
          : avatar
            ? tr("All avatars will refresh on their next view.")
            : tr("All backgrounds will refresh on their next view."),
      );
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setPending(null);
    }
  }

  return (
    <article
      className={styles.cacheCard}
      aria-labelledby={`cache-${initial.kind}`}
      aria-busy={pending !== null}
    >
      <div className={styles.cacheCardTop}>
        <div className={styles.cacheTitleRow}>
          <div className={styles.cacheIcon} aria-hidden="true">
            {avatar ? (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <rect width="18" height="18" x="3" y="3" rx="2" />
                <path d="m3 16 5-5 4 4 3-3 6 6" />
              </svg>
            )}
          </div>
          <div>
            <h3 id={`cache-${initial.kind}`}>
              {avatar ? tr("osu! avatars") : tr("Beatmap backgrounds")}
            </h3>
            <div className={styles.cacheSummary}>
              {tr("Current: {hours} h · {mib} MiB", {
                hours: policy.ttlHours,
                mib: policy.capacityMiB,
              })}
            </div>
          </div>
        </div>
        <button
          className={`secondary ${styles.refreshBtn}`}
          type="button"
          disabled={pending !== null}
          onClick={() =>
            void submit({ action: "refreshAll", kind: initial.kind })
          }
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8" />
            <path d="M21 3v5h-5" />
            <path d="M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16" />
            <path d="M8 16H3v5" />
          </svg>
          <span>
            {pending === "refreshAll"
              ? tr("Refreshing…")
              : avatar
                ? tr("Refresh all avatars")
                : tr("Refresh all backgrounds")}
          </span>
        </button>
      </div>

      <form
        className={styles.cacheCardBody}
        onSubmit={(event) => {
          event.preventDefault();
          void submit({
            action: "save",
            kind: initial.kind,
            ttlHours: Number(hours),
            capacityMiB: Number(capacity),
            expectedRevision: policy.revision,
          });
        }}
      >
        <div className={styles.cacheFields}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>
              {tr("Cache lifetime (hours)")}
            </span>
            <span className={styles.inputUnitWrap}>
              <input
                disabled={pending !== null}
                required
                type="number"
                min={1}
                max={8760}
                value={hours}
                onChange={(e) => setHours(e.target.value)}
              />
              <span className={styles.inputUnit} aria-hidden="true">
                {tr("h")}
              </span>
            </span>
          </label>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>
              {tr("Capacity limit (MiB)")}
            </span>
            <span className={styles.inputUnitWrap}>
              <input
                disabled={pending !== null}
                required
                type="number"
                min={8}
                max={2048}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
              />
              <span className={styles.inputUnit} aria-hidden="true">
                {"MiB"}
              </span>
            </span>
          </label>
        </div>

        <div className={styles.cacheCardFooter}>
          <div className={styles.feedbackSlot}>
            {feedback ? (
              <p className={styles.noticeSuccess} role="status">
                {feedback}
              </p>
            ) : error ? (
              <p className={styles.noticeError} role="alert">
                {error}
              </p>
            ) : (
              <p className={styles.footerHint}>
                {tr("1–8,760 h · 8–2,048 MiB")}
              </p>
            )}
          </div>
          <button
            type="submit"
            className={styles.primaryBtn}
            disabled={!dirty || pending !== null}
          >
            {pending === "save" ? tr("Saving…") : tr("Save settings")}
          </button>
        </div>
      </form>
    </article>
  );
}
