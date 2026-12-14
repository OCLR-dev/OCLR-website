"use client";

import { useMemo } from "react";
import {
  ArchivePoolStage,
  useArchivePoolStageFrames,
} from "./archive-pool-stage";
import cards from "./player-participated-tournaments.module.css";
import stripStyles from "./statistics-filter-strip.module.css";
import { useAppTranslations } from "@/i18n/shared";

export type StatisticsFilterOption = {
  value: string;
  label: string;
  /** Translate this authored-key label in the client component. */
  labelKey?: string;
  artwork?: string[];
  /** Preferred image; if it fails to load, fall back to the artwork list. */
  primaryArtwork?: string;
};

/**
 * Round and team filters share the artwork-card strip from the scores view.
 * The "all" control stays mounted on the left so it slides in when a value is
 * selected, matching the player profile's season strip.
 */
export function StatisticsFilterStrip({
  label,
  allLabel,
  options,
  value,
  onChange,
}: {
  label: string;
  allLabel: string;
  options: StatisticsFilterOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const tr = useAppTranslations();
  const artwork = useMemo(
    () =>
      options.map((option) => ({
        id: option.value,
        artwork: option.primaryArtwork
          ? [option.primaryArtwork, ...(option.artwork ?? [])]
          : (option.artwork ?? []),
        stickToFirst: Boolean(option.primaryArtwork),
      })),
    [options],
  );
  const frames = useArchivePoolStageFrames(artwork);
  if (!options.length) return null;
  const filtered = Boolean(value);
  return (
    <section aria-label={label}>
      <h2 className="sr-only">{label}</h2>
      <ul
        className={`${cards.row} ${stripStyles.row}`}
        data-filtered={filtered || undefined}
      >
        <li
          className={`${cards.allSlot} ${stripStyles.allSlot}`}
          data-open={filtered || undefined}
          aria-hidden={filtered ? undefined : true}
          inert={!filtered}
        >
          <div className={`${cards.allContents} ${stripStyles.allContents}`}>
            <button
              type="button"
              className={`button ${cards.showAll}`}
              onClick={() => onChange("")}
              tabIndex={filtered ? undefined : -1}
            >
              {allLabel}
            </button>
            <span
              aria-hidden="true"
              className={`${cards.divider} ${stripStyles.divider}`}
            />
          </div>
        </li>
        {options.map((option) => (
          <li key={option.value}>
            <ArchivePoolStage
              name={option.labelKey ? tr(option.labelKey) : option.label}
              frame={frames.get(option.value)}
              current={value === option.value}
              labelClassName={stripStyles.label}
              onSelect={() => onChange(option.value)}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
