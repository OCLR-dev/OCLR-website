import type { CSSProperties } from "react";
import { contrastInk } from "@/lib/color-contrast";
import { seasonAppearanceFor, seasonNumber } from "@/lib/player-timeline";
import { seasonAccentPair } from "@/lib/season-accent";
import styles from "./season-badge.module.css";

/** Fallback accent for a season without a registered theme. */
const FALLBACK_LIGHT = "#6b3fd1";
const FALLBACK_DARK = "#cab0ff";

/**
 * `S10`-style season marker using the theme colour registered for that season.
 * The light/dark accent pair mirrors the season stylesheet, so the pill follows
 * the active site theme while keeping readable ink on either accent.
 */
export function SeasonBadge({ season }: { season: string }) {
  const number = seasonNumber(season);
  if (number === null) return null;
  const accent = seasonAccentPair(seasonAppearanceFor(season));
  const light = accent?.light ?? FALLBACK_LIGHT;
  const dark = accent?.dark ?? FALLBACK_DARK;
  return (
    <span
      className={styles.badge}
      title={`Season ${number}`}
      style={
        {
          "--season-badge-bg-light": light,
          "--season-badge-bg-dark": dark,
          "--season-badge-ink-light": contrastInk(light),
          "--season-badge-ink-dark": contrastInk(dark),
        } as CSSProperties
      }
    >
      S{number}
    </span>
  );
}
