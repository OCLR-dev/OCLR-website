import { expect, test } from "@playwright/test";

const drawers = [
  {
    name: "player message board",
    path: "/event-players?preview",
    trigger: "Message board · Subset Player 001",
    panel: 'aside[role="dialog"]',
    dismiss: "escape",
  },
  {
    name: "published mappool comments",
    path: "/mappool-actions?published&discussion",
    trigger: "Comments (1)",
    panel: 'aside[aria-label="Comments (1)"], aside[aria-label="Comments (0)"]',
    dismiss: "backdrop",
  },
] as const;

for (const drawer of drawers) {
  test(`${drawer.name} slides in and out and returns focus`, async ({
    page,
  }) => {
    await page.route("**/api/**/comments", (route) =>
      route.fulfill({ json: [] }),
    );
    await page.route("**/api/**/replays", (route) =>
      route.fulfill({ json: [] }),
    );
    await page.route("**/api/osu-images/**", (route) => route.abort());
    await page.goto(drawer.path);

    const trigger = page.getByRole("button", {
      name: drawer.trigger,
      exact: true,
    });
    const panel = page.locator(drawer.panel);
    const entrance = await trigger.evaluate(
      async (button: HTMLButtonElement, selector) => {
        button.click();
        await new Promise(requestAnimationFrame);
        const aside = document.querySelector(selector);
        const motion = aside?.getAnimations()[0];
        if (!aside || !motion)
          throw new Error("Drawer entrance did not animate.");

        motion.currentTime = 0;
        const start = aside.getBoundingClientRect().left;
        motion.finish();
        const end = aside.getBoundingClientRect();
        return { distance: start - end.left, width: end.width };
      },
      drawer.panel,
    );
    expect(entrance.distance).toBeCloseTo(entrance.width);
    await expect(panel).toBeInViewport();

    const exit = await panel.evaluate((aside, dismiss) => {
      if (dismiss === "escape")
        window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      else (aside.previousElementSibling as HTMLElement).click();
      const motion = aside.getAnimations()[0];
      if (!motion) throw new Error("Drawer exit did not animate.");

      motion.currentTime = 0;
      const start = aside.getBoundingClientRect();
      motion.finish();
      return {
        distance: aside.getBoundingClientRect().left - start.left,
        width: start.width,
      };
    }, drawer.dismiss);
    expect(exit.distance).toBeCloseTo(exit.width);
    await expect(panel).toHaveCount(0);
    await expect(page.locator("button:focus")).toHaveAccessibleName(
      drawer.dismiss === "escape" ? drawer.trigger : "Comments (0)",
    );
  });
}
