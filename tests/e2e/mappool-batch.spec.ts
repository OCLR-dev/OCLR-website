import { englishStorage } from "../fixtures/preferences";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { seedSession } from "./session";
test.describe("bulk mappool operations", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.afterAll(closeDb);
  test("imports explicit slots in one step, rejects errors, then renumbers, publishes and deletes the maps", async ({
    page,
    context,
    browser,
    isMobile,
  }) => {
    const id = isMobile ? 70001 : 60001;
    await seedSession(id);
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await context.addCookies([await seedSession(id)]);
    const api = "/api/admin/tournaments/test-cup/mappools";
    async function change(data: object) {
      const response = await page.request.post(api, {
        data: { ...data, confirmed: true },
        headers: { Origin: "http://127.0.0.1:3100" },
      });
      expect(response.status()).toBe(200);
      return response.json();
    }
    let data = await change({
      action: "round_create",
      stage: "group",
      name: "Synthetic Bulk Round",
      position: 1,
    });
    data = await change({
      action: "pool_create",
      roundId: data.rounds[0].id,
      name: "Synthetic Bulk Pool",
    });
    const pool = data.pools[0].id;
    await page.goto("/admin/tournaments/test-cup/mappools");
    await page.getByRole("tab", { name: "Bulk import", exact: true }).click();
    await page
      .getByRole("combobox", { name: "Import category", exact: true })
      .selectOption("");
    const rows = page.getByLabel("Map rows", { exact: true });
    const importBeatmaps = page.getByRole("button", {
      name: "Import beatmaps",
      exact: true,
    });
    await rows.fill("NM1 123\nNM1 456\nHD1 https://osu.ppy.sh/beatmapsets/42");
    await importBeatmaps.click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "Duplicate slot",
    );
    await expect(rows).toHaveValue(
      "NM1 123\nNM1 456\nHD1 https://osu.ppy.sh/beatmapsets/42",
    );

    await rows.fill(
      "NM6\nNM1 123\nHD1 https://osu.ppy.sh/beatmapsets/42#osu/456",
    );
    await importBeatmaps.click();
    await expect(rows).toHaveValue("");
    await expect(
      page.getByRole("status").filter({ hasText: "Beatmap batch imported." }),
    ).toBeVisible();
    await expect(
      page.getByRole("tab", { name: "Batch edit", exact: true }),
    ).toBeVisible();
    await page.getByRole("tab", { name: "Batch edit", exact: true }).click();
    await page.getByLabel("Select NM1", { exact: true }).check();
    await page.getByLabel("Select HD1", { exact: true }).check();
    await page
      .getByLabel("Move to category", { exact: true })
      .selectOption("DT");
    await page.getByLabel("Insert at position", { exact: true }).fill("1");
    await page
      .getByRole("button", { name: "Move / renumber selected", exact: true })
      .click();
    await expect(page.getByLabel("Select DT1", { exact: true })).toBeAttached();
    await expect(page.getByLabel("Select DT1", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Select DT2", { exact: true })).toBeVisible();
    // router.refresh() can stream metadata after the updated map rows arrive.
    await expect(page).toHaveTitle("Manage mappools");
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);

    await page.getByRole("tab", { name: "Maps", exact: true }).click();
    await page.getByRole("tab", { name: /^DT \(2\)$/ }).click();
    await page
      .getByRole("button", { name: "Edit or replace DT1", exact: true })
      .click();
    const editor = page.getByRole("region", {
      name: "Edit or replace DT1",
      exact: true,
    });
    await expect(
      editor.getByRole("group", {
        name: "Official mod attributes",
        exact: true,
      }),
    ).toBeVisible();
    await editor
      .getByLabel("Difficulty calculation mods", { exact: true })
      .selectOption("DT");
    await expect(editor.getByLabel("Beatmap preview")).toContainText(
      "6.75 ★ official adjusted",
    );
    await editor
      .getByRole("button", { name: "Save map slot", exact: true })
      .click();
    await expect(editor).toHaveCount(0);
    await expect(
      page
        .getByRole("listitem")
        .filter({
          has: page.getByRole("button", { name: "Move DT1", exact: true }),
        })
        .getByRole("group", { name: "Beatmap stats", exact: true }),
    ).toContainText(/SR\s*6\.75/);
    await page.evaluate(() => window.scrollTo(0, 0));
    data = await (await page.request.get(api)).json();
    data = await change({
      action: "pool_publish",
      poolId: pool,
      expectedVersion: data.pools[0].version,
      published: true,
    });
    const guest = await browser.newContext({
      storageState: englishStorage,
      baseURL: "http://127.0.0.1:3100",
    });
    try {
      const response = await guest.request.get(
        `/api/tournaments/test-cup/mappools/${pool}`,
      );
      expect(response.status()).toBe(200);
      const published = await response.json();
      expect(published.entries).toHaveLength(2);
      expect(
        published.entries.some(
          (e: { metadata: { attributes?: { stars: number } } }) =>
            e.metadata.attributes?.stars === 6.75,
        ),
      ).toBe(true);
    } finally {
      await guest.close();
    }
    data = await change({
      action: "pool_publish",
      poolId: pool,
      expectedVersion: data.pools[0].version,
      published: false,
    });
    await page.reload();
    await page.getByRole("tab", { name: "Batch edit", exact: true }).click();
    await page.getByLabel("Select DT1", { exact: true }).check();
    await page.getByLabel("Select DT2", { exact: true }).check();
    await page
      .getByRole("button", { name: "Remove selected maps", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Remove selected maps", exact: true })
      .click();
    await expect(
      page.getByText(
        "No maps to select. Add beatmaps in Maps or Bulk import first.",
        { exact: true },
      ),
    ).toBeVisible();
  });
});
