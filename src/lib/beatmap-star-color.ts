/**
 * Official osu! star-rating colour scale.
 *
 * Mirrors the scale used by the osu! website and the reference beatmap card:
 * star ratings are bucketed to one decimal, then the colour is interpolated
 * between fixed stops in gamma space.
 */
import { contrastInk } from "./color-contrast";

const GAMMA = 2.2;

const STOPS: readonly (readonly [number, number, number, number])[] = [
  [0.1, 66, 144, 251],
  [1.25, 79, 192, 255],
  [2, 79, 255, 213],
  [2.5, 124, 255, 79],
  [3.3, 246, 240, 92],
  [4.2, 255, 104, 104],
  [4.9, 255, 78, 111],
  [5.8, 198, 69, 184],
  [6.7, 101, 99, 222],
  [7.7, 24, 21, 142],
  [9, 0, 0, 0],
];

const UNKNOWN = "#aaaaaa";

function channel(value: number) {
  return Math.round(value).toString(16).padStart(2, "0");
}

/**
 * Background colour for a star rating. Missing or invalid ratings fall back to
 * a neutral grey so the card keeps a stable layout.
 */
export function starColor(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) return UNKNOWN;
  const index = Math.round(value * 10);
  if (index < 1) return UNKNOWN;
  if (index >= 90) return "#000000";

  const star = index / 10;
  // The scale ends at the 9-star stop, so every lower rating has an upper
  // stop to interpolate towards.
  const upper = STOPS.findIndex(([stop]) => star < stop);
  if (upper < 1) return "#000000";

  const [bottom, r0, g0, b0] = STOPS[upper - 1];
  const [top, r1, g1, b1] = STOPS[upper];
  const ratio = (star - bottom) / (top - bottom);
  const mix = (c0: number, c1: number) =>
    channel(
      Math.pow(
        (1 - ratio) * Math.pow(c0, GAMMA) + ratio * Math.pow(c1, GAMMA),
        1 / GAMMA,
      ),
    );

  return `#${mix(r0, r1)}${mix(g0, g1)}${mix(b0, b1)}`;
}

const REVIEW_LIGHT_STOPS: readonly (readonly [
  number,
  number,
  number,
  number,
])[] = [
  [1, 185, 28, 60],
  [2, 181, 56, 10],
  [3, 146, 84, 6],
  [4, 21, 115, 56],
  [5, 13, 107, 99],
];

const REVIEW_DARK_STOPS: readonly (readonly [
  number,
  number,
  number,
  number,
])[] = [
  [1, 251, 113, 133],
  [2, 251, 146, 60],
  [3, 250, 204, 21],
  [4, 74, 222, 128],
  [5, 45, 212, 191],
];

function interpolateLinearStops(
  stops: readonly (readonly [number, number, number, number])[],
  value: number,
) {
  const clamped = Math.min(5, Math.max(1, value));
  const lower = Math.min(stops.length - 2, Math.floor(clamped) - 1);
  const [bottom, r0, g0, b0] = stops[lower];
  const [top, r1, g1, b1] = stops[lower + 1];
  const ratio = (clamped - bottom) / (top - bottom);
  const mix = (c0: number, c1: number) => channel(c0 + (c1 - c0) * ratio);
  return `#${mix(r0, r1)}${mix(g0, g1)}${mix(b0, b1)}`;
}

/**
 * Dual-theme colour pair for a 1–5 review rating, tuned for readable contrast
 * on tinted rating pills in both light and dark themes.
 */
export function reviewRatingPalette(value: number | null | undefined) {
  if (value == null || !Number.isFinite(value)) {
    return { light: "#5b5470", dark: "#b8add0" };
  }
  return {
    light: interpolateLinearStops(REVIEW_LIGHT_STOPS, value),
    dark: interpolateLinearStops(REVIEW_DARK_STOPS, value),
  };
}

/** Light-theme review rating colour for a 1–5 review score. */
export function reviewRatingColor(value: number | null | undefined) {
  return reviewRatingPalette(value).light;
}

/** CSS custom properties exposing the dual-theme review rating colour pair. */
export function reviewRatingVars(value: number | null | undefined) {
  const { light, dark } = reviewRatingPalette(value);
  return {
    "--review-rating-light": light,
    "--review-rating-dark": dark,
  } as Record<"--review-rating-light" | "--review-rating-dark", string>;
}

/** Text colour that stays readable on top of {@link starColor}. */
export function starInk(value: number | null | undefined) {
  return contrastInk(starColor(value));
}
