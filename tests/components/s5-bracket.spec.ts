import { expect, test } from "@playwright/test";
test("S5 separates 24 preliminaries and displays all ten knockout matches with twelve reference paths", async ({
  page,
}, testInfo) => {
  await page.route("**/api/osu-images/avatar/**", (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"/>',
    }),
  );
  await page.goto("/s5-bracket");
  await expect(page.locator(".match-card")).toHaveCount(24);
  await expect(
    page.locator('[data-match-id="a1"] .team-monogram img').first(),
  ).toHaveAttribute(
    "src",
    new URL("/api/osu-images/avatar/5936405", page.url()).href,
  );
  await page.getByRole("button", { name: "Knockout", exact: true }).click();
  await expect(page.locator(".bracket-scroll .match-card")).toHaveCount(10);
  await expect(page.locator(".bracket-connectors path")).toHaveCount(12);
  await expect(page.locator('[data-match-id="gf"]')).toContainText("7");
  await expect(
    page.locator('[data-match-id="gf"] .team-monogram img').first(),
  ).toHaveAttribute(
    "src",
    new URL("/api/osu-images/avatar/7799707", page.url()).href,
  );
  await page.screenshot({
    path: testInfo.outputPath("light.png"),
    fullPage: true,
  });
  await page.evaluate(() => (document.documentElement.dataset.theme = "dark"));
  await page.screenshot({
    path: testInfo.outputPath("dark.png"),
    fullPage: true,
  });
});
