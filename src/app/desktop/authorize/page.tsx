import { Avatar } from "@/components/avatar";
import styles from "@/components/api-auth-pages.module.css";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { currentUser } from "@/lib/auth/user";
import { DesktopError, getDesktopAuthorization } from "@/lib/desktop-auth";
import { notFound } from "next/navigation";
import { z } from "zod";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Authorize oclr-irc"),
    robots: { index: false, follow: false },
  };
}

function DesktopBridge({ tone }: { tone?: "err" }) {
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
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </svg>
      </div>
    </div>
  );
}

export default async function DesktopAuthorize({
  searchParams,
}: {
  searchParams: Promise<{ request_id?: string | string[] }>;
}) {
  const tr = await getAppTranslations();
  const { request_id: requestId } = await searchParams;
  if (typeof requestId !== "string" || !z.uuid().safeParse(requestId).success)
    notFound();
  const actor = await currentUser();
  if (!actor)
    return (
      <div className="container page auth-page">
        <section className={styles.consentShell}>
          <header className={styles.consentTop}>
            <DesktopBridge />
            <h1 className={styles.consentTitle}>{tr("Authorize oclr-irc")}</h1>
          </header>
          <div className={styles.consentBody}>
            <p className={styles.consentSub}>
              {tr(
                "Sign in with osu! to review this desktop authorization request.",
              )}
            </p>
            <div className={styles.btnRow}>
              <a
                className={`button ${styles.btnFull}`}
                href={`/auth/osu?desktop_request=${encodeURIComponent(requestId)}`}
              >
                {tr("Continue with osu!")}
              </a>
            </div>
          </div>
        </section>
      </div>
    );
  return authorizedPage(async () => {
    let request;
    try {
      request = await getDesktopAuthorization(actor, requestId);
    } catch (error) {
      if (error instanceof DesktopError && [409, 410].includes(error.status))
        return (
          <div className="container page auth-page">
            <section className={styles.consentShell}>
              <header className={styles.consentTop}>
                <DesktopBridge tone="err" />
                <h1 className={styles.consentTitle}>
                  {tr("Authorize oclr-irc")}
                </h1>
              </header>
              <div className={styles.consentBody}>
                <div className={`${styles.callout} ${styles.calloutWarn}`}>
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
                    <line x1="12" y1="8" x2="12" y2="12" />
                    <line x1="12" y1="16" x2="12.01" y2="16" />
                  </svg>
                  <p>
                    {tr(
                      "This desktop authorization request expired or was already handled. Start again in oclr-irc.",
                    )}
                  </p>
                </div>
              </div>
              <footer className={styles.consentFoot}>
                <a className={styles.footLink} href="/desktop/sessions">
                  {tr("Manage desktop sessions")}
                </a>
              </footer>
            </section>
          </div>
        );
      throw error;
    }
    const scopeLabels: Record<string, string> = {
      "referee:fixtures:read": tr("Read matches assigned to you"),
      "referee:context:read": tr("Read the rules and mappool for your matches"),
      "referee:panel:read": tr("Read your referee workspace and records"),
      "referee:relay": tr(
        "Sync local IRC room activity and execute commands queued from the referee page",
      ),
    };
    return (
      <div className="container page auth-page">
        <section className={styles.consentShell}>
          <header className={styles.consentTop}>
            <DesktopBridge />
            <h1 className={styles.consentTitle}>{tr("Authorize oclr-irc")}</h1>
            <p className={styles.consentSub}>
              {tr("Check that this code matches the one in your desktop app.")}
            </p>
            <div className={styles.actorChip}>
              <span className={styles.actorAvatar}>
                <Avatar osuId={actor.osuId} username={actor.username} />
              </span>
              <strong className={styles.actorName}>{actor.username}</strong>
              <span className={styles.actorId}>{`#${actor.osuId}`}</span>
            </div>
          </header>

          <div className={styles.consentBody}>
            <div className={styles.verifyCodeBox}>
              <strong className={styles.verifyCodeVal}>
                {request.verificationCode}
              </strong>
              <div className={styles.verifyCodeMeta}>
                <span>{request.deviceName}</span>
                <span aria-hidden="true">{"·"}</span>
                <span>
                  {tr("Authorization expires at {value0}", {
                    value0: request.expiresAt,
                  })}
                </span>
              </div>
            </div>

            <div className={styles.permBlock}>
              <ul className={styles.permList}>
                {request.scopes.map((scope) => (
                  <li key={scope}>
                    <span className={styles.permIcon} aria-hidden="true">
                      <svg
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <polyline points="20 6 9 17 4 12" />
                      </svg>
                    </span>
                    <span>{scopeLabels[scope] ?? scope}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className={styles.callout}>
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
                <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
              </svg>
              <div className={styles.calloutBody}>
                <p>
                  {tr(
                    "The desktop session lasts up to 12 hours. Website sign-out does not revoke it; disconnect the desktop app to revoke its session.",
                  )}
                </p>
                <p>
                  {tr(
                    "Your osu! IRC password stays on your computer. This authorization does not publish match results.",
                  )}
                </p>
              </div>
            </div>

            <form
              method="post"
              action="/api/desktop/v1/auth/decision"
              className={`${styles.btnRow} ${styles.btnRowSplit}`}
            >
              <input type="hidden" name="request_id" value={request.id} />
              <button type="submit" name="decision" value="approve">
                {tr("Authorize desktop app")}
              </button>
              <button
                type="submit"
                className="secondary"
                name="decision"
                value="deny"
              >
                {tr("Deny")}
              </button>
            </form>
          </div>

          <footer className={styles.consentFoot}>
            <a className={styles.footLink} href="/desktop/sessions">
              {tr("Manage desktop sessions")}
            </a>
          </footer>
        </section>
      </div>
    );
  });
}
