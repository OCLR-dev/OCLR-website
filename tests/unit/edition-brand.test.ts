import { expect, it } from "vitest";
import { existsSync } from "node:fs";
import {
  editionBrand,
  winterBanner,
  nebulaBackground,
} from "../../src/lib/edition-brand";

it("keeps S11 artwork unless disabled and only reuses unnumbered assets for later seasons", () => {
  const s11 = editionBrand({ slug: "s11" });
  expect(s11.banner).toBe(winterBanner);
  expect(
    editionBrand({
      slug: "s11",
      season: "11",
      seasonSettings: { branding: "standard" },
    }).banner,
  ).toBeNull();
  expect(editionBrand({ slug: "s12" }).dashboard).toBeNull();
  const s12 = editionBrand({
    slug: "s12",
    seasonSettings: { branding: "nebula-v1" },
  });
  expect(s12.banner).toBe(nebulaBackground);
  expect(s12.draft).not.toBe(s11.draft);
  expect(s12.result).not.toBe(s11.result);
  for (const value of [...Object.values(s11), ...Object.values(s12)]) {
    if (typeof value === "string")
      expect(existsSync("public" + value), value).toBe(true);
  }
});
