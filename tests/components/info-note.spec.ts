import { test, expect } from "@playwright/test";

test("explanations support keyboard activation and dismissal", async ({
  page,
}) => {
  await page.goto("/info-note");
  const outside = page.getByRole("button", { name: "Outside" });
  const hint = page.getByRole("button", {
    name: "Player statistics explanation",
  });
  const note = page.getByText("Team results use recorded scores.");
  await outside.focus();
  await outside.press("Shift+Tab");
  await expect(hint).toBeFocused();
  await expect(note).toBeHidden();
  await hint.press("Enter");
  await expect(note).toBeVisible();
  await hint.press("Tab");
  await expect(outside).toBeFocused();
  await expect(note).toBeVisible();
  await outside.press("Escape");
  await expect(note).toBeHidden();
});

test("hover previews can be pinned by clicking and dismissed outside", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/info-note");
  const hint = page.getByRole("button", {
    name: "Player statistics explanation",
  });
  const note = page.getByRole("note", {
    name: "Player statistics explanation",
  });
  await hint.hover();
  await expect(note).toBeVisible();
  await note.hover();
  await expect(note).toBeVisible();
  await page.mouse.move(0, 0);
  await expect(note).toBeHidden();

  await hint.hover();
  await hint.click();
  await page.mouse.move(0, 0);
  await page.clock.fastForward(200);
  await expect(note).toBeVisible();
  await page.getByRole("button", { name: "Outside" }).click();
  await expect(note).toBeHidden();
});
for (const theme of ["light", "dark"]) {
  test(`notes remain visible in separate boxes (${theme})`, async ({
    page,
  }) => {
    await page.goto("/info-note");
    await page
      .locator("html")
      .evaluate((el, value) => el.setAttribute("data-theme", value), theme);
    await expect(page.getByText("Supplementary explanation")).toBeVisible();
    await expect(page.getByText("Coverage details")).toBeVisible();
    await expect(page.getByRole("status")).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Notes", exact: true }),
    ).toHaveCount(0);
    for (const note of await page
      .getByRole("note")
      .filter({ visible: true })
      .all()) {
      const box = await note.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(
        page.viewportSize()!.width,
      );
    }
  });
}
