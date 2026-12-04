import { test, expect } from "@playwright/test";

test("exhibition matches do not offer a group filter", async ({ page }) => {
  await page.goto("/public-results");
  const stages = page.getByRole("group", { name: "Stage", exact: true });
  await stages.getByRole("button", { name: "Exhibition", exact: true }).click();
  await expect(
    page.getByRole("group", { name: "Groups", exact: true }),
  ).toHaveCount(0);
  await expect(page.locator("[data-match-id] h3")).toHaveText(
    "Exhibition rematch",
  );
});

test("selecting a group updates its bracket and standings without including rematches", async ({
  page,
}) => {
  await page.goto("/public-results");
  const groups = page.getByRole("group", { name: "Groups", exact: true });
  const cards = page.locator("[data-match-id] h3");
  await groups.getByRole("button", { name: /Group A/ }).click();
  await expect(cards).toHaveText("Group A match");
  await expect(page.getByRole("table", { name: "Group A" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Group B" })).toHaveCount(0);
  await groups.getByRole("button", { name: /Group B/ }).click();
  await expect(cards).toHaveText("Group B match");
  await groups.getByRole("button", { name: /All groups/ }).click();
  await expect(cards).toHaveCount(2);
});

test("recorded scores can be found by MP ID and narrowed by round", async ({
  page,
}) => {
  await page.goto("/public-results");
  const rows = page.locator(".event-matches tr[id]");
  const status = page.getByRole("combobox", {
    name: "Match publication status",
  });
  const search = page.getByRole("searchbox", { name: "Search matches" });
  await status.selectOption("recorded");
  await expect(rows).toHaveCount(2);
  await search.fill("12345");
  await expect(rows).toHaveCount(1);
  await expect(rows).toHaveAttribute("id", "row-group-a-match");
  await page
    .getByRole("combobox", { name: "Rounds" })
    .selectOption("exhibition");
  await expect(
    page.getByRole("cell", { name: "No matches in this view." }),
  ).toBeVisible();
  await search.fill("");
  await expect(rows).toHaveAttribute("id", "row-exhibition-rematch");
});

test("summary filters and time ordering work independently of the bracket", async ({
  page,
}) => {
  await page.goto("/public-results");
  const summary = page.locator("#match-information");
  const rows = summary.locator("tr[id]");
  const rowIds = () =>
    rows.evaluateAll((elements) => elements.map((row) => row.id));
  const sort = summary.getByRole("combobox", { name: "Sort by" });
  const group = summary.getByRole("combobox", { name: "Team group" });

  await sort.selectOption("latest");
  await expect
    .poll(rowIds)
    .toEqual([
      "row-group-b-match",
      "row-exhibition-rematch",
      "row-group-a-match",
      "row-knockout-rematch",
    ]);
  await group.selectOption({ label: "Group A" });
  await sort.selectOption("earliest");
  await expect
    .poll(rowIds)
    .toEqual([
      "row-group-a-match",
      "row-exhibition-rematch",
      "row-knockout-rematch",
    ]);
  await summary
    .getByRole("combobox", { name: "Rounds" })
    .selectOption("knockout");
  await summary
    .getByRole("combobox", { name: "Match publication status" })
    .selectOption("unconfirmed");
  await summary
    .getByRole("searchbox", { name: "Search matches" })
    .fill("Synthetic a");
  await expect(rows).toHaveAttribute("id", "row-knockout-rematch");
  await expect(page.locator("[data-match-id] h3")).toHaveText([
    "Group A match",
    "Group B match",
  ]);
});

test("standings columns align across groups and only overflowing names animate", async ({
  page,
}) => {
  await page.goto("/public-results?standings");
  const headers = (name: string) =>
    page
      .getByRole("table", { name })
      .getByRole("columnheader")
      .evaluateAll((cells) =>
        cells.map((cell) => {
          const { x, width } = cell.getBoundingClientRect();
          return { x, width };
        }),
      );
  await expect(page.getByRole("table")).toHaveCount(2);
  expect(await headers("Group B")).toEqual(await headers("Group A"));
  const longName = page.getByRole("link", { name: /deliberately long name/ });
  const track = longName.locator("[data-marquee-track]");
  await expect(track).toHaveAttribute("data-marquee", "true");
  await expect(track).not.toHaveCSS("animation-name", "none");
  await expect(longName).toHaveAttribute(
    "href",
    "/tournaments/synthetic/teams/c",
  );
  await expect(
    page
      .getByRole("link", { name: "Synthetic a" })
      .locator("[data-marquee-track]"),
  ).toHaveCSS("animation-name", "none");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(track).toHaveCSS("animation-name", "none");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
