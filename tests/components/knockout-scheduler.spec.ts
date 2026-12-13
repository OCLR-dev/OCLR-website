import { expect, test } from "@playwright/test";

test("random group pairings replace the prior preview before fixtures can be created", async ({
  page,
}) => {
  const requests: { action: string; pairs: string[][] }[] = [];
  const fingerprint = "a".repeat(64);
  await page.route(
    "**/api/admin/tournaments/synthetic/matches",
    async (route) => {
      const body = route.request().postDataJSON();
      requests.push(body);
      await route.fulfill({ json: { fingerprint, matches: [] } });
    },
  );

  await page.goto("/fixture-manager?view=bracket&groups=4");
  await page
    .getByText("Automatic knockout allocation", { exact: true })
    .click();
  const preview = page.getByRole("button", {
    name: "Preview knockout fixtures",
  });
  const create = page.getByRole("button", { name: "Create knockout fixtures" });
  const randomize = page.getByRole("button", {
    name: "Randomize group pairings",
  });
  await preview.click();
  await expect(create).toBeVisible();

  await page.evaluate(() => {
    Math.random = () => 0.9;
  });
  await randomize.click();
  await expect(
    page.getByRole("combobox", { name: "Group pairings" }),
  ).toHaveValue("2");
  await expect(create).toHaveCount(0);
  expect(requests).toHaveLength(1);

  await preview.click();
  await create.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm", exact: true })
    .click();
  await expect(page.getByText("Knockout fixtures created.")).toBeVisible();
  const drawn = [
    ["A", "D"],
    ["B", "C"],
  ];
  expect(requests).toMatchObject([
    {
      action: "preview_knockout",
      pairs: [
        ["A", "B"],
        ["C", "D"],
      ],
    },
    { action: "preview_knockout", pairs: drawn },
    {
      action: "create_knockout",
      pairs: drawn,
      expectedFingerprint: fingerprint,
    },
  ]);

  await page.goto("/fixture-manager?view=bracket&groups=2");
  await page
    .getByText("Automatic knockout allocation", { exact: true })
    .click();
  await expect(
    page.getByRole("combobox", { name: "Group pairings" }),
  ).toHaveValue("0");
  await expect(randomize).toHaveCount(0);
});

test("bracket deletion requires a closed selection and explicit confirmation", async ({
  page,
}) => {
  const requests: unknown[] = [];
  await page.route(
    "**/api/admin/tournaments/synthetic/matches",
    async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({ json: {} });
    },
  );
  await page.goto("/fixture-manager?view=bracket");
  await page.getByText("Delete knockout fixtures", { exact: true }).click();
  await page.getByRole("checkbox", { name: /Synthetic source/ }).check();
  await expect(page.getByRole("alert")).toContainText("Synthetic target");
  const remove = page.getByRole("button", { name: /Delete selected fixtures/ });
  await expect(remove).toBeDisabled();
  await page
    .getByRole("button", { name: "Select all unused fixtures" })
    .click();
  await remove.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("listitem")).toHaveCount(2);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  expect(requests).toHaveLength(0);
  await remove.click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("Deleted 2 knockout fixtures.")).toBeVisible();
  expect(requests).toEqual([
    {
      action: "delete_knockout",
      confirmed: true,
      knockoutStageId: "00000000-0000-4000-8000-000000000010",
      targets: [100, 101].map((n) => ({
        fixtureId: `00000000-0000-4000-8000-000000000${n}`,
        expectedVersion: 0,
        expectedAssignmentRevision: 0,
      })),
    },
  ]);
});

test("the playoff preview keeps dates optional and invalidates stale schedule edits", async ({
  page,
}) => {
  await page.route("**/api/admin/tournaments/s11/matches", (route) =>
    route.fulfill({ json: { fingerprint: "b".repeat(64), matches: [] } }),
  );
  await page.goto("/fixture-manager?view=bracket&groups=4&playoff");
  await page
    .getByText("Automatic knockout allocation", { exact: true })
    .click();
  await page.getByText("Suggested schedule", { exact: true }).click();
  const three = page.getByRole("button", { name: "3 weeks" });
  const four = page.getByRole("button", { name: "4 weeks" });
  const week4 = page.getByText("Week 4", { exact: true });
  await expect(three).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Sunday · W1 → W2 → L5 → L6")).toBeVisible();
  await expect(page.getByText("Saturday · L10 (LF)")).toBeVisible();
  await expect(week4).toHaveCount(0);
  await four.click();
  await expect(week4).toBeVisible();
  await expect(page.getByText("Saturday · W3 → L7 → L8")).toBeVisible();
  await three.click();
  await expect(week4).toHaveCount(0);
  await expect(page.getByText("Sunday · W3 → L9")).toBeVisible();
  await expect(page.getByRole("combobox", { name: /Mappool ·/ })).toHaveCount(
    3,
  );
  const request = page.waitForRequest(
    (req) => req.url().endsWith("/s11/matches") && req.method() === "POST",
  );
  await page.getByRole("button", { name: "Preview knockout fixtures" }).click();
  const fields = (await request).postDataJSON();
  expect(fields.roundIds).toEqual(
    [500, 501, 502].map((n) => `00000000-0000-4000-8000-000000000${n}`),
  );
  expect(fields.poolIds).toEqual(
    [600, 601, 602].map((n) => `00000000-0000-4000-8000-000000000${n}`),
  );
  expect(fields).not.toHaveProperty("schedule");
  const create = page.getByRole("button", { name: "Create knockout fixtures" });
  await expect(create).toBeVisible();
  await page.getByLabel("Start date", { exact: true }).fill("2099-01-01");
  await expect(create).toHaveCount(0);
  const gf = page.locator('input[aria-label="GF"]');
  await expect(gf).toHaveValue("2099-01-18T19:00");
  await four.click();
  await expect(gf).toHaveValue("2099-01-25T19:00");
  await gf.fill("2099-01-24T15:00");
  const preview = page.getByRole("button", {
    name: "Preview knockout fixtures",
  });
  await expect(preview).toBeDisabled();
  await gf.fill("2099-01-25T20:30");
  const timed = page.waitForRequest(
    (req) => req.url().endsWith("/s11/matches") && req.method() === "POST",
  );
  await preview.click();
  const { schedule } = (await timed).postDataJSON();
  expect(schedule.timeZone).toBe("Asia/Taipei");
  expect(schedule.matches).toHaveLength(14);
  expect(schedule.matches.at(-1)).toEqual({
    label: "GF",
    scheduledAt: "2099-01-25T12:30:00.000Z",
  });
  await expect(create).toBeVisible();
  await page.getByRole("button", { name: "Reset manual edits" }).click();
  await expect(create).toHaveCount(0);
  await expect(gf).toHaveValue("2099-01-25T19:00");
  await page
    .getByRole("combobox", { name: /Mappool ·/ })
    .first()
    .selectOption("");
  await expect(
    page.getByRole("button", { name: "Preview knockout fixtures" }),
  ).toBeDisabled();
});

test("the batch preview preserves saved times and only confirms edited or missing starts", async ({
  page,
}) => {
  const requests: unknown[] = [];
  await page.route("**/api/admin/tournaments/s11/matches", async (route) => {
    requests.push(route.request().postDataJSON());
    await route.fulfill({ json: {} });
  });
  await page.goto("/fixture-manager?view=bracket&playoff&allocated");
  await page.getByText("Automatic playoff schedule", { exact: true }).click();
  await page.getByLabel("Start date", { exact: true }).fill("2099-01-01");
  await expect(page.locator('input[aria-label="L1"]')).toHaveValue(
    "2099-01-03T17:00",
  );
  await expect(page.locator('input[aria-label="L3"]')).toBeDisabled();
  const recalculate = page.getByRole("checkbox", {
    name: "Recalculate saved start times for upcoming matches",
  });
  await recalculate.check();
  await expect(page.locator('input[aria-label="L1"]')).toHaveValue(
    "2099-01-03T19:00",
  );
  await recalculate.uncheck();
  const second = page.locator('input[aria-label="L2"]');
  await expect(second).toHaveValue("2099-01-03T20:00");
  await second.fill("2099-01-03T21:30");
  await page.getByRole("button", { name: "Save schedule" }).click();
  expect(requests).toHaveLength(0);
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Confirm" })
    .click();
  await expect(second).toHaveCount(0);
  expect(requests).toEqual([
    {
      action: "schedule_knockout",
      timeZone: "Asia/Taipei",
      confirmed: true,
      targets: [
        {
          fixtureId: "00000000-0000-4000-8000-000000000701",
          expectedVersion: 0,
          scheduledAt: "2099-01-03T13:30:00.000Z",
        },
      ],
    },
  ]);
});
