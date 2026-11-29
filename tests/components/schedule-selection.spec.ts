import { test, expect, type Page } from "@playwright/test";

async function selectRange(page: Page, mobile: boolean) {
  const calendar = page.locator(".schedule-calendar-root");
  await calendar.waitFor();
  await calendar.scrollIntoViewIfNeeded();
  const lane = page.locator('.schedule-day-lane[data-date="2026-11-01"]');
  const box = await lane.boundingBox();
  expect(box).toBeTruthy();
  const x = box!.x + box!.width / 2,
    y = box!.y + (box!.height * 20) / 24;
  if (mobile) {
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [{ x, y }],
    });
    await page.waitForTimeout(1100); // FullCalendar's actual long-press selection gesture.
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [{ x, y: y + box!.height / 24 }],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await touch.detach();
  } else {
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + box!.height / 24, { steps: 12 });
    await page.mouse.up();
  }
}

test("shows the captain's timetable with teammates and preserves each availability status", async ({
  page,
}) => {
  await page.goto("/schedule-selection?fixture&captain");
  const team = page.getByRole("region", { name: "Team availability" });
  await expect(
    team.getByRole("link", { name: "Season timetable" }),
  ).toHaveAttribute("href", "/tournaments/synthetic/player/availability");
  await expect(team.locator("li[data-own=true]")).toContainText("You");
  const teammate = team
    .locator(".schedule-availability-roster > li")
    .filter({ hasText: "Synthetic teammate" });
  await expect(teammate.getByText("Available", { exact: true })).toBeVisible();
  await expect(teammate.getByText("Unsure", { exact: true })).toBeVisible();
  await expect(
    teammate.getByText("Unavailable", { exact: true }),
  ).toBeVisible();
  await expect(team.getByText("Not submitted", { exact: true })).toHaveCount(1);
  await expect(team.getByRole("progressbar")).toHaveAttribute("value", "2");
  await expect(
    page.getByRole("button", { name: "Save availability" }),
  ).toHaveCount(0);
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

test("the collapsed calendar can set a proposal without changing timetable entries", async ({
  page,
  isMobile,
}) => {
  if (isMobile) await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/schedule-selection?fixture&captain");
  const disclosure = page.locator(".schedule-calendar-disclosure > summary");
  const date = page.getByLabel("Proposed start: date", { exact: true });
  const time = page.getByLabel("Proposed start: time (HH:mm)", { exact: true });
  await expect(date).toBeVisible();
  await expect(page.locator(".schedule-calendar-root")).toHaveCount(0);
  await disclosure.press("Enter");
  await expect(page.locator(".schedule-own")).toHaveCount(1);
  await expect(page.locator(".schedule-teammate")).toHaveCount(1);
  await selectRange(page, isMobile);
  await expect(date).toHaveValue("2026-11-01");
  await expect(
    page.getByRole("button", { name: "Send time proposal" }),
  ).toBeEnabled();
  const chosenTime = await time.inputValue();
  expect(chosenTime).not.toBe("");
  await expect(page.locator(".schedule-own")).toHaveCount(1);
  await disclosure.press("Enter");
  await expect(page.locator(".schedule-calendar-root")).toHaveCount(0);
  await expect(date).toHaveValue("2026-11-01");
  await expect(time).toHaveValue(chosenTime);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
