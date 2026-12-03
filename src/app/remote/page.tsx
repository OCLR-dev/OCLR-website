import { withFrontendReadRequest } from "@/lib/next-frontend-request";
import { notFound } from "next/navigation";
import { getAppTranslations } from "@/i18n/server";
import { RemoteConnectionForm } from "@/components/remote-development";
import styles from "@/components/api-auth-pages.module.css";
import { remoteMode, remoteConfiguration } from "@/lib/data-source";
import { frontendConnection } from "@/lib/frontend-data";
import { remoteErrorMessage, RemoteDataError } from "@/lib/remote-errors";
import Link from "next/link";

async function RemotePageContent() {
  if (!remoteMode()) notFound();
  const tr = await getAppTranslations();
  const { upstream, local } = remoteConfiguration();
  let state, failure;
  try {
    state = await frontendConnection();
  } catch (error) {
    failure =
      error instanceof RemoteDataError ? error.code : "REMOTE_UNAVAILABLE";
  }
  const connected = Boolean(state?.identity);
  const anonymous = !connected && state?.mode === "anonymous";
  const dotClass = connected
    ? `${styles.bridgeDot} ${styles.bridgeDotOk}`
    : failure
      ? `${styles.bridgeDot} ${styles.bridgeDotErr}`
      : styles.bridgeDot;
  const statusCalloutClass = connected
    ? `${styles.callout} ${styles.calloutOk}`
    : anonymous
      ? styles.callout
      : `${styles.callout} ${styles.calloutWarn}`;

  return (
    <div className="container page auth-page">
      <section className={styles.consentShell}>
        <header className={styles.consentTop}>
          <div className={styles.appBridge} aria-hidden="true">
            <div className={styles.appNode}>{"Local"}</div>
            <div className={styles.bridgeDots}>
              <span className={dotClass} />
              <span className={dotClass} />
              <span className={dotClass} />
            </div>
            <div className={`${styles.appNode} ${styles.appNodeClient}`}>
              {"API"}
            </div>
          </div>
          <h1 className={styles.consentTitle}>
            {tr("Remote frontend development")}
          </h1>
        </header>

        <div className={styles.consentBody}>
          <div className={statusCalloutClass}>
            <p role="status">
              {state?.identity
                ? tr("Connected as {name}", {
                    name: state.identity.user.username,
                  })
                : state?.mode === "anonymous"
                  ? tr("Anonymous public browsing")
                  : remoteErrorMessage(failure ?? "REMOTE_DISCONNECTED", tr)}
            </p>
          </div>

          <div className={styles.kvBox}>
            <div className={styles.kvRow}>
              <span className={styles.kvLabel}>{tr("Backend")}</span>
              <a
                className="text-link"
                href={`${upstream}/developer`}
                target="_blank"
                rel="noreferrer"
              >
                {upstream}
              </a>
            </div>
            <div className={styles.kvRow}>
              <span className={styles.kvLabel}>{tr("Local origin")}</span>
              <code className={styles.monoPill}>{local}</code>
            </div>
            {state?.identity && (
              <>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>{tr("Read scopes")}</span>
                  <span className={styles.kvValue}>
                    {state.identity.access.scopes.join(", ")}
                  </span>
                </div>
                <div className={styles.kvRow}>
                  <span className={styles.kvLabel}>{tr("Expires at")}</span>
                  <time
                    className={styles.kvValue}
                    dateTime={state.identity.access.expiresAt}
                  >
                    {state.identity.access.expiresAt}
                  </time>
                </div>
              </>
            )}
          </div>

          <div className={styles.divider} />

          <RemoteConnectionForm connected={Boolean(state)} />
        </div>
      </section>

      <section className={styles.remoteSupport}>
        <h2>{tr("Supported in this stage")}</h2>
        <p>
          {tr(
            "Public and historical pages, saved staff workspaces, your own applications and appointed captain views use remote saved data. Business commands and provider refreshes are disabled.",
          )}
        </p>
        <div className="actions">
          <Link className="context-link" href="/tournaments">
            {tr("Public tournaments")}
          </Link>
          {state?.identity?.access.scopes.includes(
            "tournaments:private:read",
          ) && (
            <Link className="context-link" href="/admin/tournaments">
              {tr("Internal tournaments")}
            </Link>
          )}
        </div>
      </section>
    </div>
  );
}

export default function RemotePage() {
  return withFrontendReadRequest(() => RemotePageContent());
}
