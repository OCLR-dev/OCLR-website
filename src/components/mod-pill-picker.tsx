"use client";

import { useAppTranslations } from "@/i18n/shared";
import {
  FM_MOD_OPTIONS,
  REVIEW_MOD_OPTIONS,
  sortModCodes,
  toggleFmModSelection,
  toggleModSelection,
  type ReviewModCode,
} from "@/lib/match-review-auto";
import styles from "./match-review.module.css";

const COMPACT_MODS: readonly ReviewModCode[] = [
  "NM",
  "HD",
  "HR",
  "EZ",
  "DT",
  "HT",
  "NF",
  "FL",
];

export function ModPillPicker({
  mods,
  onChange,
  disabled = false,
  compact = false,
  variant = "full",
  ariaLabel,
  onReset,
}: {
  mods: readonly string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  compact?: boolean;
  variant?: "full" | "fm";
  ariaLabel?: string;
  onReset?: () => void;
}) {
  const tr = useAppTranslations();
  const isFmVariant = variant === "fm";
  const options: readonly ReviewModCode[] = isFmVariant
    ? FM_MOD_OPTIONS
    : compact
      ? COMPACT_MODS
      : REVIEW_MOD_OPTIONS;
  const active = sortModCodes(mods).filter(
    (m) => m !== "NM" && (!isFmVariant || m !== "NF"),
  );
  const isBaseOnly = active.length === 0;

  return (
    <div
      className={styles.modPicker}
      role="group"
      aria-label={ariaLabel ?? tr("Select mods")}
      data-compact={compact ? "true" : undefined}
    >
      {options.map((code) => {
        const pressed = isFmVariant
          ? code === "NF"
            ? isBaseOnly
            : active.includes(code)
          : code === "NM"
            ? isBaseOnly
            : active.includes(code);
        return (
          <button
            key={code}
            type="button"
            className={`secondary ${styles.modPillBtn}`}
            data-mod-code={code}
            aria-pressed={pressed}
            disabled={disabled}
            onClick={() =>
              onChange(
                isFmVariant
                  ? toggleFmModSelection(sortModCodes(mods), code)
                  : toggleModSelection(active, code),
              )
            }
          >
            {code}
          </button>
        );
      })}
      {onReset && (
        <button
          type="button"
          className={`secondary ${styles.modResetBtn}`}
          disabled={disabled}
          onClick={onReset}
          title={tr("Reset to MP auto-detected mods")}
        >
          {tr("Reset")}
        </button>
      )}
    </div>
  );
}
