import { test, expect } from "@playwright/test";
import { syntheticAwardWorkspace } from "../fixtures/award-workspace";

for (const draft of ["policy", "weeks"] as const) {
  test(`searching players with Enter keeps the ${draft} draft unsaved`, async ({
    page,
  }) => {
    const initial = syntheticAwardWorkspace(2);
    const writes: Record<string, unknown>[] = [];
    await page.route("**/api/admin/tournaments/synthetic/awards", (route) => {
      const command = route.request().postDataJSON();
      writes.push(command);
      return route.fulfill({
        json: {
          ...initial,
          policy: command.policy,
          weeks: command.weeks,
          version: initial.version + 1,
        },
      });
    });
    await page.goto("/award-manager?weeks=2");
    await page.getByText("Weeks and player Tiers", { exact: true }).click();
    const save = page.getByRole("button", { name: "Save configuration" });
    if (draft === "policy") {
      await page.getByLabel("Rating policy").selectOption("yumu-mra-v4");
    } else {
      await page.getByRole("button", { name: "Remove last week" }).click();
    }
    await expect(save).toBeEnabled();
    const search = page.getByRole("textbox", { name: "Search players" });
    await search.fill(draft === "policy" ? "Alpha" : "910001");
    await search.press("Enter");
    await expect(
      page.getByRole("link", { name: "OCLR profile for Synthetic Alpha" }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "OCLR profile for Synthetic Beta" }),
    ).toHaveCount(0);
    expect(writes).toHaveLength(0);
    await expect(save).toBeEnabled();
    await save.press("Enter");
    await expect(
      page.getByRole("status").filter({ hasText: "Saved." }),
    ).toBeVisible();
    expect(writes).toEqual([
      expect.objectContaining({
        action: "configure",
        policy: draft === "policy" ? "yumu-mra-v4" : initial.policy,
        weeks: draft === "weeks" ? initial.weeks.slice(0, 1) : initial.weeks,
      }),
    ]);
  });
}

for (const count of [2, 3]) {
  test(`removing selected week ${count} restores an existing report`, async ({
    page,
  }) => {
    let data = syntheticAwardWorkspace(count);
    const writes: Record<string, unknown>[] = [];
    await page.route("**/api/admin/tournaments/synthetic/awards", (route) => {
      const command = route.request().postDataJSON();
      writes.push(command);
      data = {
        ...data,
        weeks: command.weeks,
        version: data.version + 1,
        reports: data.reports.filter((report) =>
          command.weeks.some(
            (week: { number: number }) => week.number === report.number,
          ),
        ),
      };
      return route.fulfill({ json: data });
    });
    await page.goto(`/award-manager?weeks=${count}`);
    const review = page.getByRole("combobox", { name: "Review week" });
    await review.selectOption(String(count));
    await expect(page.locator(".award-table")).toHaveCount(1);
    await page.getByText("Weeks and player Tiers", { exact: true }).click();
    await page.getByRole("button", { name: "Remove last week" }).click();
    await page
      .getByRole("button", { name: "Save configuration" })
      .press("Enter");
    await expect(
      page.getByRole("status").filter({ hasText: "Saved." }),
    ).toBeVisible();
    expect(writes[0]).toMatchObject({
      action: "configure",
      expectedVersion: 1,
    });
    expect(data.weeks).toHaveLength(count - 1);
    await expect(review).toHaveValue("1");
    await expect(page.locator(".award-table")).toHaveCount(1);
    await expect(
      page.getByText("Configure award weeks before reviewing results.", {
        exact: true,
      }),
    ).toHaveCount(0);
  });
}

test("keeps a valid review week and retains it on a failed save, then handles no weeks", async ({
  page,
}) => {
  let data = syntheticAwardWorkspace(3);
  let fail = true;
  await page.route("**/api/admin/tournaments/synthetic/awards", (route) => {
    if (fail)
      return route.fulfill({
        status: 409,
        json: { error: "Award configuration changed. Refresh before saving." },
      });
    const command = route.request().postDataJSON();
    data = {
      ...data,
      weeks: command.weeks,
      version: data.version + 1,
      reports: data.reports.filter((report) =>
        command.weeks.some(
          (week: { number: number }) => week.number === report.number,
        ),
      ),
    };
    return route.fulfill({ json: data });
  });
  await page.goto("/award-manager?weeks=3");
  const review = page.getByRole("combobox", { name: "Review week" });
  await review.selectOption("2");
  await page.getByText("Weeks and player Tiers", { exact: true }).click();
  const remove = page.getByRole("button", { name: "Remove last week" });
  const save = page.getByRole("button", { name: "Save configuration" });
  await remove.click();
  await save.press("Enter");
  await expect(page.getByRole("alert")).toHaveText(
    "Award configuration changed. Refresh before saving.",
  );
  await expect(review).toHaveValue("2");
  await expect(page.locator(".award-table")).toHaveCount(1);
  fail = false;
  await save.press("Enter");
  await expect(
    page.getByRole("status").filter({ hasText: "Saved." }),
  ).toBeVisible();
  await expect(review).toHaveValue("2");
  await expect(page.locator(".award-table")).toHaveCount(1);
  await remove.click();
  await remove.click();
  await save.press("Enter");
  await expect(review.locator("option")).toHaveCount(0);
  await expect(page.locator(".award-table")).toHaveCount(0);
  await expect(
    page.getByText("Configure award weeks before reviewing results.", {
      exact: true,
    }),
  ).toBeVisible();
});

test("keeps the configuration draft when unpublishing an award", async ({
  page,
}) => {
  const data = syntheticAwardWorkspace(2);
  const report = data.reports[0];
  const writes: Record<string, unknown>[] = [];
  await page.route("**/api/admin/tournaments/synthetic/awards", (route) => {
    const command = route.request().postDataJSON();
    writes.push(command);
    return route.fulfill({
      json: {
        ...data,
        version: data.version + writes.length,
        policy: command.policy ?? data.policy,
        weeks: command.weeks ?? data.weeks,
        releases:
          command.action === "publish"
            ? [
                {
                  id: "release-1",
                  week: report.number,
                  fingerprint: report.fingerprint,
                },
              ]
            : [],
      },
    });
  });
  await page.goto("/award-manager?weeks=2");
  await page
    .getByRole("button", { name: "Approve & publish weekly awards" })
    .press("Enter");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Publish Week 1 awards", exact: true })
    .click();
  await expect(page.getByText("Published", { exact: true })).toBeVisible();

  await page.getByText("Weeks and player Tiers", { exact: true }).click();
  const policy = page.getByRole("combobox", { name: "Rating policy" });
  await policy.selectOption("yumu-mra-v4");
  await page.getByRole("button", { name: "Remove last week" }).click();
  await page.getByRole("button", { name: "Unpublish" }).press("Enter");
  await expect(page.getByText("Draft", { exact: true })).toBeVisible();
  await expect(policy).toHaveValue("yumu-mra-v4");
  await expect(page.getByRole("group", { name: "Week 2" })).toHaveCount(0);

  const save = page.getByRole("button", { name: "Save configuration" });
  await expect(save).toBeEnabled();
  await save.press("Enter");
  await expect(save).toBeDisabled();
  expect(writes[2]).toMatchObject({
    action: "configure",
    expectedVersion: 3,
    policy: "yumu-mra-v4",
    weeks: data.weeks.slice(0, 1),
  });
});
