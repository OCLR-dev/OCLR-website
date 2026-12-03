import { notFound } from "next/navigation";
import { requireBrowserSession } from "@/lib/auth/user";
import { authorizedPage } from "@/lib/auth/page";
import { HttpError } from "@/lib/http";
import { listStreamingTokens, streamingOrigins } from "@/lib/streaming-api";
import { streamingReturnPath } from "@/lib/streaming-connect-model";
import { StreamingConnect } from "@/components/streaming-connect";
import styles from "@/components/api-auth-pages.module.css";
import { getAppTranslations } from "@/i18n/server";
import { streamingOriginAllowed } from "@/lib/streaming-origin-model";

export const metadata = { robots: { index: false, follow: false } };

function OverlayBridge({ tone }: { tone?: "err" }) {
  const dotClass =
    tone === "err"
      ? `${styles.bridgeDot} ${styles.bridgeDotErr}`
      : styles.bridgeDot;
  return (
    <div className={styles.appBridge} aria-hidden="true">
      <div className={styles.appNode}>{"OCLR"}</div>
      <div className={styles.bridgeDots}>
        <span className={dotClass} />
        <span className={dotClass} />
        <span className={dotClass} />
      </div>
      <div className={`${styles.appNode} ${styles.appNodeClient}`}>
        <svg
          className={styles.appNodeSvg}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <polygon points="23 7 16 12 23 17 23 7" />
          <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
        </svg>
      </div>
    </div>
  );
}

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ edition: string }>;
  searchParams: Promise<{
    origin?: string | string[];
    state?: string | string[];
  }>;
}) {
  const { edition } = await params;
  const query = await searchParams;
  const path = streamingReturnPath(
    `/streaming/${edition}/connect?${new URLSearchParams({
      origin: typeof query.origin === "string" ? query.origin : "",
      state: typeof query.state === "string" ? query.state : "",
    })}`,
    null,
  );
  if (!path) notFound();
  const tr = await getAppTranslations();
  if (!streamingOriginAllowed(query.origin as string, streamingOrigins())) {
    return (
      <div className="container page auth-page">
        <section className={styles.consentShell}>
          <header className={styles.consentTop}>
            <OverlayBridge tone="err" />
            <h1 className={styles.consentTitle}>
              {tr("Connect OCLR Overlay")}
            </h1>
          </header>
          <div className={styles.consentBody}>
            <div className={`${styles.callout} ${styles.calloutErr}`}>
              <svg
                className={styles.calloutIcon}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="10" />
                <line x1="15" y1="9" x2="9" y2="15" />
                <line x1="9" y1="9" x2="15" y2="15" />
              </svg>
              <p role="alert">
                {tr(
                  "This console address is not allowed by the website configuration. Ask the website administrator to allow it, or choose an allowed address in your console.",
                )}
              </p>
            </div>
            <div className={styles.kvBox}>
              <div className={styles.kvRow}>
                <span className={styles.kvLabel}>{tr("Local origin")}</span>
                <code className={styles.monoPill}>{query.origin}</code>
              </div>
            </div>
          </div>
          <footer className={styles.consentFoot}>
            <a className={styles.footLink} href={`/streaming/${edition}`}>
              {tr("Streaming API access")}
            </a>
          </footer>
        </section>
      </div>
    );
  }
  let session;
  try {
    session = await requireBrowserSession();
  } catch (error) {
    if (!(error instanceof HttpError) || error.status !== 401) throw error;
    return (
      <div className="container page auth-page">
        <section className={styles.consentShell}>
          <header className={styles.consentTop}>
            <OverlayBridge />
            <h1 className={styles.consentTitle}>
              {tr("Connect OCLR Overlay")}
            </h1>
          </header>
          <div className={styles.consentBody}>
            <p className={styles.consentSub}>
              {tr(
                "Sign in with osu! to connect your streaming console. No token copying is needed.",
              )}
            </p>
            <div className={styles.btnRow}>
              <a
                className={`button ${styles.btnFull}`}
                href={`/auth/osu?streaming_return=${encodeURIComponent(path)}`}
              >
                {tr("Continue with osu!")}
              </a>
            </div>
          </div>
        </section>
      </div>
    );
  }
  return authorizedPage(async () => {
    await listStreamingTokens(session, edition);
    return (
      <div className="container page auth-page">
        <StreamingConnect
          edition={edition}
          origin={query.origin as string}
          state={query.state as string}
        />
      </div>
    );
  });
}
