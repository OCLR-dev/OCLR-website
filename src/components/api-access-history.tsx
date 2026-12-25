import { useAppTranslations } from "@/i18n/shared";
import type { AccessState } from "./use-api-access-history";
import styles from "./api-access-history.module.css";

type HistoryEntry = {
  id: string;
  title: string;
  scopeText: string;
  expiresAt: string;
  revokedAt: string | null;
};

type EntryStatusTone = "revoked" | "expired" | "unconfirmed" | null;

function KeyIcon() {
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
        <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
      </svg>
    </span>
  );
}

export function ApiAccessHistory({
  now,
  confirmedAt,
  state,
  permissionNotice,
  entries,
  historyLoaded,
  expiryText,
  pending,
  activeAction,
  onRevoke,
  onHistoryToggle,
}: {
  now: number;
  confirmedAt: number;
  state: AccessState;
  permissionNotice: string;
  entries: HistoryEntry[];
  historyLoaded: boolean;
  expiryText: (date: string) => string;
  pending: boolean;
  activeAction: string | null;
  onRevoke: (id: string) => void;
  onHistoryToggle: (open: boolean) => void;
}) {
  const tr = useAppTranslations();
  const blocked = state === "signed-out" || state === "forbidden";
  const notice =
    state === "signed-out"
      ? tr("Sign in with osu! to continue.")
      : state === "forbidden"
        ? permissionNotice
        : state === "stale"
          ? tr(
              "Could not refresh token status. Showing the last available information.",
            )
          : null;
  const formatter = new Intl.DateTimeFormat(tr.locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  });
  const recentEntries = entries.slice(0, 50).map((entry) => {
    const expiry = new Date(entry.expiresAt);
    const closed = Boolean(entry.revokedAt) || expiry.getTime() <= confirmedAt;
    const tone: EntryStatusTone = entry.revokedAt
      ? "revoked"
      : closed
        ? "expired"
        : blocked || expiry.getTime() <= now
          ? "unconfirmed"
          : null;
    const status =
      tone === "revoked"
        ? tr("Revoked")
        : tone === "expired"
          ? tr("Expired")
          : tone === "unconfirmed"
            ? tr("Unconfirmed")
            : null;
    return { entry, closed, status, tone, expiry };
  });
  const current = recentEntries.filter(({ closed }) => !closed);
  const history = recentEntries.filter(({ closed }) => closed);

  function statusClass(tone: EntryStatusTone) {
    if (tone === "revoked") return `${styles.statusBadge} ${styles.statusErr}`;
    if (tone === "unconfirmed")
      return `${styles.statusBadge} ${styles.statusWarn}`;
    return styles.statusBadge;
  }

  function renderEntries(items: typeof recentEntries) {
    return (
      <ul className={styles.list}>
        {items.map(({ entry, status, tone, expiry }) => (
          <li key={entry.id}>
            <div className={styles.identityWrap}>
              <KeyIcon />
              <div className={styles.identity}>
                <strong>{entry.title}</strong>
                <span>{entry.scopeText}</span>
              </div>
            </div>
            <time dateTime={entry.expiresAt}>
              {expiryText(formatter.format(expiry))}
            </time>
            <div className={styles.action}>
              {status ? (
                <span className={statusClass(tone)}>{status}</span>
              ) : (
                <button
                  type="button"
                  className={`secondary ${styles.revokeBtn}`}
                  disabled={pending}
                  aria-busy={pending && activeAction === entry.id}
                  onClick={() => onRevoke(entry.id)}
                >
                  {tr("Revoke token")}
                </button>
              )}
            </div>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <section className={styles.history} aria-labelledby="developer-existing">
      <h2 id="developer-existing">{tr("Your API access")}</h2>
      <p className={styles.hint}>
        {tr("Up to 50 recent entries are shown. Times are in UTC.")}
      </p>
      {notice && (
        <p className="notice" role="status">
          {notice}
        </p>
      )}
      {current.length ? (
        renderEntries(current)
      ) : state === "ready" ? (
        <p className={styles.empty}>{tr("No active API access.")}</p>
      ) : null}
      <details
        className={styles.archive}
        onToggle={(event) => onHistoryToggle(event.currentTarget.open)}
      >
        <summary>{tr("API access history")}</summary>
        {!blocked &&
          (historyLoaded ? (
            history.length ? (
              renderEntries(history)
            ) : (
              <p className={styles.archiveMessage}>
                {tr("No API access history.")}
              </p>
            )
          ) : state === "ready" ? (
            <div role="status" aria-label={tr("Loading…")}>
              <span className="sr-only">{tr("Loading…")}</span>
              <ul className={styles.list} aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <li key={index} className={styles.skeletonRow}>
                    <div className={styles.identityWrap}>
                      <span
                        className={`${styles.skel} ${styles.skelIcon}`}
                      />
                      <div className={styles.identity}>
                        <span
                          className={`${styles.skel} ${styles.skelTitle}`}
                        />
                        <span
                          className={`${styles.skel} ${styles.skelScope}`}
                        />
                      </div>
                    </div>
                    <span className={`${styles.skel} ${styles.skelTime}`} />
                    <div className={styles.action}>
                      <span
                        className={`${styles.skel} ${styles.skelBadge}`}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null)}
      </details>
    </section>
  );
}
