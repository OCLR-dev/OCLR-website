"use client";
import { useId, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { DifficultyChoice } from "@/lib/difficulty-display";
import styles from "./difficulty-display.module.css";
import { PublicationSwitch } from "./publication-switch";

export function DifficultyControls({
  choice,
  onChange,
  hasFM,
}: {
  choice: DifficultyChoice;
  onChange: (choice: DifficultyChoice) => void;
  hasFM: boolean;
}) {
  const tr = useAppTranslations();
  const bodyId = useId();
  const [mobileOpen, setMobileOpen] = useState(false);
  const activeMod = choice.adjusted ? choice.fm : "";
  return (
    <div
      className={styles.controls}
      data-mobile-open={mobileOpen ? "true" : "false"}
    >
      <button
        type="button"
        className={`secondary ${styles.mobileToggle}`}
        aria-expanded={mobileOpen}
        aria-controls={bodyId}
        onClick={() => setMobileOpen((open) => !open)}
      >
        <span className={styles.mobileToggleLabel}>
          {tr("Enable modded difficulty")}
        </span>
        <span
          className={styles.mobileToggleState}
          data-active={choice.adjusted ? "true" : "false"}
        >
          {choice.adjusted ? (activeMod || "ON") : "OFF"}
        </span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={styles.mobileToggleChevron}
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>
      <div id={bodyId} className={styles.body}>
        <PublicationSwitch
          label={tr("Enable modded difficulty")}
          checked={choice.adjusted}
          onChange={(adjusted) => onChange({ ...choice, adjusted })}
        />
        {hasFM && (
          <div className={styles.fm} role="group" aria-label={tr("FM preview")}>
            <span>{tr("FM preview")}</span>
            <div className={styles.fmOptions}>
              {(["HD", "HR", "EZ"] as const).map((mod) => (
                <button
                  type="button"
                  className="secondary"
                  key={mod}
                  aria-pressed={activeMod === mod}
                  onClick={() =>
                    onChange({ adjusted: true, fm: activeMod === mod ? "" : mod })
                  }
                >
                  {mod}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
