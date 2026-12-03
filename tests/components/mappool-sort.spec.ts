import { test, expect } from "@playwright/test";

const noMatches = "No beatmaps match these filters.";
const noReleases = "No beatmaps have been released for this pool.";

test("an unmatched search shows one filter notice and clearing it restores the maps", async ({
  page,
}) => {
  await page.route("https://assets.ppy.sh/**", (route) => route.abort());
  await page.goto("/mappool-sort");
  const search = page.getByRole("searchbox");
  await search.fill("No such synthetic track");
  await expect(page.getByText(noMatches, { exact: true })).toBeVisible();
  await expect(page.getByText(noReleases, { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Compact table", exact: true })
    .click();
  await expect(page.getByText(noMatches, { exact: true })).toBeVisible();
  await expect(page.getByText(noReleases, { exact: true })).toHaveCount(0);
  await expect(page.locator(".pool-summary")).toContainText("0 / 4");
  await search.fill("");
  await expect(page.locator("tbody tr")).toHaveCount(4);
  await expect(page.getByText(noMatches, { exact: true })).toHaveCount(0);
  await expect(page.getByText(noReleases, { exact: true })).toHaveCount(0);
});

test("a pool with no released maps shows the release notice in either view", async ({
  page,
}) => {
  await page.goto("/mappool-sort?empty");
  await expect(page.getByText(noReleases, { exact: true })).toBeVisible();
  await expect(page.getByText(noMatches, { exact: true })).toHaveCount(0);
  await page
    .getByRole("button", { name: "Compact table", exact: true })
    .click();
  await expect(page.getByText(noReleases, { exact: true })).toBeVisible();
  await expect(page.getByText(noMatches, { exact: true })).toHaveCount(0);
});

for (const sort of ["stars", "title"]) {
  test(`compact view preserves ${sort} order and detail navigation`, async ({
    page,
    isMobile,
  }) => {
    if (isMobile) await page.setViewportSize({ width: 390, height: 480 });
    await page.route("**/api/osu-images/{cover,list}/*", (route) =>
      route.abort(),
    );
    await page.goto("/mappool-sort");
    const sorting = page.getByRole("combobox", { name: "Sort Exhibition 1" });
    await sorting.selectOption(sort);
    const expected = [
      "map-entry-0-1",
      "map-entry-0-3",
      "map-entry-0-2",
      "map-entry-0-0",
    ];
    await expect(page.locator(".map-browse-card")).toHaveCount(4);
    expect(
      await page
        .locator(".map-browse-card")
        .evaluateAll((nodes) => nodes.map((n) => n.id)),
    ).toEqual(expected);
    await page
      .getByRole("button", { name: "Compact table", exact: true })
      .click();
    expect(
      await page
        .locator("tbody tr")
        .evaluateAll((nodes) => nodes.map((n) => n.id)),
    ).toEqual(expected);
    const opener = page.getByRole("button", { name: "View NM2: Alpha" });
    await opener.click();
    const dialog = page.getByRole("dialog");
    const title = dialog.getByRole("heading");
    await expect(title).toHaveText("Alpha");
    const previous = dialog.getByRole("button", { name: "Previous map" });
    const next = dialog.getByRole("button", { name: "Next map" });
    await expect(previous).toBeDisabled();
    await expect(next).toBeInViewport({ ratio: 1 });
    if (isMobile) {
      const body = dialog.locator(".map-dialog-body");
      await body.evaluate((node) => {
        node.scrollTop = node.scrollHeight;
      });
      await expect(body).not.toHaveJSProperty("scrollTop", 0);
      await expect(next).toBeInViewport({ ratio: 1 });
      await next.tap();
      await expect(body).toHaveJSProperty("scrollTop", 0);
    } else {
      await next.click();
    }
    await expect(title).toHaveText("Beta");
    await expect(previous).toBeInViewport({ ratio: 1 });
    await previous.click();
    await expect(title).toHaveText("Alpha");
    await dialog.getByRole("button", { name: "Close map details" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(opener).toBeFocused();
    const ids = await page
      .locator("[id]")
      .evaluateAll((nodes) => nodes.map((node) => node.id));
    expect(new Set(ids).size).toBe(ids.length);
    await sorting.selectOption("slot");
    expect(
      await page
        .locator("tbody tr")
        .evaluateAll((nodes) => nodes.map((n) => n.id)),
    ).toEqual([
      "map-entry-0-0",
      "map-entry-0-1",
      "map-entry-0-2",
      "map-entry-0-3",
    ]);
    await sorting.selectOption(sort);
    await page.getByRole("tab", { name: "NM", exact: true }).click();
    expect(
      await page
        .locator("tbody tr")
        .evaluateAll((nodes) => nodes.map((n) => n.id)),
    ).toEqual(["map-entry-0-1", "map-entry-0-0"]);
    await page.getByRole("searchbox").fill("Zeta");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.locator("tbody tr")).toHaveAttribute(
      "id",
      "map-entry-0-0",
    );
  });
}

test("modded SR updates compact order and FM restrictions remain in Details", async ({
  page,
}) => {
  await page.route("**/api/osu-images/{cover,list}/*", (route) =>
    route.abort(),
  );
  await page.goto("/mappool-sort?fm");
  await page
    .getByRole("combobox", { name: "Sort Exhibition 1" })
    .selectOption("stars");
  await page
    .getByRole("button", { name: "Compact table", exact: true })
    .click();
  await expect(page.locator("tbody tr").first()).toHaveAttribute(
    "id",
    "map-entry-0-1",
  );
  await page.getByRole("switch").check();
  await expect(page.locator("tbody tr").first()).toHaveAttribute(
    "id",
    "map-entry-0-3",
  );
  await expect(page.locator(".mappool-sheet")).not.toContainText(
    "Synthetic restriction: HD or HR",
  );
  await page.locator("#map-entry-0-4 .map-open-button").click();
  await expect(page.getByRole("dialog")).toContainText(
    "Synthetic restriction: HD or HR",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("switch").uncheck();
  await expect(page.locator("tbody tr").first()).toHaveAttribute(
    "id",
    "map-entry-0-1",
  );
});
