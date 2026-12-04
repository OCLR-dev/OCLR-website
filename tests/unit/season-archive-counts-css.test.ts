import { readFileSync } from "node:fs";
import postcss from "postcss";
import { describe, expect, it } from "vitest";

const s1ToS8Themes = [
  "src/app/chromatic-theme.css",
  "src/app/verdant-theme.css",
  "src/app/frost-theme.css",
  "src/app/azure-theme.css",
  "src/app/prism-theme.css",
  "src/app/orbital-theme.css",
  "src/app/graphite-theme.css",
  "src/app/sakura-theme.css",
] as const;

describe("S1-S8 archive overview shortcut bar CSS cascade", () => {
  it.each(s1ToS8Themes)(
    "%s defers archive overview shortcut bars to archive-counts.css like S8",
    (stylesheet) => {
      const root = postcss.parse(readFileSync(stylesheet, "utf8"));
      const conflictingSelectors: string[] = [];
      const lastChildBorderStrips: string[] = [];
      const monospaceCounts: string[] = [];

      root.walkRules((rule) => {
        for (const selector of rule.selectors) {
          if (
            selector.includes(".archive-overview-summary") &&
            selector.includes(".archive-counts")
          ) {
            conflictingSelectors.push(selector);
          }
          if (
            selector.includes(".archive-counts") &&
            selector.includes(":last-child")
          ) {
            rule.walkDecls("border-bottom", () => {
              lastChildBorderStrips.push(selector);
            });
          }
          if (selector.includes(".archive-counts") && /\bdd\b/.test(selector)) {
            rule.walkDecls("font-family", (decl) => {
              if (decl.value.includes("monospace")) {
                monospaceCounts.push(selector);
              }
            });
          }
        }
      });

      expect(conflictingSelectors).toEqual([]);
      expect(lastChildBorderStrips).toEqual([]);
      expect(monospaceCounts).toEqual([]);
    },
  );
});
