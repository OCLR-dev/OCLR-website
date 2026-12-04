import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import Link from "next/link";
import styles from "@/components/role-preview.module.css";
import { getAppTranslations } from "@/i18n/server";
import {
  accountPreviewAction,
  accountPreviewLifetimeMinutes,
} from "@/lib/account-preview-model";
import { canPreviewAccounts } from "@/lib/auth/account-preview";
import { sessionCookie } from "@/lib/auth/config";
import { readSession } from "@/lib/auth/sessions";
import { remoteMode } from "@/lib/data-source";

export const metadata = { robots: { index: false, follow: false } };

export default async function AccountPreviewPage() {
  if (remoteMode() || (await headers()).has("authorization")) notFound();
  const operator = await readSession(
    (await cookies()).get(sessionCookie())?.value,
  );
  if (!operator || !canPreviewAccounts(operator.osuId)) notFound();
  const tr = await getAppTranslations();
  return (
    <div className={`container page ${styles.page} ${styles.accountPage}`}>
      <Link className="context-link" href="/admin">
        <span aria-hidden="true">←</span>
        {tr("Administration overview")}
      </Link>
      <section
        className={`panel ${styles.accountCard}`}
        aria-labelledby="account-preview-heading"
      >
        <header className={styles.accountHeading}>
          <h1 id="account-preview-heading">{tr("Preview a user account")}</h1>
          <p className="muted" id="account-preview-description">
            {tr(
              "View the site as a saved user for up to {minutes} minutes in read-only mode.",
              { minutes: accountPreviewLifetimeMinutes },
            )}
          </p>
        </header>
        <form
          method="post"
          action={accountPreviewAction}
          className={styles.form}
          aria-describedby="account-preview-description"
        >
          <input type="hidden" name="action" value="start" />
          <div className={styles.fields}>
            <label>
              <span>{tr("osu! user ID")}</span>
              <input
                name="osuId"
                inputMode="numeric"
                pattern="[1-9][0-9]{0,15}"
                maxLength={16}
                required
              />
            </label>
          </div>
          <button type="submit">{tr("Start account preview")}</button>
        </form>
      </section>
    </div>
  );
}
