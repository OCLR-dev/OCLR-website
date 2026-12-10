"use client";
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
  const activeMod = choice.adjusted ? choice.fm : "";
  return (
    <div className={styles.controls}>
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
  );
}
