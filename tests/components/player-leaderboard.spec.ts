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

test("leaderboard motion pauses outside the viewport and respects reduced motion", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.route("**/api/osu-images/avatar/*", (route) => route.abort());
  await page.goto("/player-leaderboard?motion");

  const cards = page.getByRole("region", { name: /^#\d+ Synthetic player/ });
  await expect(cards).toHaveCount(50);
  const firstName = cards.first().locator('[data-marquee="true"]');
  const lastName = cards.last().locator('[data-marquee="true"]');
  await cards.first().scrollIntoViewIfNeeded();
  await expect(firstName).toHaveCSS("animation-play-state", "running");
  await expect(lastName).toHaveCSS("animation-play-state", "paused");
  await expect(lastName).toHaveCSS("will-change", "auto");

  const link = lastName.getByRole("link", {
    name: "Synthetic player 1 with a long display name for motion testing",
    exact: true,
  });
  await link.focus();
  await expect(link).toBeFocused();
  await expect(lastName).toHaveCSS("animation-play-state", "running");
  await expect(firstName).toHaveCSS("animation-play-state", "paused");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(lastName).toHaveCSS("animation-name", "none");
  await expect(lastName).toHaveCSS("will-change", "auto");

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page
    .getByRole("button", { name: "Compact table", exact: true })
    .click();
  const ratings = page
    .getByRole("table", { name: "Player leaderboard" })
    .locator('td[data-column="mra"][data-category]');
  await ratings.first().scrollIntoViewIfNeeded();
  await expect(ratings.first()).toHaveCSS("animation-play-state", "running");
  await expect(ratings.last()).toHaveCSS("animation-play-state", "paused");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(ratings.first()).toHaveCSS("animation-name", "none");
});

test("beatmap sort controls expose the direction of the displayed order", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 680 });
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
  if (isMobile) {
    // The sticky map name must leave a full statistic visible at either end.
    const space = await rows.first().evaluate((row) => {
      const scroller = row.closest(".table-scroll")!;
      const title = row.querySelector("th")!;
      const first = title.nextElementSibling!.getBoundingClientRect();
      const right = scroller.getBoundingClientRect().right;
      scroller.scrollLeft = scroller.scrollWidth;
      const last = row.lastElementChild!.getBoundingClientRect();
      const left = title.getBoundingClientRect().right;
      scroller.scrollLeft = 0;
      return Math.min(
        right - first.right,
        last.left - left,
        right - last.right,
      );
    });
    expect(space).toBeGreaterThanOrEqual(-1);
  }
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
