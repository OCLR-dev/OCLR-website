import { test, expect } from "@playwright/test";

// Sidebar disclosure needs real layout measurements: hiding it must give space
// back to the SVG, and the same control must remain usable across the breakpoint.
test("the sidebar collapses responsively and preserves its controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/player-dominance");
  const canvas = page.locator("svg[aria-label='Dominance graph']");
  const toggle = page.getByRole("button", {
    name: "Dominance graph",
    exact: true,
  });
  const sidebar = page.locator("aside");
  const search = page.getByRole("searchbox", { name: "Search players" });

  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar).toHaveAttribute(
    "id",
    (await toggle.getAttribute("aria-controls"))!,
  );
  await expect(toggle.getByText(">", { exact: true })).toBeVisible();
  await search.fill("Beta");
  const expandedWidth = await canvas.evaluate((svg) => svg.clientWidth);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(sidebar).toBeHidden();
  await expect(toggle.getByText("<", { exact: true })).toBeVisible();
  await expect
    .poll(() => canvas.evaluate((svg) => svg.clientWidth))
    .toBeGreaterThan(expandedWidth);
  await toggle.press("Enter");
  await expect(search).toHaveValue("Beta");

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(toggle.getByText("v", { exact: true })).toBeVisible();
  const expandedHeight = await canvas.evaluate((svg) => svg.clientHeight);
  await toggle.click();
  await expect(sidebar).toBeHidden();
  await expect(toggle.getByText("^", { exact: true })).toBeVisible();
  await expect
    .poll(() => canvas.evaluate((svg) => svg.clientHeight))
    .toBeGreaterThan(expandedHeight);
  await toggle.press("Space");
  await expect(search).toBeVisible();
  await expect(search).toHaveValue("Beta");
});

// The missing coverage is interaction while avatar HTTP requests are still
// pending. This needs a browser's SVG coordinates and pointer/wheel events.
test("the graph pans and zooms before avatars finish, and keeps its view when they settle", async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = new Set<string>();
  await page.route("**/api/osu-images/avatar/*", async (route) => {
    requested.add(route.request().url());
    await pending;
    if (route.request().url().endsWith("/102")) {
      await route.abort();
    } else {
      await route.fulfill({
        contentType: "image/svg+xml",
        headers: { "Cache-Control": "public, max-age=3600" },
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="red"/></svg>',
      });
    }
  });
  try {
    // Do not wait for window.load: pending image requests can hold it open.
    await page.goto("/player-dominance", { waitUntil: "domcontentloaded" });
    const canvas = page.locator("svg[aria-label='Dominance graph']");
    await expect(canvas).toBeVisible();
    await expect.poll(() => requested.size).toBe(2);
    await expect(canvas.locator("image[href]")).toHaveCount(0);

    await expect
      .poll(() =>
        canvas.evaluate((svg: SVGSVGElement) => {
          return (
            svg.viewBox.baseVal.width === svg.clientWidth &&
            svg.viewBox.baseVal.height === svg.clientHeight
          );
        }),
      )
      .toBe(true);
    const initial = await canvas.getAttribute("viewBox");
    const box = (await canvas.boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + 20;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y + 20, { steps: 4 });
    await page.mouse.up();
    await expect(canvas).not.toHaveAttribute("viewBox", initial!);

    const panned = await canvas.getAttribute("viewBox");
    await page.mouse.wheel(0, -200);
    await expect(canvas).not.toHaveAttribute("viewBox", panned!);
    const wheeled = await canvas.getAttribute("viewBox");
    await page.getByRole("button", { name: "Zoom in", exact: true }).click();
    await expect(canvas).not.toHaveAttribute("viewBox", wheeled!);

    const alpha = canvas.getByRole("button", { name: /^Alpha/ });
    await alpha.press("Enter");
    await expect(alpha).toHaveAttribute("aria-pressed", "true");
    const view = await canvas.getAttribute("viewBox");
    release();
    await expect(alpha.locator("image")).toHaveAttribute(
      "href",
      "/api/osu-images/avatar/101",
    );
    await page.waitForLoadState("load");
    await expect(canvas.getByRole("button", { name: /^Beta/ }).locator("image"))
      .not.toHaveAttribute("href");
    await expect(canvas).toHaveAttribute("viewBox", view!);
    await expect(alpha).toHaveAttribute("aria-pressed", "true");
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
});
