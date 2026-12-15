import { remoteMode } from "@/lib/data-source";
import RemotePage from "@/app/remote/page";
import { getAppTranslations } from "@/i18n/server";
import Link from "next/link";
import { redirect } from "next/navigation";
import { authReady } from "@/lib/auth/config";
import { currentUser } from "@/lib/auth/user";
import authStyles from "@/components/api-auth-pages.module.css";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Login with osu!") };
}

export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; loggedOut?: string }>;
}) {
  if (remoteMode()) return <RemotePage />;
  const tr = await getAppTranslations();

  if (await currentUser()) redirect("/dashboard");
  const params = await searchParams;
  return (
    <div className="container page auth-page">
      <section className={authStyles.consentShell}>
        <div className={authStyles.consentTop}>
          <div className={authStyles.appBridge} aria-hidden="true">
            <span className={authStyles.appNode}>OCLR</span>
            <span className={authStyles.bridgeDots}>
              <span className={authStyles.bridgeDot} />
              <span className={authStyles.bridgeDot} />
              <span className={authStyles.bridgeDot} />
            </span>
            <span className={`${authStyles.appNode} ${authStyles.appNodeClient}`}>
              osu!
            </span>
          </div>
          <p className="eyebrow" style={{ margin: 0 }}>
            {tr("YOUR OCLR IDENTITY")}
          </p>
          <h1 className={authStyles.consentTitle}>
            {tr("One account. Your stage.")}
          </h1>
          <p className={authStyles.consentSub}>
            {tr("Sign in securely with your existing osu! account.")}
          </p>
        </div>
        <div className={authStyles.consentBody}>
          {params.error && (
            <p
              role="alert"
              className={`${authStyles.callout} ${authStyles.calloutDanger}`}
            >
              {params.error === "declined"
                ? tr(
                    "You declined osu! authorization. You can try again whenever you are ready.",
                  )
                : tr(
                    "Sign-in could not be completed or the request expired. Please start again.",
                  )}
            </p>
          )}
          {params.loggedOut && (
            <p role="status" className={authStyles.callout}>
              {tr("You have signed out.")}
            </p>
          )}
          <div className={authStyles.kvBox}>
            <div className={authStyles.kvRow}>
              <span className={authStyles.kvKey}>{tr("Login with osu!")}</span>
              <span className={authStyles.kvVal}>{"OAuth 2.0"}</span>
            </div>
          </div>
          <p className="muted small">
            {tr(
              "We use your stable osu! ID and display name to link your applications. Signing in does not register you for a tournament.",
            )}
          </p>
          {authReady() ? (
            <div className={authStyles.actions}>
              <a className={`button ${authStyles.btnFull}`} href="/auth/osu">
                {tr("Continue with osu!")}
              </a>
            </div>
          ) : (
            <p className={authStyles.callout}>
              {tr(
                "osu! sign-in is awaiting secure configuration. Please return later.",
              )}
            </p>
          )}
          <p className="muted small" style={{ textAlign: "center" }}>
            {tr("Read our")}{" "}
            <Link className="text-link" href="/privacy">
              {tr("privacy notice")}
            </Link>{" "}
            {tr("before continuing.")}
          </p>
        </div>
      </section>
    </div>
  );
}
