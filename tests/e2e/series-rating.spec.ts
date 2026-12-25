import { test, expect } from "@playwright/test";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { seedSession } from "./session";
import { seedBrowserEditions } from "./setup";
import { seedAwardReview, awardWeeks } from "../fixtures/awards";
import { assertTestDatabase } from "../database";
test.describe("round ratings and MRA awards", () => {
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
  test("reaggregates a published round and publishes explicit MRA awards", async ({
    page,
    context,
    isMobile,
  }) => {
    const admin = isMobile ? 70001 : 60001;
    await context.addCookies([await seedSession(admin)]);
    await seedSession(193002);
    await seedAwardReview(admin, 193002, 193100);
    await page.goto("/tournaments/test-cup/statistics#rating");
    const round = page.getByRole("region", {
      name: "Round MRA",
      exact: true,
    });
    await expect(round.getByRole("table")).toBeVisible();
    await expect(round).toContainText("1 of 1 published fixtures");
    await context.setExtraHTTPHeaders({ Origin: "http://127.0.0.1:3100" });
    expect(
      (
        await context.request.post("/api/admin/tournaments/test-cup/awards", {
          data: {
            action: "configure",
            confirmed: true,
            expectedVersion: 0,
            weeks: awardWeeks,
            policy: "yumu-mra-v4",
          },
        })
      ).status(),
    ).toBe(200);
    await page.goto("/admin/tournaments/test-cup/awards");
    await expect(page.getByLabel("Rating policy")).toHaveValue("yumu-mra-v4");
    await page
      .getByRole("button", {
        name: "Approve & publish weekly awards",
        exact: true,
      })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Publish Week 1 awards", exact: true })
      .click();
    await expect(
      page.getByRole("status").filter({ hasText: "Saved." }),
    ).toBeVisible();
    await page.goto("/tournaments/test-cup/awards");
    await expect(page.getByRole("table")).toBeVisible();
    const awards = page.getByRole("table");
    await expect(
      awards.getByRole("columnheader", { name: "Weekly performance" }),
    ).toBeVisible();
    // The player evaluation tooltips also contain percentages.
    await expect(awards.locator("tbody tr > :nth-child(4)")).toHaveText([
      "1.0000",
      "1.0000",
      "1.0000",
      "1.0000",
    ]);
  });
});
