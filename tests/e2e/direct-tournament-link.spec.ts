import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { assertTestDatabase } from "../database";
test.afterAll(closeDb);
test("the header links directly to the public tournament directory without a chooser fetch", async ({
  page,
  isMobile,
}) => {
  test.setTimeout(90000);
  assertTestDatabase(process.env.TEST_DATABASE_URL);
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
  await seedEditions([
    edition,
    {
      ...edition,
      slug: "private-link-test",
      name: "PRIVATE LINK",
      published: false,
    },
  ]);
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("navigation=1")) requests.push(request.url());
  });
  for (const route of [
    "/",
    "/docs/news",
    "/docs/about",
    "/tournaments/test-cup",
  ]) {
    await page.goto(route);
    const toggle = page.locator(".menu-toggle");
    if (isMobile) await toggle.click();
    const nav = page.locator(".main-nav");
    const link = nav.locator('a[href="/tournaments"]');
    await expect(link).toHaveCount(1);
    await expect(
      nav.locator('a[href="/tournaments/private-link-test"]'),
    ).toHaveCount(0);
    if (route.startsWith("/tournaments/"))
      await expect(link).toHaveAttribute("aria-current", "page");
    await link.press("Enter");
    await expect(page).toHaveURL(/\/tournaments$/);
    if (isMobile) await expect(nav).not.toBeVisible();
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(
      page.locator('main a[href="/tournaments/test-cup"]'),
    ).toBeVisible();
    await expect(page.locator("main")).not.toContainText("PRIVATE LINK");
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(
    (await new AxeBuilder({ page }).include(".site-header").analyze())
      .violations,
  ).toEqual([]);
  expect(requests).toEqual([]);
});
