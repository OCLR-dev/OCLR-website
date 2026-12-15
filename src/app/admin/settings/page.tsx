import { chatIndexStatus } from "@/lib/chat-index-runs";
import { OsuImageSettings } from "@/components/osu-image-settings";
import { imagePoliciesForAdmin } from "@/lib/osu-image-cache";
import { SiteChatPromptForm } from "@/components/site-chat-prompt-form";
import { chatPromptForAdmin } from "@/lib/chat-prompt-settings";
import { SiteAppearanceForm } from "@/components/site-appearance-form";
import { appearanceSwatches } from "@/lib/appearance-swatches";
import { canManageBackups } from "@/lib/admin-backups";
import Link from "@/components/pending-link";
import { appearanceLabel } from "@/i18n/appearance";
import { getAppTranslations } from "@/i18n/server";
import { authorizedPage } from "@/lib/auth/page";
import { requireUser } from "@/lib/auth/user";
import { readSiteAppearance } from "@/lib/preferences";
import { remotePage } from "@/lib/remote-page";
import { siteSettingsForAdmin } from "@/lib/site-settings";
import styles from "@/components/site-settings.module.css";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Site settings") };
}

async function Issue271Page() {
  return authorizedPage(async () => {
    const tr = await getAppTranslations();
    const actor = await requireUser();
    const settings = await siteSettingsForAdmin(actor);
    const chatPrompt = await chatPromptForAdmin(actor);
    const showBackups = await canManageBackups(actor);
    const policies = await imagePoliciesForAdmin(actor);
    const activeAppearance = readSiteAppearance(settings.defaultAppearance);
    const activeSwatch = appearanceSwatches[activeAppearance];
    const showOverview = Boolean(chatPrompt) || policies.length > 0;

    return (
      <div className={styles.settingsPage}>
        <header className={styles.hero}>
          <div className={styles.heroCopy}>
            <p className="eyebrow">{tr("ADMINISTRATION")}</p>
            <h1>{tr("Site settings")}</h1>
            <p className={styles.heroDesc}>
              {tr(
                "Manage default site appearance, Liru chat behavior, and image cache policies.",
              )}
            </p>
          </div>
          {showBackups && (
            <div className={styles.heroActions}>
              <Link
                href="/admin/backups"
                className={`button secondary ${styles.backupLink}`}
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <ellipse cx="12" cy="5" rx="9" ry="3" />
                  <path d="M3 5v14a9 3 0 0 0 18 0V5" />
                  <path d="M3 12a9 3 0 0 0 18 0" />
                </svg>
                {tr("Database backups")}
              </Link>
            </div>
          )}
        </header>

        {showOverview && (
          <nav
            className={styles.overviewStrip}
            aria-label={tr("Settings summary")}
          >
            <a className={styles.metricTile} href="#section-appearance">
              <span className={styles.metricLabel}>
                {tr("Default website appearance")}
              </span>
              <span className={styles.metricValue}>
                <span
                  className={styles.metricDot}
                  style={{ background: activeSwatch.accent }}
                  aria-hidden="true"
                />
                <span className={styles.metricValueText}>
                  {appearanceLabel(activeAppearance, tr)}
                </span>
              </span>
            </a>

            {chatPrompt && (
              <a className={styles.metricTile} href="#section-chat">
                <span className={styles.metricLabel}>
                  {tr("Liru chat settings")}
                </span>
                <span className={styles.metricValue}>
                  <span className={styles.metricValueText}>
                    {tr("{mode} · {tokens} tokens", {
                      mode: chatPrompt.prompt.trim()
                        ? tr("Custom prompt")
                        : tr("Built-in default"),
                      tokens: chatPrompt.maxOutputTokens,
                    })}
                  </span>
                </span>
              </a>
            )}

            {policies.map((policy) => (
              <a
                key={policy.kind}
                className={styles.metricTile}
                href="#section-cache"
              >
                <span className={styles.metricLabel}>
                  {policy.kind === "avatar"
                    ? tr("osu! avatars")
                    : tr("Beatmap backgrounds")}
                </span>
                <span className={styles.metricValue}>
                  <span className={styles.metricValueText}>
                    {tr("{hours} h · {mib} MiB", {
                      hours: policy.ttlHours,
                      mib: policy.capacityMiB,
                    })}
                  </span>
                </span>
              </a>
            ))}
          </nav>
        )}

        <div className={styles.stack}>
          <SiteAppearanceForm
            initialAppearance={settings.defaultAppearance}
            revision={settings.revision}
          />

          {chatPrompt && (
            <SiteChatPromptForm
              initial={chatPrompt}
              initialIndex={await chatIndexStatus(actor)}
            />
          )}

          {policies.length > 0 && (
            <section
              id="section-cache"
              className={styles.panel}
              aria-labelledby="image-cache-heading"
            >
              <header className={styles.panelHeader}>
                <div className={styles.panelHeadingGroup}>
                  <div className={styles.panelIcon} aria-hidden="true">
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                      <circle cx="9" cy="9" r="2" />
                      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                    </svg>
                  </div>
                  <div className={styles.panelHeadingText}>
                    <h2 id="image-cache-heading" className={styles.panelTitle}>
                      {tr("Sitewide image cache")}
                    </h2>
                    <p className={styles.panelSubtitle}>
                      {tr(
                        "After a refresh, each image is fetched again the next time it is displayed.",
                      )}
                    </p>
                  </div>
                </div>
              </header>
              <div className={styles.panelBody}>
                <div className={styles.cacheGrid}>
                  {policies.map((policy) => (
                    <OsuImageSettings key={policy.kind} initial={policy} />
                  ))}
                </div>
              </div>
            </section>
          )}
        </div>
      </div>
    );
  });
}

export default function Page() {
  return remotePage(() => Issue271Page());
}
