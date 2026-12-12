import { test, expect } from "@playwright/test";
import { closeDb } from "../../src/db";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { historicalArchive } from "../fixtures/historical-archive";

test.describe("archive map missing metadata", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.afterAll(closeDb);
  test("supplements a known BID in cards and compact rows with direct map links without losing historical values", async ({
    page,
    context,
  }) => {
    const source = structuredClone(historicalArchive);
    source.editionSlug = "s4";
    source.formatVersion = 2;
    const pool = source.pools[0];
    pool.maps = [
      {
        ...pool.maps[0],
        beatmapId: 2076750,
        title: "#N/A",
        mapper: null,
        stars: 4.25,
        bpm: null,
        drainSeconds: null,
        ar: null,
        cs: null,
        od: null,
      },
    ];
    await seedEditions([
      {
        ...edition,
        slug: "s4",
        name: "Synthetic S4 metadata test",
        status: "completed",
        registration: null,
        archive: source,
      },
    ]);

    const theme = "light";

    await context.addCookies([
      { name: "oclr-theme", value: theme, url: "http://127.0.0.1:3100" },
    ]);
    await page.goto("/tournaments/s4/mappools");
    const row = page.locator(".archive-map-item").first();
    await expect(row).not.toContainText("#N/A");
    await expect(row).toContainText("[Extra]");
    await expect(row).toContainText("4.25 ★");
    await expect(row).toContainText("current osu! base metadata (no mods)");
    await row.getByRole("button", { name: "Explanation", exact: true }).focus();
    await expect(row).toContainText("192 BPM");
    const mapUrl = "https://osu.ppy.sh/beatmaps/2076750";
    const title = "Open on osu! · NM1: Android Girl feat. Hatsune Miku";
    const opener = row.getByRole("link", { name: title, exact: true });
    await expect(opener).toHaveAttribute("href", mapUrl);
    await context.route(mapUrl, (route) => route.fulfill({ body: "osu!" }));
    const popup = page.waitForEvent("popup");
    await opener.focus();
    await opener.press("Enter");
    const beatmap = await popup;
    await expect(beatmap).toHaveURL(mapUrl);
    await beatmap.close();
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    const compact = page.locator(".mappool-sheet tbody tr");
    await expect(compact).toContainText("[Extra]");
    await expect(compact).toContainText("4.25");
    await expect(compact).toContainText("192");
    await expect(
      compact.getByRole("link", { name: title, exact: true }),
    ).toHaveAttribute("href", mapUrl);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });
});
