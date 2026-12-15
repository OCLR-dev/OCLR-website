"use client";
import { useAppTranslations } from "@/i18n/shared";
import authStyles from "@/components/api-auth-pages.module.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  const tr = useAppTranslations();

  return (
    <div className="container page auth-page" role="alert">
      <section className={authStyles.consentShell}>
        <div className={authStyles.consentTop}>
          <h1 className={authStyles.consentTitle}>
            {tr("Something went wrong.")}
          </h1>
          <p className={authStyles.consentSub}>
            {tr("Please try again. If the problem continues, return later.")}
          </p>
        </div>
        <div className={authStyles.consentBody}>
          <div className={authStyles.actions}>
            <button
              type="button"
              className={authStyles.btnFull}
              onClick={reset}
            >
              {tr("Try again")}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
