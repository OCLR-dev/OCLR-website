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

export function ApiAccessHistory({
  now,
  confirmedAt,
  state,
  permissionNotice,
  entries,
  emptyMessage,
  expiryText,
  pending,
  activeAction,
  onRevoke,
}: {
  now: number;
  confirmedAt: number;
  state: AccessState;
  permissionNotice: string;
  entries: HistoryEntry[];
  emptyMessage: string;
  expiryText: (date: string) => string;
  pending: boolean;
  activeAction: string | null;
  onRevoke: (id: string) => void;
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
    const status = entry.revokedAt
      ? tr("Revoked")
      : closed
        ? tr("Expired")
        : blocked || expiry.getTime() <= now
          ? tr("Unconfirmed")
          : null;
    return { entry, closed, status, expiry };
  });
  const current = recentEntries.filter(({ closed }) => !closed);
  const history = recentEntries.filter(({ closed }) => closed);

  function renderEntries(items: typeof recentEntries) {
    return (
      <ul className={styles.list}>
        {items.map(({ entry, status, expiry }) => (
          <li key={entry.id}>
            <div className={styles.identity}>
              <strong>{entry.title}</strong>
              <span>{entry.scopeText}</span>
            </div>
            <time dateTime={entry.expiresAt}>
              {expiryText(formatter.format(expiry))}
            </time>
            <div className={styles.action}>
              {status ? (
                <span>{status}</span>
              ) : (
                <button
                  type="button"
                  className="secondary"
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
      {current.length > 0 && renderEntries(current)}
      {history.length > 0 && (
        <details className={styles.archive}>
          <summary>{tr("API access history")}</summary>
          {renderEntries(history)}
        </details>
      )}
      {!recentEntries.length && <p className={styles.empty}>{emptyMessage}</p>}
    </section>
  );
}
