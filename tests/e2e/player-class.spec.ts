import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { seedSession } from "./session";
import { seedBrowserEditions } from "./setup";
import { seedAwardReview } from "../fixtures/awards";
import { assertTestDatabase } from "../database";
test.describe("scoped player evaluation", () => {
  test.beforeEach(async () => {
    assertTestDatabase(process.env.TEST_DATABASE_URL);
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedBrowserEditions();
  });
  test.afterEach(async () => {
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedBrowserEditions();
  });
  test.afterAll(closeDb);
  test("localizes classifications in all appearances/themes and keeps evaluation details accessible", async ({
    page,
    context,
    isMobile,
  }) => {
    test.setTimeout(120_000);
    const admin = isMobile ? 70001 : 60001;
    await seedSession(admin);
    await seedSession(194002);
    const s = await seedAwardReview(admin, 194002, 194100);
    for (const [locale, mra] of Object.entries({
      en: "MRA",
      "zh-Hans": "木斗力",
      "zh-Hant": "木鬥力",
    })) {
      for (const theme of ["light", "dark"]) {
        for (const appearance of ["default", "cute-pastel", "swiss-minimal"]) {
          await context.addCookies([
            {
              name: "oclr-locale",
              value: locale,
              url: "http://127.0.0.1:3100",
            },
            { name: "oclr-theme", value: theme, url: "http://127.0.0.1:3100" },
            {
              name: "oclr-appearance",
              value: appearance,
              url: "http://127.0.0.1:3100",
            },
          ]);
          await page.goto(`/tournaments/test-cup/matches/${s.fixtureId}`);
          const tables = page
            .locator("#section-match-rating")
            .getByRole("table");
          await expect(tables).toHaveCount(2);
          await expect(
            tables.getByRole("columnheader", { name: mra, exact: true }),
          ).toHaveCount(2);
          await expect(tables.locator("tbody tr")).toHaveText([
            /194100 Member/,
            /194110 Member/,
          ]);
          const table = tables.first();
          const badge = table.locator("button[popovertarget]").first();
          await expect(badge).toBeVisible();
          if (isMobile) await badge.tap();
          else await badge.hover();
          await expect(
            table.locator('[popover="auto"]:popover-open'),
          ).toContainText("yumu-player-class-v2-oclr-v1");
          await expect(badge).toHaveAttribute("aria-expanded", "true");
          await page.keyboard.press("Escape");
          await expect(badge).toHaveAttribute("aria-expanded", "false");
          await badge.press("Enter");
          await expect(table.getByRole("note")).toContainText(
            "yumu-player-class-v2-oclr-v1",
          );
          expect(
            await page.evaluate(
              () =>
                document.documentElement.scrollWidth <=
                document.documentElement.clientWidth,
            ),
          ).toBe(true);
          if (locale === "en") {
            const results = await new AxeBuilder({ page })
              .include("table")
              .analyze();
            expect(results.violations).toEqual([]);
          }
        }
      }
    }
    await context.addCookies([
      { name: "oclr-locale", value: "en", url: "http://127.0.0.1:3100" },
    ]);
    const playerPage = await page.goto(
      `/players/${s.home.memberId}?edition=test-cup`,
    );
    expect(playerPage?.status()).toBe(200);
    await expect(
      page.getByRole("region", { name: "Round MRA", exact: true }),
    ).toHaveCount(0);
  });
});
