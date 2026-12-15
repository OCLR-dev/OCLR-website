"use client";

import Image from "next/image";
import { useState } from "react";
import { splitGraphemes } from "unicode-segmenter/grapheme";
import { useAppTranslations } from "@/i18n/shared";
import stripStyles from "./statistics-filter-strip.module.css";

export type StatisticsFilterOption = {
  value: string;
  label: string;
  /** Translate this authored-key label in the client component. */
  labelKey?: string;
  artwork?: string[];
  /** Preferred image; if it fails to load, fall back to the artwork list. */
  primaryArtwork?: string;
};

function chipMonogram(label: string) {
  const [first = ""] = splitGraphemes(label.trim());
  return first.toLocaleUpperCase();
}

function FilterChipAvatar({
  label,
  sources,
}: {
  label: string;
  sources: string[];
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const src = sources.find((url) => url && !failed.includes(url));
  return (
    <span className={stripStyles.avatar} aria-hidden="true">
      {src ? (
        <Image
          key={src}
          src={src}
          width={20}
          height={20}
          unoptimized
          alt=""
          className={stripStyles.avatarImg}
          onError={() => setFailed((urls) => [...urls, src])}
        />
      ) : (
        <span className={stripStyles.avatarFallback}>{chipMonogram(label)}</span>
      )}
    </span>
  );
}

/**
 * Compact single-row filter chip strip with optional team mini-avatars and an
 * inline expand/collapse toggle when many options are present.
 */
export function StatisticsFilterStrip({
  label,
  allLabel,
  options,
  value,
  onChange,
  showAvatars = false,
  expandable = false,
}: {
  label: string;
  allLabel: string;
  options: StatisticsFilterOption[];
  value: string;
  onChange: (value: string) => void;
  showAvatars?: boolean;
  expandable?: boolean;
}) {
  const tr = useAppTranslations();
  const [expanded, setExpanded] = useState(false);

  if (!options.length) return null;
  const filtered = Boolean(value);
  const canExpand = expandable && options.length > 5;

  return (
    <section className={stripStyles.stripRow} aria-label={label}>
      <h2 className="sr-only">{label}</h2>
      <span className={stripStyles.stripLabel} aria-hidden="true">
        {label}
      </span>
      <div className={stripStyles.stripBar}>
        <ul
          className={`${stripStyles.list}${expanded ? ` ${stripStyles.expanded}` : ""}`}
          data-filtered={filtered || undefined}
          data-expanded={expanded || undefined}
        >
          <li>
            <button
              type="button"
              className={stripStyles.chip}
              aria-pressed={!value}
              onClick={() => onChange("")}
            >
              <span className={stripStyles.chipLabel}>{allLabel}</span>
            </button>
          </li>
          {options.map((option) => {
            const displayLabel = option.labelKey
              ? tr(option.labelKey)
              : option.label;
            const current = value === option.value;
            const sources = option.primaryArtwork
              ? [option.primaryArtwork, ...(option.artwork ?? [])]
              : (option.artwork ?? []);
            return (
              <li key={option.value}>
                <button
                  type="button"
                  className={`${stripStyles.chip}${showAvatars ? ` ${stripStyles.chipWithAvatar}` : ""}${filtered && !current ? ` ${stripStyles.chipDimmed}` : ""}`}
                  aria-pressed={current}
                  onClick={() => onChange(current ? "" : option.value)}
                >
                  {showAvatars && (
                    <FilterChipAvatar label={displayLabel} sources={sources} />
                  )}
                  <span className={stripStyles.chipLabel}>{displayLabel}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {canExpand && (
          <button
            type="button"
            className={stripStyles.expandBtn}
            aria-expanded={expanded}
            onClick={() => setExpanded((open) => !open)}
          >
            {expanded
              ? tr("Collapse")
              : tr("Expand all ({count})", { count: options.length })}
          </button>
        )}
      </div>
    </section>
  );
}
