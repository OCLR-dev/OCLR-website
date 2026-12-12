import type { FormEventHandler, ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { CopyTokenButton } from "./copy-token-button";
import authStyles from "./api-auth-pages.module.css";
import styles from "./api-access-form.module.css";

export function ApiAccessForm({
  backend,
  editionSlug,
  description,
  onSubmit,
  children,
}: {
  backend: string;
  editionSlug?: string;
  description: ReactNode;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
}) {
  const tr = useAppTranslations();
  return (
    <section className={styles.create} aria-labelledby="developer-create">
      <header className={styles.heading}>
        <h2 id="developer-create">{tr("Create read-only access")}</h2>
        <a className="context-link" href="/api/v1/openapi.json">
          {tr("View API specification")}
        </a>
      </header>
      <div className={styles.backend}>
        <strong>{tr("Backend")}</strong>
        <code className={styles.backendUrl}>{backend}</code>
        {editionSlug && <span className="badge">{editionSlug}</span>}
      </div>
      <div className={styles.description}>
        <p>
          {tr(
            "This token can only read data, even if your account has other roles.",
          )}
        </p>
        {description}
      </div>
      <form className={styles.form} onSubmit={onSubmit}>
        {children}
      </form>
    </section>
  );
}

export function ApiAccessFeedback({
  error,
  token,
  onHide,
}: {
  error: string;
  token: string | undefined;
  onHide: () => void;
}) {
  const tr = useAppTranslations();
  return (
    <>
      {error && (
        <p className="notice error-text" role="alert">
          {tr(error)}
        </p>
      )}
      {token && (
        <section
          className={authStyles.tokenIssued}
          role="status"
          aria-labelledby="developer-issued"
        >
          <div className={authStyles.tokenIssuedHead}>
            <h2 id="developer-issued">{tr("Copy your token now")}</h2>
          </div>
          <p className={authStyles.tokenIssuedDesc}>
            {tr(
              "It is shown only once. Keep it private and out of source code, URLs and screenshots.",
            )}
          </p>
          <label className="field">
            {tr("New API token")}
            <textarea
              readOnly
              value={token}
              rows={2}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <div className={authStyles.tokenActions}>
            <CopyTokenButton value={token} />
            <button type="button" className="secondary" onClick={onHide}>
              {tr("Hide token")}
            </button>
          </div>
        </section>
      )}
    </>
  );
}
