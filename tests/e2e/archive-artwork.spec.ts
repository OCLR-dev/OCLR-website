import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { closeDb } from "../../src/db";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { historicalArchive } from "../fixtures/historical-archive";

test.describe("archive official covers", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.afterAll(closeDb);
  test("loads covers independently and degrades once on a genuine image error", async ({
    page,
    context,
  }) => {
    const s10 = JSON.parse(
      readFileSync("docs/imports/s10-archive.json", "utf8"),
    ) as typeof historicalArchive;
    const originals = s10.pools.flatMap((p) => p.maps);
    const maps = [3786810, 4914171, 123, null].map((beatmapId, i) => ({
      ...(originals.find((m) => m.beatmapId === beatmapId) ??
        historicalArchive.pools[0].maps[0]),
      slot: `NM${i + 1}`,
      beatmapId,
    }));
    await seedEditions([
      {
        ...edition,
        slug: "cover-test",
        status: "completed",
        registration: null,
        archive: {
          ...historicalArchive,
          editionSlug: "cover-test",
          pools: [{ ...historicalArchive.pools[0], maps }],
        },
      },
    ]);
    let failedRequests = 0;
    function artworkId(url: URL) {
      const source =
        url.pathname === "/_next/image"
          ? url.searchParams.get("url")
          : url.href;
      return (
        source?.match(
          /^https:\/\/assets\.ppy\.sh\/beatmaps\/(\d+)\/covers\/fullsize\.jpg$/,
        )?.[1] ??
        url.pathname.match(/^\/api\/osu-images\/(?:cover|list)\/(\d+)$/)?.[1]
      );
    }
    await context.route(
      (url) => !!artworkId(url),
      (route) => {
        if (artworkId(new URL(route.request().url())) === "42") {
          failedRequests++;
          return route.fulfill({ status: 404, body: "" });
        }
        return process.env.OCLR_REAL_COVER_CHECK
          ? route.continue()
          : route.fulfill({
              status: 200,
              contentType: "image/svg+xml",
              body: '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="250"><rect width="900" height="250" fill="#6c427e"/></svg>',
            });
      },
    );

    const theme = "light";

    await context.addCookies([
      { name: "oclr-theme", value: theme, url: "http://127.0.0.1:3100" },
    ]);
    await page.goto("/tournaments/cover-test/mappools");
    const images = page.locator(".map-card-cover img");
    await expect(images).toHaveCount(2);
    for (const [i, setId] of [1843515, 2299790].entries()) {
      const img = images.nth(i);
      await img.scrollIntoViewIfNeeded();
      const artwork = await img.evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        // srcset makes naturalWidth density-dependent. Decode the selected
        // file directly to check its intrinsic size.
        const original = new Image();
        original.src = image.currentSrc;
        await original.decode();
        return {
          url: new URL(image.currentSrc).searchParams.get("url"),
          width: original.naturalWidth,
          height: original.naturalHeight,
        };
      });
      expect(artwork.url).toBe(
        `https://assets.ppy.sh/beatmaps/${setId}/covers/fullsize.jpg`,
      );
      if (process.env.OCLR_REAL_COVER_CHECK) {
        expect(artwork.width).toBeGreaterThan(0);
        expect(artwork.height).toBeGreaterThan(0);
      } else {
        expect([artwork.width, artwork.height]).toEqual([900, 250]);
      }
    }
    await expect(
      page.locator(".beatmap-cover").filter({ hasText: "Cover unavailable" }),
    ).toHaveCount(2);
    // Background artwork and explicit view remounts can request the same URL.
    // Only an unrelated render must preserve the settled failure state.
    const settledFailures = failedRequests;
    expect(settledFailures).toBeGreaterThan(0);
    await page
      .locator(".archive-map-item")
      .first()
      .getByRole("link", { name: "Beatmap preview" })
      .click();
    const preview = page.getByRole("dialog", { name: "Beatmap preview" });
    await expect(preview).toBeVisible();
    await preview.getByRole("button", { name: "Close" }).click();
    await expect(preview).toBeHidden();
    const search = page.getByRole("searchbox", {
      name: "Search maps",
      exact: true,
    });
    await search.fill("123");
    await expect(page.locator(".archive-map-item")).toHaveCount(1);
    await search.fill("");
    await expect(images).toHaveCount(2);
    expect(failedRequests).toBe(settledFailures);
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    await expect(page.locator(".mappool-sheet tbody tr")).toHaveCount(4);
    const missing = page.locator(".mappool-sheet tbody tr").filter({
      has: page.locator('.beatmap-cover [aria-label="Cover unavailable"]'),
    });
    await expect(missing.locator(".mappool-slot")).toHaveText(["NM3", "NM4"]);
    await page.getByRole("button", { name: "Rich Card", exact: true }).click();
    await expect(images).toHaveCount(2);
  });
});
