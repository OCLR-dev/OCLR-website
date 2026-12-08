import { expect, test } from "@playwright/test";

test("updates the organizer template separately and loads it back into the round draft", async ({
  page,
}) => {
  const templateWrites: unknown[] = [];
  const roundWrites: unknown[] = [];
  await page.route("**/key-rules-template", async (route) => {
    const body = route.request().postDataJSON();
    templateWrites.push(body);
    await route.fulfill({ json: { revision: 1, items: body.items } });
  });
  await page.route("**/rounds/*/key-rules", async (route) => {
    const body = route.request().postDataJSON();
    roundWrites.push(body);
    await route.fulfill({ json: { revision: 3, items: body.items } });
  });
  await page.goto("/round-referee-policy?key-rules-template");

  const details = page.getByLabel("Rule item description 1");
  await details.fill("Updated template timer");
  await page.getByRole("button", { name: "Update organizer template", exact: true }).click();
  const confirm = page.getByText("Use these rules as the organizer template for this edition?");
  await expect(confirm).toBeVisible();
  expect(templateWrites).toHaveLength(0);
  await confirm.locator("..").getByRole("button", { name: "Update organizer template" }).click();
  await expect(page.getByRole("status")).toHaveText("Organizer template updated.");
  expect(templateWrites).toEqual([{
    expectedRevision: 0,
    confirmed: true,
    items: [{ id: "timer", title: "Timer", content: "Updated template timer" }],
  }]);
  expect(roundWrites).toHaveLength(0);

  await page.getByRole("button", { name: "Revert", exact: true }).click();
  await expect(details).toHaveValue("Saved round timer");
  await page.getByRole("button", { name: "Load organizer template", exact: true }).click();
  await page.getByRole("button", { name: "Replace draft", exact: true }).click();
  await expect(details).toHaveValue("Updated template timer");
  expect(roundWrites).toHaveLength(0);

  await page.getByRole("button", { name: "Save key rules", exact: true }).click();
  await expect(page.getByRole("status")).toHaveText("Round key rules saved.");
  expect(roundWrites).toEqual([{
    expectedRevision: 2,
    items: [{ id: "timer", title: "Timer", content: "Updated template timer" }],
  }]);
});
