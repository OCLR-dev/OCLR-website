import { test, expect } from "@playwright/test";

test("compares teammates' availability by time and carries overnight slots into the next day", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/schedule-selection?fixture&captain&overnight");
  const team = page.getByRole("region", { name: "Team availability" });
  await expect(
    team.getByRole("link", { name: "Season timetable" }),
  ).toHaveAttribute("href", "/tournaments/synthetic/player/availability");
  const table = team.getByRole("table");
  const ownRow = table.getByRole("row", { name: /Synthetic player You/ });
  const teammate = table.getByRole("row", { name: /Synthetic teammate/ });
  await expect(
    ownRow.getByRole("cell", { name: "18:30 · Available" }),
  ).toBeVisible();
  await expect(
    teammate.getByRole("cell", { name: "18:30 · Available" }),
  ).toBeVisible();
  await expect(
    teammate.getByRole("cell", { name: "20:00 · Unsure" }),
  ).toBeVisible();
  await expect(
    teammate.getByRole("cell", { name: "20:30 · Unavailable" }),
  ).toBeVisible();
  await expect(team.getByText("Not submitted", { exact: true })).toHaveCount(1);
  await expect(team.getByRole("progressbar")).toHaveAttribute("value", "2");
  await expect(
    page.getByRole("button", { name: "Save availability" }),
  ).toHaveCount(0);
  expect(
    await team.evaluate((node) => node.scrollWidth === node.clientWidth),
  ).toBe(true);
  if (isMobile) {
    const position = await ownRow.getByRole("rowheader").evaluate((header) => {
      const scrollport = header.closest<HTMLElement>(
        ".schedule-availability-table-scroll",
      )!;
      const before = header.getBoundingClientRect();
      scrollport.scrollLeft = 100;
      const after = header.getBoundingClientRect();
      return { width: before.width, before: before.left, after: after.left };
    });
    expect(position.width).toBeGreaterThan(100);
    expect(position.after).toBeCloseTo(position.before);
  }
  await team.getByLabel("Date", { exact: true }).fill("2026-11-02");
  await expect(
    teammate.getByRole("cell", {
      name: "00:00 · Partly filled or mixed states",
    }),
  ).toBeVisible();
  await expect(
    ownRow.getByRole("cell", { name: "00:00 · Not filled in" }),
  ).toBeVisible();
});

test("members see just their own saved timetable and the timetable link", async ({
  page,
}) => {
  await page.goto("/schedule-selection?fixture");
  const personal = page.getByRole("region", { name: "My availability" });
  await expect(
    personal.getByText("Synthetic player", { exact: true }),
  ).toBeVisible();
  await expect(
    personal.getByRole("link", { name: "Season timetable" }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Team availability" }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Send time proposal" }),
  ).toHaveCount(0);
});

test("clicking the team availability timeline sets a proposal without changing timetable entries", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/schedule-selection?fixture&captain");
  const date = page.getByLabel("Proposed start: date", { exact: true });
  const time = page.getByLabel("Proposed start: time (HH:mm)", { exact: true });
  const zoneLabels = page.locator(".schedule-proposal-form .zoned-date-zone");
  await expect(page.locator(".schedule-official-start")).toContainText(
    "Asia/Taipei (UTC+8)",
  );
  await expect(date).toBeVisible();
  await expect(page.locator(".schedule-calendar-root")).toHaveCount(0);
  await page
    .getByRole("button", { name: "Propose 20:00 UTC+8", exact: true })
    .click();
  await expect(date).toHaveValue("2026-11-01");
  await expect(time).toHaveValue("20:00");
  await expect(
    page.getByRole("button", { name: "Send time proposal" }),
  ).toBeEnabled();
  const chosenTime = await time.inputValue();
  expect(chosenTime).toBe("20:00");
  await page.getByRole("button", { name: "Add proposed time" }).click();
  const secondDate = page.getByLabel("Proposed time 2: date", { exact: true });
  await expect(secondDate).toHaveValue("");
  await expect(zoneLabels).toHaveText([
    "Asia/Taipei (UTC+8)",
    "Asia/Taipei (UTC+8)",
  ]);
  const [populated, blank] = await page
    .locator(".schedule-time-drafts .zoned-date-fields")
    .evaluateAll((rows) =>
      rows.map((row) =>
        Array.from(
          row.querySelectorAll("input, .zoned-date-zone, button"),
          (field) => {
            const { x, y, width, height } = field.getBoundingClientRect();
            return { x, width, centerY: y + height / 2 };
          },
        ),
      ),
    );
  expect(populated).toHaveLength(4);
  expect(blank).toHaveLength(4);
  populated.forEach(({ x, width }, index) => {
    expect(blank[index].x).toBeCloseTo(x);
    expect(blank[index].width).toBeCloseTo(width);
  });
  if (!isMobile) {
    for (const row of [populated, blank])
      row.forEach(({ centerY }) => expect(centerY).toBeCloseTo(row[0].centerY));
  }
  await secondDate.fill("2026-11-01");
  const alternative = page.getByLabel("Proposed time 2: time (HH:mm)", {
    exact: true,
  });
  await alternative.fill(chosenTime);
  await expect(page.getByRole("alert")).toContainText(
    "Choose distinct proposed times.",
  );
  await expect(
    page.getByRole("button", { name: "Send time proposal" }),
  ).toBeDisabled();
  await alternative.fill("21:30");
  await expect(
    page.getByRole("button", { name: "Send time proposal" }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Remove proposed time 2" }).click();
  await expect(alternative).toHaveCount(0);
  await expect(time).toHaveValue(chosenTime);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("an entered proposal uses its own offset across a clock change", async ({
  page,
}) => {
  await page.goto("/schedule-selection?fixture&captain&dst");
  const label = page.locator(".schedule-proposal-form .zoned-date-zone");
  await expect(page.locator(".schedule-official-start")).toContainText(
    "America/New_York (UTC-5)",
  );
  await expect(label).toHaveText("America/New_York (UTC-5)");
  await page
    .getByLabel("Proposed start: date", { exact: true })
    .fill("2026-07-01");
  await page
    .getByLabel("Proposed start: time (HH:mm)", { exact: true })
    .fill("20:00");
  await expect(label).toHaveText("America/New_York (UTC-4)");
});
