import { expect, test } from "@playwright/test";

test("gives the matchup space when the fixture list is narrow", async ({ page }) => {
  await page.goto("/fixture-manager");
  const card = page.getByRole("article", { name: "Synthetic source" });
  await expect(card).toBeVisible();
  await page.locator(".fixture-workspace").evaluate((element) => {
    element.style.maxWidth = "780px";
  });

  const [row, matchup, actions] = await Promise.all([
    card.boundingBox(),
    card.locator(".fixture-matchup-zone").boundingBox(),
    card.locator(".fixture-actions").boundingBox(),
  ]);
  expect(matchup!.width).toBeGreaterThan(row!.width / 2);
  expect(actions!.y).toBeGreaterThanOrEqual(matchup!.y + matchup!.height);
  expect(actions!.x + actions!.width).toBeLessThanOrEqual(row!.x + row!.width);
});
