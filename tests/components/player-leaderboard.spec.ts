import { expect, test } from "@playwright/test";

for (const reset of [false, true]) {
  test(`MRA changes direction on the first click after ${reset ? "resetting another sort" : "opening the leaderboard"}`, async ({
    page,
  }) => {
    await page.route("**/api/osu-images/avatar/*", (route) => route.abort());
    await page.goto("/player-leaderboard");
    const cards = page.locator('[aria-label^="#"]');
    const mra = page
      .getByRole("toolbar")
      .getByRole("button", { name: "MRA", exact: true });
    const pp = page
      .getByRole("toolbar")
      .getByRole("button", { name: "pp", exact: true });
    await expect(cards).toHaveCount(3);
    await expect(mra).toHaveAccessibleDescription("Sorted descending");
    await expect(cards.first()).toHaveAttribute("aria-label", "#1 Synthetic 3");
    if (reset) {
      await pp.click();
      await pp.click();
      await expect(cards.first()).toHaveAttribute(
        "aria-label",
        "#3 Synthetic 1",
      );
      await pp.click();
      await expect(mra).toHaveAttribute("aria-pressed", "true");
      await expect(mra).toHaveAccessibleDescription("Sorted descending");
      await expect(pp).toHaveAccessibleDescription("");
      await expect(cards.first()).toHaveAttribute(
        "aria-label",
        "#1 Synthetic 3",
      );
    }
    await mra.click();
    await expect(cards.first()).toHaveAttribute("aria-label", "#3 Synthetic 1");
    await mra.click();
    await expect(cards.first()).toHaveAttribute("aria-label", "#1 Synthetic 3");
    // Selecting MRA from a different active column still starts descending.
    await pp.click();
    await pp.click();
    await expect(cards.first()).toHaveAttribute("aria-label", "#3 Synthetic 1");
    await mra.click();
    await expect(cards.first()).toHaveAttribute("aria-label", "#1 Synthetic 3");
    await mra.focus();
    await page.keyboard.press("Enter");
    await expect(mra).toBeFocused();
    await expect(mra).toHaveAccessibleDescription("Sorted ascending");
    await expect(cards.first()).toHaveAttribute("aria-label", "#3 Synthetic 1");
  });
}

test("beatmap sort controls expose the direction of the displayed order", async ({
  page,
}) => {
  await page.goto("/player-leaderboard?board=beatmap");
  const picks = page.getByRole("button", { name: "Picks", exact: true });
  const plays = page.getByRole("button", { name: "Plays", exact: true });
  const first = page
    .getByRole("region", { name: /^#\d+ Synthetic map/ })
    .first();
  await expect(picks).toHaveAccessibleDescription("Sorted descending");
  await expect(first).toHaveAccessibleName("#1 Synthetic map 3");
  await picks.press("Enter");
  await expect(picks).toHaveAccessibleDescription("Sorted ascending");
  await expect(page.getByRole("status")).toHaveText("Sorted ascending");
  await expect(first).toHaveAccessibleName("#2 Synthetic map 1");
  await plays.press("Enter");
  await expect(plays).toHaveAccessibleDescription("Sorted descending");
  await expect(picks).toHaveAccessibleDescription("");
  await expect(first).toHaveAccessibleName("#1 Synthetic map 3");

  // The same client state drives both views; table headers remain sortable.
  await page
    .getByRole("button", { name: "Compact table", exact: true })
    .click();
  const table = page.getByRole("table", { name: "Beatmap leaderboard" });
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(2);
  await expect(
    rows.first().getByRole("link", {
      name: "Synthetic artist - Synthetic map 3 [Synthetic difficulty]",
      exact: true,
    }),
  ).toBeVisible();
  await expect(rows.first().getByRole("rowheader")).toContainText(
    "NM1 · Test edition Final",
  );
  await expect(rows.first().locator('[data-column="fittedStars"]')).toHaveText(
    "—",
  );
  await expect(table.locator('th[data-column="plays"]')).toHaveAttribute(
    "aria-sort",
    "descending",
  );
  await table
    .getByRole("button", { name: "Plays", exact: true })
    .press("Enter");
  await expect(table.locator('th[data-column="plays"]')).toHaveAttribute(
    "aria-sort",
    "ascending",
  );
  await expect(rows.first().getByRole("rowheader")).toContainText(
    "Synthetic map 1",
  );
  await expect(
    rows.first().getByRole("link", {
      name: "Synthetic artist - Synthetic map 1 [Synthetic difficulty]",
      exact: true,
    }),
  ).toHaveAttribute("href", "https://osu.ppy.sh/beatmaps/990002");
  await page.getByRole("button", { name: "Rich Card", exact: true }).click();
  await expect(first).toHaveAccessibleName("#2 Synthetic map 1");
  await expect(plays).toHaveAccessibleDescription("Sorted ascending");
});
