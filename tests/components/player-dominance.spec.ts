import { test, expect } from "@playwright/test";

// Sidebar disclosure needs real layout measurements: hiding it must give space
// back to the SVG after the slide, with the control usable at either breakpoint.
test("the sidebar collapses responsively and preserves its controls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/player-dominance");
  // Exercise global hover/pressed motion rules in the isolated component page.
  await page.addStyleTag({
    content: `
      button:hover { transform: translateY(-2px); }
      button:active { transform: translateY(1px); }
    `,
  });
  const canvas = page.locator("svg[aria-label='Dominance graph']");
  const toggle = page.getByRole("button", {
    name: "Dominance graph",
    exact: true,
  });
  const sidebar = page.locator("aside");
  const layout = page.locator("[data-sidebar-expanded]");
  const search = page.getByRole("searchbox", { name: "Search players" });

  async function waitForSidebarMotion() {
    await layout.evaluate(async (element) => {
      await Promise.all(
        element.getAnimations().map((animation) => animation.finished),
      );
    });
  }

  async function expectToggleAtEdge(edge: "left" | "top") {
    await expect(toggle).toBeVisible();
    await toggle.hover();
    await expect(toggle).toHaveCSS("transform", "none");
    const geometry = await toggle.evaluate(
      (button, edge) => {
        const rect = button.getBoundingClientRect();
        const panel = button.parentElement!.getBoundingClientRect();
        return {
          edgeDistance:
            edge === "left"
              ? Math.abs(rect.x + rect.width / 2 - panel.left)
              : Math.abs(rect.y + rect.height / 2 - panel.top),
          inset: edge === "left" ? rect.top - panel.top : panel.right - rect.right,
          width: rect.width,
          height: rect.height,
        };
      },
      edge,
    );
    expect(geometry.edgeDistance).toBeLessThanOrEqual(1);
    expect(geometry.inset).toBeGreaterThanOrEqual(16);
    expect(geometry.width).toBe(geometry.height);
  }

  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await expect(sidebar).toHaveAttribute(
    "id",
    (await toggle.getAttribute("aria-controls"))!,
  );
  await expect(toggle).toHaveText("");
  await expect(toggle.locator("svg path")).toHaveAttribute("d", "m9 6 6 6-6 6");
  await expect(toggle).toHaveCSS("border-radius", "50%");
  await expectToggleAtEdge("left");
  await search.fill("Beta");
  const expandedWidth = await canvas.evaluate((svg) => svg.clientWidth);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await expect(sidebar).toHaveAttribute("inert", "");
  await waitForSidebarMotion();
  await expect(sidebar).toBeHidden();
  await expectToggleAtEdge("left");
  await expect
    .poll(() => canvas.evaluate((svg) => svg.clientWidth))
    .toBeGreaterThan(expandedWidth);
  await toggle.press("Enter");
  await waitForSidebarMotion();
  await expect(sidebar).not.toHaveAttribute("inert");
  await expect(search).toHaveValue("Beta");

  await page.setViewportSize({ width: 390, height: 844 });
  await expectToggleAtEdge("top");
  const expandedHeight = await canvas.evaluate((svg) => svg.clientHeight);
  await toggle.click();
  await waitForSidebarMotion();
  await expect(sidebar).toBeHidden();
  await expectToggleAtEdge("top");
  await expect
    .poll(() => canvas.evaluate((svg) => svg.clientHeight))
    .toBeGreaterThan(expandedHeight);
  await toggle.press("Space");
  await waitForSidebarMotion();
  await expect(search).toBeVisible();
  await expect(search).toHaveValue("Beta");
});

// Pending avatars must not block interaction; successful loads fade in and
// failed loads stay hidden. SVG events, motion and coordinates need a browser.
test("the graph pans and zooms before avatars finish, and keeps its view when they settle", async ({
  page,
}) => {
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = new Set<string>();
  await page.emulateMedia({ reducedMotion: "no-preference" });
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
    for (const avatar of await canvas.locator("image").all()) {
      await expect(avatar).toHaveCSS("opacity", "0");
    }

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
    const avatar = alpha.locator("image");
    await expect(avatar).toHaveAttribute("data-loaded", "true");
    await expect(avatar).toHaveCSS("animation-duration", "0.24s");
    await expect(avatar).toHaveCSS("opacity", "1");
    await page.waitForLoadState("load");
    const failedAvatar = canvas
      .getByRole("button", { name: /^Beta/ })
      .locator("image");
    await expect(failedAvatar).not.toHaveAttribute("href");
    await expect(failedAvatar).toHaveCSS("opacity", "0");
    await expect(canvas).toHaveAttribute("viewBox", view!);
    await expect(alpha).toHaveAttribute("aria-pressed", "true");

    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(avatar).toHaveCSS("animation-name", "none");
    await expect(avatar).toHaveCSS("opacity", "1");
  } finally {
    release();
    await page.unrouteAll({ behavior: "wait" });
  }
});
