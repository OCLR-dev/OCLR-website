"use client";
import { useAppTranslations } from "@/i18n/shared";
import { classColorVars, type PlayerClass } from "@/lib/player-class";
import type { PlayerRating } from "@/lib/yumu-rating";
import { playerClassLabels } from "@/lib/player-class-labels";
import styles from "./player-class.module.css";

const indexRows: readonly {
  key: "eraIndex" | "draIndex" | "rwsIndex";
  label: string;
}[] = [
  { key: "eraIndex", label: "ERA" },
  { key: "draIndex", label: "DRA" },
  { key: "rwsIndex", label: "RWS" },
];

export function PlayerClassBadge({
  classification,
  indices,
  showNotes = true,
}: {
  classification: PlayerClass | null;
  indices?: PlayerRating;
  showNotes?: boolean;
}) {
  const tr = useAppTranslations();
  const names = playerClassLabels(tr);
  if (!classification)
    return <span className="small">{tr("Insufficient comparison data")}</span>;
  const label = (
    <>
      <span>{names[classification.code]}</span>
      <span className={styles.categoryCode}>{classification.category}</span>
    </>
  );
  const color = classColorVars(classification.category);
  // The unrated class has no indices or comparison population to explain.
  const unrated = classification.category === "UN";
  if (!showNotes)
    return (
      <span
        className={`${styles.badge} ${styles.static}`}
        data-category={classification.category}
        style={color}
      >
        {label}
      </span>
    );
  return (
    <details className={styles.evaluation}>
      <summary
        className={styles.badge}
        data-category={classification.category}
        style={color}
      >
        {label}
      </summary>
      <div className={styles.explanation}>
        <p className={styles.explanationTitle}>
          {names[classification.category]} · {classification.code}
        </p>
        <p className={styles.explanationNote}>
          {unrated
            ? tr(
                "There are not enough recorded appearances or comparable players to calculate a relative evaluation class.",
              )
            : tr(
                "Relative ERA, DRA and RWS ranks determine this category. Lower rank indices are better; equal values share a midrank.",
              )}
        </p>
        {indices && !unrated && (
          <div className={styles.percentileList}>
            {indexRows.map(({ key, label: metric }) => {
              const raw = indices[key];
              const pct =
                raw === null
                  ? null
                  : Math.max(0, Math.min(100, Math.round((1 - raw) * 100)));
              const topPct =
                raw === null ? null : Math.max(1, Math.round(raw * 100));
              return (
                <div key={key} className={styles.percentileRow}>
                  <span>{metric}</span>
                  <div className={styles.percentileTrack} aria-hidden="true">
                    {pct !== null && (
                      <span
                        className={styles.percentileFill}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    )}
                  </div>
                  <strong>
                    {topPct === null
                      ? "—"
                      : tr("Top {value0}%", { value0: topPct })}
                  </strong>
                </div>
              );
            })}
          </div>
        )}
        <p className={styles.policyMeta}>{classification.policy}</p>
      </div>
    </details>
  );
}
