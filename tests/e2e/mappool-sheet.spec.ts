import { isAutomaticPreferenceCookie } from "../fixtures/preferences";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { editionState, mappoolEntries, mappools } from "../../src/db/schema";
import { categories, slotLabel } from "../../src/lib/mappool-model";
import { mappoolCommand } from "../../src/lib/mappools";
import { assertTestDatabase } from "../database";
import { seedSession } from "./session";
import { expectWorkflowFits } from "./responsive";

test.describe("published mappool mainsheet", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.afterAll(closeDb);
  test("shows 30 saved maps in ordered compact tables, with accurate stats and private draft isolation", async ({
    page,
    context,
    isMobile,
  }) => {
    assertTestDatabase(process.env.TEST_DATABASE_URL);
    const adminId = isMobile ? 70001 : 60001;
    await seedSession(adminId);
    process.env.ADMIN_OSU_IDS = String(adminId);
    await db().execute(sql`TRUNCATE tournament_stages CASCADE`);
    const actor = { osuId: adminId, username: "Synthetic Mainsheet Admin" };
    const command = (input: Record<string, unknown>) =>
      mappoolCommand(actor, "test-cup", { ...input, confirmed: true });
    let data = await command({
      action: "round_create",
      stage: "group",
      name: "Synthetic Mainsheet Round",
      position: 1,
    });
    const roundId = data.rounds[0].id;
    data = await command({
      action: "pool_create",
      roundId,
      name: "Synthetic Released 30-Map Pool",
    });
    const poolId = data.pools[0].id;
    await db()
      .update(editionState)
      .set({
        fmMode: "free_mod",
        fmRestrictions: "Synthetic published mod restrictions.",
      })
      .where(eq(editionState.slug, "test-cup"));
    data = await command({
      action: "pool_create",
      roundId,
      name: "PRIVATE_MAINSHEET_POOL",
    });
    const privatePool = data.pools.find(
      (p) => p.name === "PRIVATE_MAINSHEET_POOL",
    )!.id;
    await db()
      .insert(mappoolEntries)
      .values(
        categories.flatMap((category, c) =>
          [5, 4, 3, 2, 1].map((position) => ({
            poolId,
            category,
            position,
            beatmapId: 820000 + c * 10 + position,
            metadata: {
              setId: category === "NM" && position === 1 ? 43 : 42,
              mode: "osu" as const,
              artist: "Provider Artist",
              title: `Synthetic ${slotLabel(category, position)}`,
              difficulty: "Expert",
              mapper: "Provider Mapper",
              stars: category === "NM" ? 6.01 : 4.125,
              bpm: 180.25,
              duration: 123,
              ar: position === 2 ? null : 9.2,
              od: 8.5,
              cs: 4,
              hp: 6,
              ...(category === "HD" && position === 1
                ? {
                    attributes: {
                      configuration: "HD" as const,
                      mods: ["HD"],
                      ruleset: "osu" as const,
                      stars: 4.25,
                      maxCombo: 900,
                      values: {} as Record<string, number>,
                      fetchedAt: new Date().toISOString(),
                    },
                  }
                : {}),
              ...(category === "DT" && position === 1
                ? {
                    attributes: {
                      configuration: "DT" as const,
                      mods: ["DT"],
                      ruleset: "osu" as const,
                      stars: 6.75,
                      maxCombo: 1000,
                      values: { approach_rate: 10.3 },
                      fetchedAt: new Date().toISOString(),
                    },
                  }
                : {}),
            },
          })),
        ),
      );
    await command({
      action: "pool_publish",
      poolId,
      expectedVersion: data.pools.find((p) => p.id === poolId)!.version,
      published: true,
    });
    await context.route(
      /\/api\/osu-images\/(cover|list)\/|\/_next\/image\?.*beatmaps/i,
      (route) =>
        /\/43(\/|$)/.test(decodeURIComponent(route.request().url()))
          ? route.abort()
          : route.fulfill({
              contentType: "image/svg+xml",
              body: '<svg xmlns="http://www.w3.org/2000/svg" width="56" height="32"><rect width="56" height="32" fill="#593776"/></svg>',
            }),
    );
    expect(
      (await context.cookies()).filter(
        (cookie) => !isAutomaticPreferenceCookie(cookie),
      ),
    ).toEqual([]);
    expect(
      (
        await context.request.get(
          `/api/tournaments/test-cup/mappools/${privatePool}`,
        )
      ).status(),
    ).toBe(404);
    const publicUrl = `/api/tournaments/test-cup/mappools/${poolId}`;
    const beforeRead = await (await context.request.get(publicUrl)).json();
    const poolBefore = await db()
      .select()
      .from(mappools)
      .where(eq(mappools.id, poolId));
    await page.goto(`/tournaments/test-cup/mappools/${poolId}`);
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    const sheet = page.locator(".mappool-public");
    await expect(sheet.locator("tbody tr")).toHaveCount(30);
    await expect(sheet.getByText(/Unconfigured/)).toHaveCount(0);
    const nmRow = sheet.locator(`#pool-${poolId}-maps-NM tr`).first();
    await expect(nmRow.locator(".mappool-base-sr").first()).toContainText(
      "6.01",
    );
    await expect(nmRow.locator(".mappool-mod-attributes")).toHaveCount(0);
    await expect(
      nmRow.locator(".mappool-mobile-details summary"),
    ).toContainText(/6\.01\s+★/);
    await expect(nmRow.locator(".mappool-base-sr").first()).not.toHaveAttribute(
      "data-star-change",
    );
    const hdRow = sheet.locator(`#pool-${poolId}-maps-HD tr`).first();
    const toggle = page.getByRole("switch", {
      name: "Enable modded difficulty",
    });
    await expect(toggle).toBeChecked();
    await expect(hdRow.locator(".mappool-base-sr").first()).toContainText(
      "4.25",
    );
    await expect(hdRow.getByText(/Official Mod SR/)).toHaveCount(0);
    await expect(
      sheet
        .locator(`#pool-${poolId}-maps-HD tr`)
        .nth(1)
        .locator(".mappool-base-sr")
        .first(),
    ).toHaveText("4.13");
    await toggle.uncheck();
    await expect(hdRow.locator(".mappool-base-sr").first()).toContainText(
      "4.13",
    );
    await toggle.check();
    await expect(hdRow.locator(".mappool-base-sr").first()).toContainText(
      "4.25",
    );

    await expect(
      sheet.getByRole("navigation", { includeHidden: true }),
    ).toHaveCount(0);
    const modFilter = page.getByRole("tablist", {
      name: "Synthetic Released 30-Map Pool: mod filter",
    });
    for (const category of categories)
      await expect(
        modFilter.getByRole("tab", { name: category, exact: true }),
      ).toBeVisible();
    for (const c of categories)
      expect(
        await sheet
          .locator(`#pool-${poolId}-maps-${c} th .mappool-slot`)
          .allTextContents(),
      ).toEqual([1, 2, 3, 4, 5].map((p) => slotLabel(c, p)));
    await expect(
      sheet.getByText("Free Mod: Synthetic published mod restrictions."),
    ).toHaveCount(0);
    const fm = sheet.locator(`#pool-${poolId}-maps-FM`);
    const tb = sheet.locator(`#pool-${poolId}-maps-TB`);
    await expect(fm.getByText("FM", { exact: true })).toHaveCount(0);
    await expect(fm.getByText("Variable", { exact: false })).toHaveCount(0);
    await expect(tb.locator(".mappool-extra .mappool-base-sr")).toHaveText(
      Array(5).fill("4.13 ★"),
    );
    await expect(
      nmRow.locator('.beatmap-cover [aria-label="Cover unavailable"]:visible'),
    ).toHaveCount(1);
    await expect(
      nmRow.getByRole("link", {
        name: "Open on osu! · NM1: Synthetic NM1",
        exact: true,
      }),
    ).toHaveAttribute("href", "https://osu.ppy.sh/beatmaps/820001");
    if (isMobile) {
      const details = sheet
        .locator(`#pool-${poolId}-maps-DT .mappool-mobile-details`)
        .first();
      await details.locator("summary").first().focus();
      await page.keyboard.press("Enter");
      await expect(details).toHaveAttribute("open", "");
      await expect(details).toContainText("6.75");
      await expect(details).toContainText("270.38");
      await expect(details).toContainText("1:22");
      await expect(details).toContainText("4 / 10.47 / 10.08");
      await details.locator("summary").first().click();
    } else {
      await expect(
        sheet
          .locator(`#pool-${poolId}-maps-DT .mappool-extra`)
          .filter({ hasText: "6.75" })
          .first(),
      ).toBeVisible();
      await expect(
        sheet
          .locator(`#pool-${poolId}-maps-NM tr`)
          .nth(1)
          .locator("td.mappool-extra")
          .nth(4),
      ).toHaveText("—");
    }
    await expect(
      sheet
        .locator(`#pool-${poolId}-maps-DT tr`)
        .first()
        .locator(".mappool-base-sr")
        .first(),
    ).toHaveAttribute("data-star-change", "increased");
    expect(beforeRead.entries).toContainEqual(
      expect.objectContaining({
        beatmapId: 820021,
        metadata: expect.objectContaining({
          attributes: expect.objectContaining({ stars: 6.75, maxCombo: 1000 }),
        }),
      }),
    );
    for (const width of [320, 390, 760, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth),
      ).toBeLessThanOrEqual(width);
    }
    await page.setViewportSize({ width: isMobile ? 390 : 1440, height: 900 });
    if (!isMobile) {
      const region = page.getByRole("region", {
        name: "Synthetic Released 30-Map Pool: beatmaps",
        exact: true,
      });
      await region.focus();
      await expect(region).toBeFocused();
      expect(
        await region.evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
    }
    expect(
      (
        await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expectWorkflowFits(page);
    expect(await (await context.request.get(publicUrl)).json()).toEqual(
      beforeRead,
    );
    expect(
      await db().select().from(mappools).where(eq(mappools.id, poolId)),
    ).toEqual(poolBefore);
    await page.goto(`/tournaments/test-cup/mappools/${privatePool}`);
    await expect(
      page.getByRole("tab", {
        name: "Synthetic Released 30-Map Pool",
        exact: true,
      }),
    ).toBeVisible();
    await expect(page.getByText("PRIVATE_MAINSHEET_POOL")).toHaveCount(0);
  });
});
