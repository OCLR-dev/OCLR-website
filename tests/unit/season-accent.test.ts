import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { bundledSeasonThemes } from "../fixtures/theme-assets";
import {
  seasonAccentPair,
  seasonAccents,
  seasonCardSurfacePair,
  seasonCardSurfaces,
} from "../../src/lib/season-accent";
import {
  seasonAppearances,
  type SeasonAppearance,
} from "../../src/lib/preferences";

function declaredTokens(css: string, tokenName: string) {
  const light: string[] = [];
  const dark: string[] = [];
  const pattern = new RegExp(`${tokenName}:\\s*([^;]+);`, "g");
  for (const match of css.matchAll(pattern)) {
    const before = css.slice(0, match.index ?? 0);
    const open = before.lastIndexOf("{");
    const previous = Math.max(
      before.lastIndexOf("}"),
      before.lastIndexOf("{", open - 1),
    );
    const selector = before.slice(previous + 1, open).trim();
    const value = match[1].trim().toLowerCase();
    if (/\[data-theme="dark"\]/.test(selector)) dark.push(value);
    else light.push(value);
  }
  return { light, dark };
}

describe("season accents", () => {
  it("covers every registered season theme", () => {
    expect(
      new Set(bundledSeasonThemes.map((theme) => theme.appearance)),
    ).toEqual(new Set(seasonAppearances));
  });

  it("matches the accent each theme actually declares", () => {
    for (const theme of bundledSeasonThemes) {
      const css = readFileSync(
        new URL(`../../src/app/${theme.stylesheet}`, import.meta.url),
        "utf8",
      );
      const declared = declaredTokens(css, "--site-accent");
      const expected = seasonAccents[theme.appearance as SeasonAppearance];
      // One declaration for the light block, one for `[data-theme="dark"]`.
      expect(declared.light, theme.appearance).toEqual([expected.light]);
      expect(declared.dark, theme.appearance).toEqual([expected.dark]);
    }
  });

  it("matches the card surface and border tokens each theme actually declares", () => {
    for (const theme of bundledSeasonThemes) {
      const css = readFileSync(
        new URL(`../../src/app/${theme.stylesheet}`, import.meta.url),
        "utf8",
      );
      const raised = declaredTokens(css, "--site-raised");
      const surface = declaredTokens(css, "--site-surface");
      const border = declaredTokens(css, "--site-border");
      const expected = seasonCardSurfaces[theme.appearance as SeasonAppearance];
      expect(raised.light, `${theme.appearance} light surface`).toEqual([
        expected.light,
      ]);
      expect(surface.dark, `${theme.appearance} dark surface`).toEqual([
        expected.dark,
      ]);
      expect(border.light, `${theme.appearance} light border`).toEqual([
        expected.borderLight,
      ]);
      expect(border.dark, `${theme.appearance} dark border`).toEqual([
        expected.borderDark,
      ]);
    }
  });

  it("has no accent or surface for a season without a registered theme", () => {
    expect(seasonAccentPair(null)).toBeNull();
    expect(seasonAccentPair(undefined)).toBeNull();
    expect(seasonCardSurfacePair(null)).toBeNull();
    expect(seasonCardSurfacePair(undefined)).toBeNull();
    expect(seasonAccentPair("skyline-pop")).toEqual({
      light: "#006395",
      dark: "#83e7ff",
    });
    expect(seasonCardSurfacePair("skyline-pop")).toEqual({
      light: "#eef7ff",
      dark: "#1b2e50",
      borderLight: "#cbdced",
      borderDark: "#405d83",
    });
  });
});
