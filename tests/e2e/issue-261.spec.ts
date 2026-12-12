import { test, expect } from "@playwright/test";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import archive from "../../docs/imports/s10-archive.json" with { type: "json" };

test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
test.afterAll(closeDb);
test("S10 corrected names are stored literally and preserve pool navigation", async ({
  page,
  context,
  isMobile,
}) => {
  test.setTimeout(60000);
  const slug = `issue-261-${isMobile ? "mobile" : "desktop"}`;
  await seedEditions([
    {
      ...edition,
      slug,
      status: "completed",
      registration: null,
      archive: { ...archive, editionSlug: slug },
    },
  ]);
  const stored = await db().execute(
    sql`SELECT configuration#>'{archive,pools}' AS pools FROM edition_state WHERE slug=${slug}`,
  );
  expect(stored.rows[0].pools).toEqual(archive.pools);

  expect(archive.pools.map((pool) => pool.name)).toEqual([
    "Group Stage 1",
    "Group Stage 2",
    "Semifinals",
    "Finals",
    "Grand Finals",
  ]);
  const theme = "light";

  await context.addCookies([
    { name: "oclr-theme", value: theme, url: "http://127.0.0.1:3100" },
  ]);
  await page.goto(`/tournaments/${slug}/mappools`);
  const stages = page.getByRole("navigation", { name: "Mappool stages" });
  const labels = [
    "Group Stage 1",
    "Group Stage 2",
    "Semi-Finals",
    "Finals",
    "Grand Finals",
  ];
  const references = [
    "group-stage-1",
    "group-stage-2",
    "semifinals",
    "finals",
    "grand-finals",
  ];
  await expect(stages.getByRole("button")).toHaveText(labels);
  for (const [index, pool] of archive.pools.entries()) {
    const stage = stages.getByRole("button", {
      name: labels[index],
      exact: true,
    });
    await stage.click();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === `/tournaments/${slug}/mappools` &&
        url.searchParams.get("pool") === references[index],
    );
    await expect(stage).toHaveAttribute("aria-pressed", "true");
    const panel = page.getByRole("tabpanel");
    await expect(
      panel.getByRole("heading", { name: labels[index], exact: true }),
    ).toHaveCount(1);
    await expect(panel.locator('[id^="map-"]')).toHaveCount(pool.maps.length);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});
