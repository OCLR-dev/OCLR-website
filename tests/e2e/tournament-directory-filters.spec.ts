import { expect, test } from "@playwright/test";
import { inArray } from "drizzle-orm";
import { closeDb, db } from "../../src/db";
import { editionRevisions, editionState } from "../../src/db/schema";
import { assertTestDatabase } from "../database";
import { edition } from "../fixtures/edition";
import { seedEditions } from "../fixtures/editions";
import { seedSession } from "./session";

const directory = "/admin/tournaments";
const query = "Filter & Cup";
const draft = "Filter & Cup Draft";
const upcoming = "Filter & Cup Upcoming";
const archive = "Filter & Cup Archive";
const editions = [
  { ...edition, slug: "dir-filter-draft", name: draft, published: false },
  { ...edition, slug: "dir-filter-upcoming", name: upcoming },
  {
    ...edition,
    slug: "dir-filter-archive",
    name: archive,
    status: "completed",
  },
];

test.describe("tournament directory filter links", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.beforeEach(async ({ context, isMobile }) => {
    await context.addCookies([await seedSession(isMobile ? 70001 : 60001)]);
    await seedEditions(editions);
  });
  test.afterAll(async () => {
    try {
      assertTestDatabase(process.env.TEST_DATABASE_URL);
      process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
      const slugs = editions.map((row) => row.slug);
      await db().transaction(async (tx) => {
        await tx
          .delete(editionRevisions)
          .where(inArray(editionRevisions.editionSlug, slugs));
        await tx.delete(editionState).where(inArray(editionState.slug, slugs));
      });
    } finally {
      await closeDb();
    }
  });

  test("keeps the applied filters on reload and in a copied link", async ({
    page,
    context,
    browser,
  }) => {
    await page.goto(directory);
    const filters = page.getByRole("region", { name: "Filter tournaments" });
    const historyLength = await page.evaluate(() => history.length);
    await filters.getByRole("searchbox").pressSequentially(query);
    await expect(filters.getByRole("searchbox")).toHaveValue(query);
    expect(await page.evaluate(() => history.length)).toBe(historyLength);
    await filters.getByRole("button", { name: "Published" }).click();
    await expect(page.getByRole("heading", { name: upcoming })).toBeVisible();
    await expect(page.getByRole("heading", { name: draft })).toHaveCount(0);
    await filters.getByRole("combobox").selectOption("completed");
    await expect(page.getByRole("heading", { name: archive })).toBeVisible();
    await expect(page.getByRole("heading", { name: upcoming })).toHaveCount(0);

    const bookmark = page.url();
    await page.reload();
    // A copied link must also deliver its filtered list in the initial HTML.
    const reopened = await browser.newPage({
      storageState: await context.storageState(),
      javaScriptEnabled: false,
    });
    try {
      await reopened.goto(bookmark);
      for (const current of [page, reopened]) {
        const bar = current.getByRole("region", { name: "Filter tournaments" });
        await expect(bar.getByRole("searchbox")).toHaveValue(query);
        await expect(
          bar.getByRole("button", { name: "Published" }),
        ).toHaveAttribute("aria-pressed", "true");
        await expect(bar.getByRole("combobox")).toHaveValue("completed");
        await expect(
          current.getByRole("heading", { name: archive }),
        ).toBeVisible();
        await expect(
          current.getByRole("heading", { name: upcoming }),
        ).toHaveCount(0);
        await expect(current.getByRole("heading", { name: draft })).toHaveCount(
          0,
        );
      }
    } finally {
      await reopened.close();
    }
  });

  test("clears a bookmarked filter on reload and restores it with Back", async ({
    page,
  }) => {
    const params = new URLSearchParams({
      q: query,
      visibility: "draft",
      tab: "operations",
    });
    await page.goto(`${directory}?${params}#directory`);
    const filters = page.getByRole("region", { name: "Filter tournaments" });
    const search = filters.getByRole("searchbox");
    const draftButton = filters.getByRole("button", { name: "Draft" });
    const archiveHeading = page.getByRole("heading", { name: archive });
    await expect(search).toHaveValue(query);
    await expect(draftButton).toHaveAttribute("aria-pressed", "true");
    await expect(archiveHeading).toHaveCount(0);
    await filters.getByRole("button", { name: "Clear filters" }).click();
    await expect(archiveHeading).toBeVisible();
    await page.reload();
    await expect(search).toHaveValue("");
    await expect(archiveHeading).toBeVisible();
    await expect(page).toHaveURL(
      /\/admin\/tournaments\?tab=operations#directory$/,
    );

    await page.goBack();
    await expect(search).toHaveValue(query);
    await expect(draftButton).toHaveAttribute("aria-pressed", "true");
    await expect(archiveHeading).toHaveCount(0);
    await page.goForward();
    await expect(archiveHeading).toBeVisible();
  });
});
