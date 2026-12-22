import { editionBrand } from "../../src/lib/edition-brand";
import { it, expect } from "vitest";
import {
  seasonSettings,
  publicSeasonSettings,
} from "../../src/lib/season-settings";
it("preserves distinct legacy defaults and honors explicit overrides", () => {
  expect(seasonSettings({ slug: "s11" }).playoffs).toBe("four-groups-v1");
  expect(seasonSettings({ slug: "dev-s11" })).toMatchObject({
    playoffs: "standard",
    exTiers: true,
    ratings: false,
  });
  expect(seasonSettings({ slug: "new", season: "S11" })).toMatchObject({
    referee: "split-v1",
    exTiers: false,
    ratings: false,
  });
  expect(
    seasonSettings({
      slug: "s11",
      seasonSettings: { ratings: false, playoffs: "standard" },
    }),
  ).toMatchObject({ ratings: false, playoffs: "standard" });
  expect(
    publicSeasonSettings({ ratings: true, ratingImport: true }),
  ).not.toHaveProperty("ratingImport");
});

it("separates the draft preset from the site and private artwork overrides", () => {
  const edition = {
    slug: "s12",
    seasonSettings: { artwork: { draft: "nebula-v1", result: "standard" } },
  } as const;
  expect(editionBrand(edition).nebula).toBe(false);
  expect(editionBrand(edition, "draft").draft).toMatch(/oclr-layer/);
  expect(
    publicSeasonSettings(edition.seasonSettings)?.artwork,
  ).not.toHaveProperty("result");
});
