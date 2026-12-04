"use client";

import { ReadOnlyFields } from "./staff-read-only";
import { appearanceLabel } from "@/i18n/appearance";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import type { SiteAppearanceInput } from "@/lib/admin-operations-write-contracts";
import {
  publicAppearances,
  readSiteAppearance,
  type Appearance,
  type PublicAppearance,
} from "@/lib/preferences";
import { appearanceSwatches } from "@/lib/appearance-swatches";
import styles from "./site-settings.module.css";

export function SiteAppearanceForm({
  initialAppearance,
  revision,
}: {
  initialAppearance: Appearance;
  revision: number;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const [appearance, setAppearance] = useState(
    readSiteAppearance(initialAppearance),
  );
  const [saved, setSaved] = useState({
    appearance: initialAppearance,
    revision,
  });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");

  const dirty = appearance !== saved.appearance;
  const activeSavedAppearance = readSiteAppearance(saved.appearance);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback("");
    setError("");
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          defaultAppearance: appearance,
          expectedRevision: saved.revision,
        } satisfies SiteAppearanceInput),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(tr(body.error));
        return;
      }
      setSaved({ appearance: body.defaultAppearance, revision: body.revision });
      setFeedback(tr("Website appearance saved."));
      router.refresh();
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      id="section-appearance"
      className={styles.panel}
      aria-labelledby="heading-site-appearance"
    >
      <div className={styles.panelHeader}>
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
              <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
              <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
              <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
              <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
              <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
            </svg>
          </div>
          <div className={styles.panelHeadingText}>
            <h2 id="heading-site-appearance" className={styles.panelTitle}>
              {tr("Default website appearance")}
            </h2>
            <p className={styles.panelSubtitle}>
              {tr(
                "Only cross-season public designs are available here; season themes are set inside each edition.",
              )}
            </p>
          </div>
        </div>
        <div className={styles.panelHeaderMeta}>
          <span className={styles.statusChip} data-dirty={dirty}>
            {dirty ? (
              <>
                <span className={styles.statusDot} aria-hidden="true" />
                {tr("Unsaved changes")}
              </>
            ) : (
              tr("Active: {name}", {
                name: appearanceLabel(activeSavedAppearance, tr),
              })
            )}
          </span>
        </div>
      </div>

      <ReadOnlyFields>
        <form onSubmit={save} aria-busy={busy}>
          <fieldset className={styles.bareFieldset} disabled={busy}>
            <legend className="sr-only">
              {tr("Default website appearance")}
            </legend>

            <div className={styles.panelBody}>
              <div
                className={styles.swatchGrid}
                role="group"
                aria-label={tr("Public design presets")}
              >
                {publicAppearances.map((value) => {
                  const swatch = appearanceSwatches[value];
                  const selected = appearance === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      className={styles.swatchCard}
                      aria-pressed={selected}
                      onClick={() => setAppearance(value)}
                    >
                      <span
                        className={styles.swatchPreview}
                        style={{ background: swatch.bg }}
                        aria-hidden="true"
                      >
                        <span className={styles.swatchPreviewTop}>
                          <span
                            className={styles.swatchBar}
                            style={{ background: swatch.accent }}
                          />
                          <span
                            className={styles.swatchPill}
                            style={{ background: swatch.chip1 }}
                          />
                        </span>
                        <span className={styles.swatchPreviewBottom}>
                          <span
                            className={styles.swatchChip}
                            style={{ background: swatch.chip1 }}
                          />
                          <span
                            className={styles.swatchChip}
                            style={{ background: swatch.chip2 }}
                          />
                        </span>
                      </span>
                      <span className={styles.swatchMeta}>
                        <span className={styles.swatchName}>
                          {appearanceLabel(value, tr)}
                        </span>
                        <span className={styles.swatchCheck} aria-hidden="true">
                          {"✓"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className={styles.appearanceControlRow}>
                <label className={styles.field}>
                  <span className={styles.fieldLabel}>{tr("Design")}</span>
                  <select
                    className={styles.selectInput}
                    aria-label={tr("Design")}
                    value={appearance}
                    onChange={(event) =>
                      setAppearance(event.target.value as PublicAppearance)
                    }
                  >
                    {publicAppearances.map((value) => (
                      <option key={value} value={value}>
                        {appearanceLabel(value, tr)}
                      </option>
                    ))}
                  </select>
                </label>

                <p className={styles.infoNote}>
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <path d="M12 16v-4" />
                    <path d="M12 8h.01" />
                  </svg>
                  <span>
                    {tr(
                      "Priority order: visitor choice → current edition default → site default.",
                    )}
                  </span>
                </p>
              </div>
            </div>

            <div className={styles.panelFooter}>
              <div className={styles.feedbackSlot}>
                {feedback ? (
                  <p role="status" className={styles.noticeSuccess}>
                    {feedback}
                  </p>
                ) : error ? (
                  <div role="alert" className={styles.noticeError}>
                    <p>{error}</p>
                    <button
                      type="button"
                      className="secondary"
                      onClick={() => window.location.reload()}
                    >
                      {tr("Refresh")}
                    </button>
                  </div>
                ) : (
                  <p className={styles.footerHint}>
                    {tr(
                      "Select a different design and save to update the sitewide default.",
                    )}
                  </p>
                )}
              </div>

              <button
                type="submit"
                className={styles.primaryBtn}
                disabled={busy || !dirty}
              >
                {busy ? tr("Saving…") : tr("Save")}
              </button>
            </div>
          </fieldset>
        </form>
      </ReadOnlyFields>
    </section>
  );
}
