import { test, expect } from "@playwright/test";

test("Chinese UI labels and news dates remain readable at 320px", async ({
  page,
}) => {
  const width = 320;
  await page.setViewportSize({ width, height: 900 });
  await page.goto("/header?typography&locale=zh-Hant&appearance=retro-arcade");
  await expect(page.locator(".event-player-bio")).toBeVisible();
  const small = await page.locator(".themed-site").evaluate((root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const failures: string[] = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (
        !node.textContent?.trim() ||
        !parent ||
        !parent.checkVisibility() ||
        parent.closest('[aria-hidden="true"]')
      )
        continue;
      const size = parseFloat(getComputedStyle(parent).fontSize);
      if (size > 0 && size < 12)
        failures.push(`${parent.className}: ${size}: ${node.textContent}`);
    }
    return failures;
  });
  expect(small).toEqual([]);

  const newsDate = page.locator(".news-list time");
  await expect(newsDate).toBeVisible();
  await expect(newsDate).toHaveAttribute(
    "datetime",
    "2026-10-22T00:00:00+08:00",
  );
  await expect(newsDate).toHaveText("2026/10/22 00:00 (UTC+8)");
  const box = (await newsDate.boundingBox())!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(width);
});
