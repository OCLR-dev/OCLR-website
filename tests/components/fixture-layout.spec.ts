import { expect, test } from "@playwright/test";

test("updates an open fixture editor at kickoff and preserves its saved setting", async ({
  page,
}) => {
  const before = new Date("2030-02-01T11:59:00Z");
  await page.clock.install({ time: before });
  let submitted: { status: string; label: string } | undefined;
  await page.route("**/api/admin/tournaments/synthetic/matches", (route) => {
    submitted = route.request().postDataJSON();
    return route.fulfill({ json: {} });
  });
  await page.goto("/fixture-manager?timed");
  await page
    .getByRole("article", { name: "Synthetic target", exact: true })
    .getByRole("button", { name: "Manage fixture" })
    .click();
  const editor = page.getByRole("dialog");
  const status = editor.getByRole("combobox", { name: "Fixture status" });
  await expect(status).toHaveValue("scheduled");
  await editor
    .getByLabel("Fixture label", { exact: true })
    .fill("Synthetic renamed target");
  await page.clock.fastForward(60000);
  await expect(status).toHaveValue("in_progress");
  await editor.getByRole("button", { name: "Save fixture amendment" }).click();
  await expect
    .poll(() => submitted)
    .toMatchObject({ status: "scheduled", label: "Synthetic renamed target" });
});

test("gives the matchup space when the fixture list is narrow", async ({
  page,
}) => {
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

test("shows success on the repost button only after Discord confirms delivery", async ({
  page,
}) => {
  let delivered = false;
  let posts = 0;
  await page.route("**/matches/*/results*", (route) => {
    if (route.request().method() === "POST") {
      posts++;
      return route.fulfill({ json: {} });
    }
    return route.fulfill({
      json: { status: delivered ? "sent" : "pending", failure: null },
    });
  });
  await page.goto("/fixture-manager?published");
  const card = page.getByRole("article", { name: "Synthetic source" });
  const button = card.locator(".fixture-btn-repost");
  await expect(button).toHaveAccessibleName("Update result");
  await expect(button.locator("svg")).toBeVisible();
  await button.click();
  await expect(button).toHaveAccessibleName("Sending result…");
  await expect(button).toBeDisabled();
  delivered = true;
  await expect(button).toHaveAccessibleName("Sent successfully", {
    timeout: 10000,
  });
  await expect(button).toHaveAttribute("data-sent", "true");
  await expect(button).toBeEnabled();
  expect(posts).toBe(1);
});
