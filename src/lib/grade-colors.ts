import { colorArray, type ColorGroup } from "./color-palette";
import type { StandoutGrade } from "./match-standouts-model";

/** Grade colour groups shared by the per-map score chips and match tallies. */
export const gradeColors: Record<StandoutGrade, ColorGroup> = {
  SSH: colorArray.white,
  SS: colorArray.light_yellow,
  SH: colorArray.gray,
  S: colorArray.amber,
  A: colorArray.green,
  B: colorArray.blue,
  C: colorArray.purple,
  D: colorArray.red,
  F: colorArray.deep_gray,
};

/** Repeating gradient so the animated badge can loop without a seam. */
export function gradeGradient(grade: StandoutGrade) {
  const [from, to] = gradeColors[grade];
  return `repeating-linear-gradient(135deg, ${from} 0%, ${to} 25%, ${from} 50%)`;
}

function luminance(hex: string) {
  const value = hex.replace("#", "");
  const full =
    value.length === 3
      ? value
          .split("")
          .map((char) => char + char)
          .join("")
      : value;
  const channel = (offset: number) => {
    const raw = Number.parseInt(full.slice(offset, offset + 2), 16) / 255;
    return raw <= 0.04045 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
}

/** Pick the ink that stays readable across the whole grade colour group. */
export function gradeInk(grade: StandoutGrade) {
  const group = gradeColors[grade];
  const average =
    group.reduce((sum, color) => sum + luminance(color), 0) / group.length;
  return average > 0.45 ? "#111" : "#fff";
}
