import type { SeasonAppearance } from "./preferences";

/**
 * Accent colours of the registered season themes, mirroring the `--site-accent`
 * each theme declares for the light block and the `[data-theme="dark"]` block.
 * A component cannot reuse the theme variable per element (the selectors need
 * `html[data-appearance="…"]`), so the timeline needs its own copy; the unit
 * test in `tests/unit/season-accent.test.ts` re-reads the shipped stylesheets
 * and fails when the two drift apart.
 */
export type SeasonAccent = { light: string; dark: string };

export const seasonAccents: Record<SeasonAppearance, SeasonAccent> = {
  "nebula-bloom": { light: "#70409c", dark: "#d5b4f5" },
  "chromatic-origins": { light: "#744d8b", dark: "#d5b8ff" },
  "verdant-prelude": { light: "#2d634d", dark: "#9bcfc1" },
  "frost-waltz": { light: "#174a78", dark: "#91d8ef" },
  "azure-brush": { light: "#176ca4", dark: "#9dcced" },
  "prism-overture": { light: "#6943ac", dark: "#d5b8ff" },
  "orbital-pulse": { light: "#b4324c", dark: "#ff8d9a" },
  "graphite-arena": { light: "#796000", dark: "#eacb49" },
  "sakura-circuit": { light: "#a92e62", dark: "#ffa6cf" },
  "glacier-blue": { light: "#1748d5", dark: "#88dfff" },
  "skyline-pop": { light: "#006395", dark: "#83e7ff" },
};

export function seasonAccentPair(
  appearance: SeasonAppearance | null | undefined,
): SeasonAccent | null {
  return appearance ? seasonAccents[appearance] : null;
}

/**
 * Card surface and border colours of the registered season themes, mirroring
 * `--site-raised` (light) / `--site-surface` (dark) and `--site-border`
 * (light & dark) in each shipped season stylesheet. Verified by
 * `tests/unit/season-accent.test.ts`.
 */
export type SeasonCardSurface = {
  light: string;
  dark: string;
  borderLight: string;
  borderDark: string;
};

export const seasonCardSurfaces: Record<SeasonAppearance, SeasonCardSurface> = {
  "nebula-bloom": {
    light: "#f0eaf7",
    dark: "#20192f",
    borderLight: "#ded3e9",
    borderDark: "#49395e",
  },
  "chromatic-origins": {
    light: "#eee8f8",
    dark: "#2c2535",
    borderLight: "#d9d0e7",
    borderDark: "#4d4166",
  },
  "verdant-prelude": {
    light: "#e8f3ed",
    dark: "#1b302a",
    borderLight: "#d4e5db",
    borderDark: "#3e5b4e",
  },
  "frost-waltz": {
    light: "#e5f3fa",
    dark: "#172b39",
    borderLight: "#c9dfe9",
    borderDark: "#345262",
  },
  "azure-brush": {
    light: "#e3eef2",
    dark: "#172e42",
    borderLight: "#c4d5de",
    borderDark: "#38566c",
  },
  "prism-overture": {
    light: "#eee8f8",
    dark: "#26203e",
    borderLight: "#d9d0e7",
    borderDark: "#4d4166",
  },
  "orbital-pulse": {
    light: "#e9eef9",
    dark: "#14213b",
    borderLight: "#ccd6e8",
    borderDark: "#344462",
  },
  "graphite-arena": {
    light: "#e9eceb",
    dark: "#22292f",
    borderLight: "#cdd2d0",
    borderDark: "#485158",
  },
  "sakura-circuit": {
    light: "#fff0f5",
    dark: "#30212b",
    borderLight: "#ecd0db",
    borderDark: "#634352",
  },
  "glacier-blue": {
    light: "#edf5ff",
    dark: "#14223b",
    borderLight: "#ccdced",
    borderDark: "#304869",
  },
  "skyline-pop": {
    light: "#eef7ff",
    dark: "#1b2e50",
    borderLight: "#cbdced",
    borderDark: "#405d83",
  },
};

export function seasonCardSurfacePair(
  appearance: SeasonAppearance | null | undefined,
): SeasonCardSurface | null {
  return appearance ? seasonCardSurfaces[appearance] : null;
}
