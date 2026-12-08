import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function hexToRgb(hex: string): [number, number, number] {
  let clean = hex.trim().replace(/^#/, "");
  if (clean.length === 3) {
    clean = clean
      .split("")
      .map((c) => c + c)
      .join("");
  }
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function luminance(hex: string) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractBlockTokens(css: string, blockPattern: RegExp) {
  const match = css.match(blockPattern);
  expect(match, `Missing CSS block ${blockPattern}`).not.toBeNull();
  const tokens: Record<string, string> = {};
  for (const [, name, value] of match![1].matchAll(
    /(--[a-z-]+):\s*([^;]+);/g,
  )) {
    tokens[name] = value.trim();
  }
  return tokens;
}

describe("default theme WCAG 2.1 readability contrast", () => {
  const publicCss = readFileSync(
    new URL("../../src/app/public-tournament.css", import.meta.url),
    "utf8",
  );
  const homeCss = readFileSync(
    new URL("../../src/app/home.css", import.meta.url),
    "utf8",
  );

  const light = extractBlockTokens(publicCss, /^:root\s*\{([^}]+)\}/m);
  const dark = extractBlockTokens(
    publicCss,
    /^html\[data-theme="dark"\]\s*\{([^}]+)\}/m,
  );
  const homeLight = extractBlockTokens(
    homeCss,
    /html\[data-appearance="default"\]\s+\.themed-site:has\(\.home-redesign\)\s+\.site-header\s*\{([^}]+)\}/m,
  );
  const homeDark = extractBlockTokens(
    homeCss,
    /html\[data-appearance="default"\]\[data-theme="dark"\][\s\S]*?\.site-header\s*\{([^}]+)\}/m,
  );
  const nebulaCss = readFileSync(
    new URL("../../src/app/nebula-theme.css", import.meta.url),
    "utf8",
  );
  const nebulaLight = extractBlockTokens(
    nebulaCss,
    /^html\[data-appearance="nebula-bloom"\]\s*\{([^}]+)\}/m,
  );

  it.each([
    ["light", light, light["--site-on-primary"]],
    ["dark", dark, light["--site-on-primary"]],
  ])(
    "meets WCAG 2.1 AA text (>= 4.5:1) and non-text UI (>= 3.0:1) in %s mode",
    (_name, t, onPrimary) => {
      const surfaces = [
        t["--site-background"],
        t["--site-surface"],
        t["--site-raised"],
        t["--site-tint"],
      ];
      for (const bg of surfaces) {
        expect(
          contrastRatio(t["--site-foreground"], bg),
        ).toBeGreaterThanOrEqual(7.0);
        expect(
          contrastRatio(t["--site-secondary-text"], bg),
        ).toBeGreaterThanOrEqual(7.0);
        expect(contrastRatio(t["--site-muted"], bg)).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(contrastRatio(t["--site-accent"], bg)).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(
          contrastRatio(t["--site-accent-strong"], bg),
        ).toBeGreaterThanOrEqual(7.0);
      }
      expect(
        contrastRatio(onPrimary, t["--site-primary"]),
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(onPrimary, t["--site-primary-hover"]),
      ).toBeGreaterThanOrEqual(4.5);
      for (const status of [
        t["--site-success"],
        t["--site-warning"],
        t["--site-danger"],
        t["--site-highlight"],
      ]) {
        expect(
          contrastRatio(status, t["--site-surface"]),
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(status, t["--site-raised"]),
        ).toBeGreaterThanOrEqual(4.5);
      }
      for (const bg of [
        t["--site-background"],
        t["--site-surface"],
        t["--site-raised"],
      ]) {
        expect(
          contrastRatio(t["--site-control-border"], bg),
        ).toBeGreaterThanOrEqual(3.0);
      }
      expect(
        contrastRatio(t["--site-focus"], t["--site-surface"]),
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(t["--site-connector"], t["--site-background"]),
      ).toBeGreaterThanOrEqual(3.0);
      if (_name === "dark") {
        expect(
          contrastRatio(t["--site-surface"], t["--site-background"]),
        ).toBeGreaterThanOrEqual(1.15);
      } else {
        expect(luminance(t["--site-surface"])).toBeLessThan(
          luminance(t["--site-background"]),
        );
        expect(
          contrastRatio(t["--site-border"], t["--site-background"]),
        ).toBeGreaterThanOrEqual(1.2);
      }
    },
  );

  it("keeps homepage default header muted text and control borders WCAG compliant", () => {
    expect(
      contrastRatio(homeLight["--site-muted"], homeLight["--site-header"]),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(homeLight["--site-muted"], homeLight["--site-tint"]),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        homeLight["--site-control-border"],
        homeLight["--site-surface"],
      ),
    ).toBeGreaterThanOrEqual(3.0);
    expect(
      contrastRatio(
        homeLight["--site-control-border"],
        homeLight["--site-header"],
      ),
    ).toBeGreaterThanOrEqual(3.0);

    expect(
      contrastRatio(homeDark["--site-muted"], homeDark["--site-header"]),
    ).toBeGreaterThanOrEqual(4.5);
    expect(
      contrastRatio(
        homeDark["--site-control-border"],
        homeDark["--site-surface"],
      ),
    ).toBeGreaterThanOrEqual(3.0);
    expect(
      contrastRatio(homeDark["--site-on-primary"], homeDark["--site-tint"]),
    ).toBeGreaterThanOrEqual(4.5);
  });

  it("sets explicit placeholder contrast on themed inputs", () => {
    expect(publicCss).toContain(
      ".themed-site :is(input, textarea)::placeholder",
    );
  });

  it("keeps S11 Nebula Bloom tokens separate from the redesigned default theme", () => {
    expect(light["--site-background"]).toBe("#ffffff");
    expect(light["--site-accent"]).toBe("#6b3fd1");
    expect(nebulaLight["--site-background"]).toBe("#f5f2fa");
    expect(nebulaLight["--site-accent"]).toBe("#70409c");
  });

  it("keeps default secondary buttons readable inside dark embedded gallery panels", () => {
    const wikiCss = readFileSync(
      new URL("../../src/app/docs/article/wiki.css", import.meta.url),
      "utf8",
    );
    const defaultSecondaryBlock = publicCss.match(
      /:where\(html\[data-appearance="default"\]\)\s+\.themed-site\s+:is\(button,\s*\.button\)\.secondary\s*\{([^}]+)\}/m,
    );
    expect(defaultSecondaryBlock).not.toBeNull();
    expect(defaultSecondaryBlock![1]).toContain(
      "background: var(--site-surface);",
    );
    expect(defaultSecondaryBlock![1]).not.toContain("var(--site-background)");

    const galleryTokens = extractBlockTokens(
      wikiCss,
      /> :is\(\.wiki-gallery,\s*\.wiki-gallery-comments\)\s*\{([^}]+)\}/m,
    );
    expect(galleryTokens["--site-surface"]).toBe("#251a33");
    expect(galleryTokens["--site-background"]).toBe("#251a33");
  });
});
