import { headers } from "next/headers";
import { getAppTranslations } from "@/i18n/server";
import { Action } from "@/components/ui";
import authStyles from "@/components/api-auth-pages.module.css";

export default async function NotFound() {
  const tr = await getAppTranslations();
  const pathname = (await headers()).get("x-oclr-pathname") ?? "";
  // Only numeric osu! IDs have a profile URL; every other 404 keeps the
  // generic page without a misleading external link.
  const osuId = /^\/players\/([1-9]\d*)\/?$/.exec(pathname)?.[1];

  return (
    <div className="container page auth-page">
      <section className={authStyles.consentShell}>
        <div className={authStyles.consentTop}>
          <p className="eyebrow" style={{ margin: 0 }}>
            404
          </p>
          <h1 className={authStyles.consentTitle}>{tr("Off the beat.")}</h1>
          <p className={authStyles.consentSub}>
            {tr("This page could not be found.")}
          </p>
        </div>
        <div className={authStyles.consentBody}>
          {osuId ? (
            <div className={authStyles.actions}>
              <a
                className={`button ${authStyles.btnFull}`}
                href={`https://osu.ppy.sh/users/${osuId}/osu`}
                target="_blank"
                rel="noopener noreferrer"
              >
                {tr("View on osu! ↗")}
              </a>
              <Action href="/" secondary>
                {tr("Back to OCLR")}
              </Action>
            </div>
          ) : (
            <div className={authStyles.actions}>
              <Action href="/">{tr("Back to OCLR")}</Action>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
