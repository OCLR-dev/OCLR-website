import { test, expect } from "@playwright/test";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { seedSession } from "./session";
import { seedBrowserEditions } from "./setup";
import { seedAwardReview } from "../fixtures/awards";
import { assertTestDatabase } from "../database";
test.describe("YumuRating publication", () => {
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
  test("matches published single-fixture ratings to the approved games in Admin", async ({
    page,
    context,
    isMobile,
  }) => {
    const adminId = isMobile ? 70001 : 60001;
    await context.addCookies([await seedSession(adminId)]);
    await seedSession(192002);
    const s = await seedAwardReview(adminId, 192002, 192100);
    await page.goto(`/tournaments/test-cup/matches/${s.fixtureId}`);
    const ratings = page.getByRole("region", {
      name: "Match Rating",
      exact: true,
    });
    await expect(ratings.getByRole("table")).toHaveCount(2);
    await expect(
      ratings.getByRole("columnheader", { name: "MRA", exact: true }),
    ).toHaveCount(2);
    await expect(ratings.locator("tbody tr")).toHaveCount(2);
    await expect(ratings.locator("tbody tr")).toHaveText([
      /192100 Member/,
      /192110 Member/,
    ]);
    await expect(ratings).not.toContainText("No star weighting is applied.");
    await expect(ratings.getByRole("heading")).toHaveCount(0);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.goto(`/admin/tournaments/test-cup/matches/${s.fixtureId}`);
    const overview = page.getByRole("tabpanel", { name: "Result overview" });
    await expect(
      overview.getByRole("region", { name: "Result management" }),
    ).toContainText("Published");
    await expect(
      overview.getByRole("button", { name: "Included 6", exact: true }),
    ).toBeVisible();
    const games = overview
      .getByRole("list", { name: "Select a game" })
      .getByRole("listitem");
    await expect(games).toHaveCount(6);
    const published = await page.request.get(
      `/api/v1/tournaments/test-cup/matches/${s.fixtureId}/ratings`,
    );
    expect(published.ok()).toBe(true);
    const { data: report } = await published.json();
    expect(report).toMatchObject({
      policy: "yumu-mra-v4",
      gameCount: 6,
      playerCount: 4,
      issues: [],
    });
    expect(report.evidence).toEqual(
      Array.from({ length: 6 }, (_, index) =>
        expect.objectContaining({
          fixtureId: s.fixtureId,
          revision: 1,
          gameId: 1130000 + index,
        }),
      ),
    );
    await page
      .getByRole("link", { name: "View public match ↗", exact: true })
      .click();
    await expect(ratings.getByRole("table")).toHaveCount(2);
  });
});
