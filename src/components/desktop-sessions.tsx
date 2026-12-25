"use client";
import { useEffect, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import styles from "./api-auth-pages.module.css";

type DesktopSession = {
  id: string;
  device_name: string;
  platform: string;
  expires_at: string;
  status: "active" | "expired" | "revoked";
};

function DeviceIcon() {
  return (
    <span className={styles.entryIcon} aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <rect x="2" y="3" width="20" height="14" rx="2" />
        <line x1="8" y1="21" x2="16" y2="21" />
        <line x1="12" y1="17" x2="12" y2="21" />
      </svg>
    </span>
  );
}

export function DesktopSessions() {
  const tr = useAppTranslations();
  const [sessions, setSessions] = useState<DesktopSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);

  useEffect(() => {
    let disposed = false;
    void fetch("/api/desktop/v1/auth/sessions", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw Error();
        const body = await response.json();
        if (!disposed) setSessions(body.data.sessions);
      })
      .catch(() => {
        if (!disposed) setError(true);
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, []);

  async function revoke(id: string) {
    if (busy) return;
    setBusy(id);
    setError(false);
    try {
      const response = await fetch(`/api/desktop/v1/auth/sessions/${id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw Error();
      setSessions((items) =>
        items.map((item) =>
          item.id === id ? { ...item, status: "revoked" } : item,
        ),
      );
      setHistoryOpen(true);
    } catch {
      setError(true);
    } finally {
      setBusy(null);
    }
  }

  const activeSessions = sessions.filter((s) => s.status === "active");
  const pastSessions = sessions.filter((s) => s.status !== "active");

  function renderRow(session: DesktopSession) {
    const statusLabel =
      session.status === "active"
        ? tr("Active")
        : session.status === "revoked"
          ? tr("Revoked")
          : tr("Expired");
    const badgeClass =
      session.status === "active"
        ? `${styles.statusBadge} ${styles.statusBadgeOk}`
        : session.status === "revoked"
          ? `${styles.statusBadge} ${styles.statusBadgeErr}`
          : styles.statusBadge;
    return (
      <article key={session.id} className={styles.entryRow}>
        <div className={styles.entryMain}>
          <DeviceIcon />
          <div className={styles.entryContent}>
            <div className={styles.entryTitle}>
              <strong>{session.device_name}</strong>
              <span className={badgeClass}>
                {session.status === "active" && (
                  <span className={styles.statusDot} aria-hidden="true" />
                )}
                {statusLabel}
              </span>
            </div>
            <span className={styles.entrySub}>
              {session.platform} {"·"} {session.expires_at}
            </span>
          </div>
        </div>
        {session.status === "active" && (
          <div className={styles.entryRight}>
            <button
              type="button"
              className={`secondary ${styles.revokeBtn}`}
              disabled={busy !== null}
              onClick={() => void revoke(session.id)}
            >
              {busy === session.id
                ? tr("Revoking…")
                : tr("Revoke desktop session")}
            </button>
          </div>
        )}
      </article>
    );
  }

  return (
    <section className={styles.sessionsShell}>
      {loading && (
        <div
          className={styles.entryList}
          role="status"
          aria-label={tr("Loading desktop sessions…")}
        >
          <span className="sr-only">{tr("Loading desktop sessions…")}</span>
          {[0, 1].map((index) => (
            <div
              key={index}
              className={`${styles.entryCard} ${styles.sessionSkeletonRow}`}
              aria-hidden="true"
            >
              <span className={`${styles.skel} ${styles.skelIcon}`} />
              <div className={styles.skelBody}>
                <span className={`${styles.skel} ${styles.skelTitle}`} />
                <span className={`${styles.skel} ${styles.skelMeta}`} />
              </div>
              <span className={`${styles.skel} ${styles.skelBtn}`} />
            </div>
          ))}
        </div>
      )}
      {error && (
        <div className={`${styles.callout} ${styles.calloutErr}`}>
          <p role="alert">
            {tr("Desktop sessions could not be updated. Try again.")}
          </p>
        </div>
      )}
      {!loading && !error && !sessions.length && (
        <div className={styles.callout}>
          <p>{tr("No desktop sessions.")}</p>
        </div>
      )}
      {activeSessions.length > 0 && (
        <div className={styles.entryList}>{activeSessions.map(renderRow)}</div>
      )}
      {pastSessions.length > 0 && (
        <details
          className={styles.historyDetails}
          open={historyOpen || activeSessions.length === 0}
          onToggle={(event) => setHistoryOpen(event.currentTarget.open)}
        >
          <summary data-count={pastSessions.length}>
            {tr("Ended desktop sessions")}
          </summary>
          <div className={styles.entryList}>{pastSessions.map(renderRow)}</div>
        </details>
      )}
    </section>
  );
}
