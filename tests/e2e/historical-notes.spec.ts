import { test, expect, type Page } from "@playwright/test";

import { eq } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { historicalStatistics } from "../../src/db/schema";
import { statisticsArchiveKey } from "../../src/lib/archive-statistics-key";

import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import {
  statisticsArchive,
  statisticsSource,
} from "../fixtures/archive-statistics";
import { historicalArchive } from "../fixtures/historical-archive";

async function checkNotesPosition(page: Page, section: "statistics" | "draft") {
  const notes = page.getByRole("region", { name: "Notes", exact: true });
  await expect(notes).toHaveCount(1);
  expect(
    await notes.evaluate((node, section) => {
      const content = document.querySelector(
        section === "statistics" ? ".event-table-scroll" : ".archive-draft",
      )!;
      const [first, last] =
        section === "statistics" ? [node, content] : [content, node];
      return (
        !!(
          first.compareDocumentPosition(last) & Node.DOCUMENT_POSITION_FOLLOWING
        ) &&
        last.getBoundingClientRect().top >= first.getBoundingClientRect().bottom
      );
    }, section),
  ).toBe(true);
  expect(
    await notes.evaluate((node) => {
      const footer = document.querySelector(".site-footer");
      return (
        !footer ||
        !!(
          node.compareDocumentPosition(footer) &
          Node.DOCUMENT_POSITION_FOLLOWING
        )
      );
    }),
  ).toBe(true);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
}

test.describe("historical page notes", () => {
  test.skip(!process.env.TEST_DATABASE_URL, "Requires isolated PostgreSQL");
  test.setTimeout(240000);
  test.afterAll(closeDb);

  test("representative early and late seasons retain filtered statistics, coverage links and keyboard details above tables", async ({
    page,
  }) => {
    for (const slug of ["s1", "s10"]) {
      const archive = structuredClone(statisticsArchive);
      archive.editionSlug = slug;
      archive.matches.push({
        ...archive.matches[0],
        id: "uncovered",
        label: "Synthetic uncovered match",
        stage: "Semi",
        mpUrls: [],
      });
      await seedEditions([
        {
          ...edition,
          slug,
          published: true,
          status: "completed",
          registration: null,
          archive,
        },
      ]);
      await db()
        .delete(historicalStatistics)
        .where(eq(historicalStatistics.editionSlug, slug));
      const source = statisticsSource();
      source.games = source.games.slice(0, 2);
      const snapshot = {
        archiveKey: statisticsArchiveKey(archive),
        source,
        poolId: "final",
        included: [1, 2],
      };
      await db()
        .insert(historicalStatistics)
        .values({
          editionSlug: slug,
          fixtureId: "one",
          mpId: source.match.id,
          version: 1,
          draft: snapshot,
          published: snapshot,
          publishedAt: new Date("2026-10-23T00:00:00Z"),
        });
      await page.goto(`/tournaments/${slug}/statistics#scores`);
      await expect(page.locator(".event-table tbody tr")).toHaveCount(4);
      await checkNotesPosition(page, "statistics");
      const notes = page.getByRole("region", { name: "Notes", exact: true });
      await expect(notes).toContainText("Known accuracy 8 / 8");
      await expect(page.locator(".statistics-summary")).not.toContainText(
        "Missing data",
      );
      const summary = notes.getByText("Match coverage", { exact: true });
      await summary.focus();
      await page.keyboard.press("Enter");
      await expect(notes.locator("details")).toHaveAttribute("open", "");
      await expect(
        notes.getByRole("link", { name: /Synthetic uncovered match/ }),
      ).toHaveAttribute("href", `/tournaments/${slug}/matches/uncovered`);
      await page
        .getByRole("combobox", { name: "Rounds", exact: true })
        .selectOption("Semi");
      await expect(notes).toContainText("Known accuracy 0 / 0");
      await expect(notes.locator(".statistics-coverage li")).toHaveCount(1);
      await expect(notes).toContainText("Not yet covered");
      await page
        .getByRole("combobox", { name: "Rounds", exact: true })
        .selectOption("Final");
      await page
        .getByRole("combobox", { name: "Team", exact: true })
        .selectOption("alpha");
      await expect(notes).toContainText("Known accuracy 4 / 4");
      await page
        .getByRole("button", { name: "Mappool scores", exact: true })
        .click();
      await expect(notes).toContainText("Bans use published schedule records");
      await expect(notes).toContainText("Rates require known mappools");
      const mapSelect = page.getByRole("combobox", {
        name: "Map",
        exact: true,
      });
      const value = await mapSelect
        .locator("option")
        .nth(1)
        .getAttribute("value");
      await mapSelect.selectOption(value!);
      await expect(notes).toContainText("Known accuracy 2 / 2");
      await expect(notes.locator(".statistics-coverage li")).toHaveCount(1);
      await checkNotesPosition(page, "statistics");
    }
  });

  test("draft explanations follow allocations, empty sections stay absent and private appendices stay private", async ({
    page,
  }) => {
    const slug = "notes-history-test";
    await seedEditions([
      {
        ...edition,
        slug,
        published: true,
        status: "completed",
        registration: null,
        archive: {
          ...historicalArchive,
          editionSlug: slug,
          formatVersion: 2,
          draftMode: "final-tiers",
          picks: [],
          notes: ["PRIVATE-NOTES-MARKER"],
          sourceFacts: [
            {
              category: "review",
              label: "Private appendix",
              text: "PRIVATE-APPENDIX-MARKER",
              source: "Private review source",
            },
          ],
        },
      },
    ]);
    await page.goto(`/tournaments/${slug}/draft`);
    await checkNotesPosition(page, "draft");
    await expect(page.locator(".page-notes")).toContainText(
      "Final Tier allocations; selection order was not recorded.",
    );
    await expect(page.locator(".archive-draft")).not.toContainText(
      "selection order",
    );
    await page.goto(`/tournaments/${slug}/staff`);
    await expect(page.locator(".historical-archive")).toBeVisible();
    await expect(page.locator(".page-notes")).toHaveCount(0);
    for (const section of ["", "draft", "teams", "schedule", "mappools"]) {
      await page.goto(`/tournaments/${slug}/${section}`);
      await expect(page.locator("body")).not.toContainText(
        "PRIVATE-NOTES-MARKER",
      );
      await expect(page.locator("body")).not.toContainText(
        "PRIVATE-APPENDIX-MARKER",
      );
    }
  });
});
