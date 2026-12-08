import { describe, expect, it } from "vitest";
import { relativeLuminance } from "../../src/lib/color-contrast";
import {
  reviewRatingPalette,
  starColor,
  starInk,
} from "../../src/lib/beatmap-star-color";
import { getModInfo, modColors, slotModInfo } from "../../src/lib/mod-colors";
function contrast(a: string, b: string) {
  const values = [relativeLuminance(a), relativeLuminance(b)].sort(
    (a, b) => b - a,
  );
  return (values[0] + 0.05) / (values[1] + 0.05);
}
function mixHex(base: string, tint: string, weight: number) {
  const ch = (offset: number) => {
    const a = parseInt(base.slice(offset, offset + 2), 16);
    const b = parseInt(tint.slice(offset, offset + 2), 16);
    return Math.round(a * (1 - weight) + b * weight)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${ch(1)}${ch(3)}${ch(5)}`;
}
describe("map card badge contrast", () => {
  it("keeps every star bucket and invalid rating readable", () => {
    for (const stars of [
      null,
      undefined,
      NaN,
      Infinity,
      -1,
      ...Array.from({ length: 101 }, (_, i) => i / 10),
    ])
      expect(contrast(starColor(stars), starInk(stars))).toBeGreaterThanOrEqual(
        4.5,
      );
  });
  it("preserves mod backgrounds with readable labels including fallback slots", () => {
    for (const [key, palette] of Object.entries(modColors)) {
      const mod = getModInfo(key);
      expect(mod.bg).toBe(palette.bg);
      expect(contrast(mod.bg, mod.color)).toBeGreaterThanOrEqual(4.5);
    }
    expect(slotModInfo("HD10")).toEqual(getModInfo("HD"));
    for (const key of ["NM", "HD", "HR", "FM", "DT", "TB"] as const) {
      const mod = getModInfo(key);
      expect(mod.color).toBe("#ffffff");
      expect(contrast(mod.bg, "#ffffff")).toBeGreaterThanOrEqual(4.5);
    }
    for (const key of [undefined, "unknown"]) {
      const mod = getModInfo(key);
      expect(contrast(mod.bg, mod.color)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps dual-theme review rating colours readable on tinted pills from 1 to 5", () => {
    for (const rating of [
      null,
      undefined,
      NaN,
      ...Array.from({ length: 41 }, (_, i) => 1 + i / 10),
    ]) {
      const { light, dark } = reviewRatingPalette(rating);
      const lightPill = mixHex("#ffffff", light, 0.12);
      const darkPill = mixHex("#1e1935", dark, 0.16);
      expect(contrast(light, "#ffffff")).toBeGreaterThanOrEqual(4.5);
      expect(contrast(light, lightPill)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(dark, darkPill)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
