import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  NARROW_VIEWPORTS,
  expectNoHorizontalOverflow,
  expectNoOverlappingButtons,
} from "./narrow-width";

test("the open season note follows its marker when the timeline resizes", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto("/player-timeline");
  const season = page.getByRole("button", { name: /^S6 ·/ });
  const note = page.getByRole("note");
  if (isMobile) await season.tap();
  else await season.focus();
  await expect(note).toContainText("S6");

  async function expectNoteAtSeason() {
    const marker = (await season.boundingBox())!;
    const center = marker.x + marker.width / 2;
    const width = page.viewportSize()!.width;
    await expect
      .poll(async () => {
        const box = (await note.boundingBox())!;
        return (
          box.x >= 0 &&
          box.x <= center &&
          center <= box.x + box.width &&
          box.x + box.width <= width
        );
      })
      .toBe(true);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }

  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoteAtSeason();
  await page.setViewportSize({ width: 844, height: 390 });
  await expectNoteAtSeason();
  await page.locator("main").evaluate((main) => {
    main.style.maxWidth = "420px";
  });
  await expectNoteAtSeason();
});

for (const theme of ["light", "dark"]) {
  for (const participated of [false, true]) {
    test(`S6 shares the complete season background (${theme}, participated=${participated})`, async ({
      page,
      isMobile,
    }, info) => {
      const errors: string[] = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto(
        `/player-timeline?theme=${theme}${participated ? "&participated" : ""}`,
      );
      const s6 = page.getByRole(participated ? "link" : "button", {
        name: /^S6 ·/,
      });
      await s6.focus();
      const tip = page.getByRole("note");
      await expect(tip).toContainText("S6 · 星環脈衝");
      await expect(tip).toContainText("2021年5月8日 – 2021年6月20日");
      await expect(tip).toContainText(participated ? "\n參賽" : "未參賽");
      const visual = tip.locator('[aria-hidden="true"]');
      const field = `/themes/orbital-pulse/orbital-field-${theme}.svg`;
      await expect(visual).toHaveCSS("background-image", new RegExp(field));
      await expect(visual).toHaveCSS("background-size", "cover");
      await expect(visual).toHaveCSS("opacity", "0.4");
      await expect(page.locator(".page-heading")).toHaveCSS(
        "background-image",
        new RegExp(field),
      );
      const asset = await page.request.get(field);
      expect(asset.status()).toBe(200);
      expect(asset.headers()["content-type"]).toContain("image/svg+xml");
      expect(
        await page.evaluate(async (src) => {
          const image = new Image();
          image.src = src;
          await image.decode();
          return image.naturalWidth > 0 && image.naturalHeight > 0;
        }, field),
      ).toBe(true);
      const box = (await tip.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize()!.width);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      expect(
        (
          await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
            .analyze()
        ).violations,
      ).toEqual([]);
      await page.screenshot({
        path: info.outputPath(`s6-${theme}-${participated}.png`),
      });

      // Neighbouring seasons keep their own backgrounds, and S6 restores its
      // complete artwork on pointer, keyboard and touch interaction.
      for (const [season, artwork] of [
        [5, `/themes/prism-overture/prism-field-${theme}.svg`],
        [7, "/themes/graphite-arena/honeycomb.svg"],
      ] as const) {
        const neighbour = page.getByRole("button", {
          name: new RegExp(`^S${season} ·`),
        });
        await neighbour.focus();
        await expect(visual).toHaveCSS("background-image", new RegExp(artwork));
        await s6.focus();
        await expect(visual).toHaveCSS("background-image", new RegExp(field));
      }
      if (!participated) {
        await s6.blur();
        if (isMobile) {
          await s6.tap();
          await expect(s6).toHaveAttribute("aria-pressed", "true");
        } else {
          await s6.hover();
        }
        await expect(visual).toHaveCSS("background-image", new RegExp(field));
        await s6.focus();
        if (!isMobile) await page.mouse.move(0, 0);
        await page.keyboard.press("Enter");
      } else {
        await expect(s6).toHaveAttribute("href", "/tournaments/s6");
      }
      await page.keyboard.press("Escape");
      await expect(s6).toBeFocused();
      await expect(tip).toHaveCount(0);
      await expect(page.getByRole("status")).toBeEmpty();
      if (!participated) {
        await expect(s6).toHaveAttribute("aria-pressed", "false");
        await s6.press("Enter");
        await expect(s6).toHaveAttribute("aria-pressed", "true");
        await expect(tip).toContainText("S6");
      }
      expect(errors).toEqual([]);
    });
  }
}

test("Escape dismisses a hovered season without focusing it", async ({
  page,
}) => {
  await page.goto("/player-timeline");
  const s6 = page.getByRole("button", { name: /^S6 ·/ });
  const tip = page.getByRole("note");
  await s6.hover();
  await expect(tip).toContainText("S6");
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(s6).not.toBeFocused();
  await page.mouse.move(0, 0);
  await s6.hover();
  await expect(tip).toContainText("S6");
});

test("all seasons stay non-overlapping inside the narrow horizontal rail at 390px and 360px", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Narrow-width timeline rail check runs on mobile");
  for (const viewport of NARROW_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/player-timeline?all");
    const label = `${viewport.width}x${viewport.height}`;
    const region = page.locator("section").first();
    await expect(region.getByRole("button")).toHaveCount(11);
    await expectNoHorizontalOverflow(page, `player-timeline ${label}`);
    await expectNoOverlappingButtons(region, `player-timeline ${label}`);
  }
});
