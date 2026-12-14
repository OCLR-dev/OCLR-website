import { expect, test, type Locator } from "@playwright/test";
import {
  NARROW_VIEWPORTS,
  expectNoHorizontalOverflow,
  expectReadableTableHeaders,
} from "./narrow-width";
test.use({ timezoneId: "Asia/Taipei" });
const slot = (hour: string) =>
  `button[data-start="2026-11-01T${hour}:00.000Z"]`;
async function expectUniformGrid(page: import("@playwright/test").Page) {
  const dimensions = await page
    .locator("[data-day] table")
    .evaluateAll((tables) =>
      tables.map((table) => {
        const heads = [...table.querySelectorAll("thead th[data-start]")].map(
          (cell) => cell.getBoundingClientRect().width,
        );
        const bodyCells = [...table.querySelectorAll("tbody td")].map(
          (cell) => {
            const r = cell.getBoundingClientRect();
            return [r.width, r.height];
          },
        );
        return {
          heads,
          bodyCells,
          rows: [...table.querySelectorAll("tbody tr")].map(
            (row) => row.getBoundingClientRect().height,
          ),
          targets: [...table.querySelectorAll("tbody td button")].map(
            (button) => {
              const r = button.getBoundingClientRect();
              return [r.width, r.height];
            },
          ),
        };
      }),
    );
  expect(dimensions.length).toBeGreaterThan(0);
  for (const day of dimensions) {
    const colWidth = day.heads[0];
    expect(colWidth).toBeGreaterThan(10);
    for (const width of day.heads)
      expect(Math.abs(width - colWidth)).toBeLessThan(1);
    for (const [width, height] of [...day.bodyCells, ...day.targets]) {
      expect(Math.abs(width - colWidth)).toBeLessThan(1);
      expect(Math.abs(height - 44)).toBeLessThan(1);
    }
    for (const height of day.rows)
      expect(Math.abs(height - 44)).toBeLessThan(1);
  }
}
for (const theme of ["light", "dark"]) {
  test(`${theme}: every time cell and player row keeps the same size when resized`, async ({
    page,
  }) => {
    for (const variant of [
      "captain&readonly",
      "captain&empty-own&long-names",
    ]) {
      await page.goto(`/schedule-selection?${variant}&theme=${theme}`);
      await page.getByRole("button", { name: "Overview", exact: true }).click();
      for (const width of [1280, 640, 320]) {
        await page.setViewportSize({ width, height: 900 });
        await expectUniformGrid(page);
      }
    }
    await page.locator(slot("11:00")).click();
    await expectUniformGrid(page);
  });
}
test("only Friday through the following Monday are offered across week navigation and Today", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-11-03T10:00:00Z") });
  await page.goto("/schedule-selection?captain");
  const shortcuts = page.getByRole("group", { name: "Week", exact: true });
  expect(
    await shortcuts
      .locator("button[aria-label]")
      .evaluateAll((buttons) =>
        buttons.map((b) => b.getAttribute("aria-label")),
      ),
  ).toEqual([
    "Friday, October 30, 2026",
    "Saturday, October 31, 2026",
    "Sunday, November 1, 2026",
    "Monday, November 2, 2026",
  ]);
  await expect(
    shortcuts.getByRole("button", { name: /Tuesday|Wednesday|Thursday/ }),
  ).toHaveCount(0);
  await shortcuts
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  const days = page
    .getByRole("region", { name: "Team availability", exact: true })
    .locator("section");
  expect(
    await days.evaluateAll((nodes) =>
      nodes.map((n) => n.getAttribute("data-day")),
    ),
  ).toEqual(["2026-10-30", "2026-10-31", "2026-11-01", "2026-11-02"]);
  await shortcuts
    .getByRole("button", { name: "Monday, November 2, 2026", exact: true })
    .click();
  const date = page.getByLabel("Week containing", { exact: true });
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await expect(date).toHaveValue("2026-11-09");
  await page
    .getByRole("button", { name: "Previous week", exact: true })
    .click();
  await expect(date).toHaveValue("2026-11-02");
  await date.fill("2026-11-04");
  await expect(date).toHaveValue("2026-11-06");
  await date.fill("2026-11-02");
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(date).toHaveValue("2026-11-06");
  const fridayEvening = page.locator(
    '[data-day="2026-11-06"] th[data-start="2026-11-06T10:00:00.000Z"]',
  );
  await expect(fridayEvening).toBeInViewport({ ratio: 1 });
  await shortcuts
    .getByRole("button", { name: "Overview", exact: true })
    .click();
  await expect(fridayEvening).toBeInViewport({ ratio: 1 });
});
test("hidden midweek records survive saving the four-day timetable", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/availability",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: { saved: true, version: 2 } });
    },
  );
  await page.goto("/schedule-selection?midweek&captain");
  await expect(page.getByLabel("Week containing", { exact: true })).toHaveValue(
    "2026-11-06",
  );
  await page.locator('button[data-start="2026-11-06T10:00:00.000Z"]').click();
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await page
    .getByRole("button", { name: "Save season timetable", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Saved");
  expect(writes[0].intervals).toEqual([
    { start: "2026-11-03T10:00:00.000Z", end: "2026-11-03T11:00:00.000Z" },
    { start: "2026-11-05T10:00:00.000Z", end: "2026-11-05T11:00:00.000Z" },
    { start: "2026-11-06T10:00:00.000Z", end: "2026-11-06T10:30:00.000Z" },
  ]);
});
for (const theme of ["light", "dark"]) {
  test(`${theme}: captain compares all eligible rows and saves only their own states`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const writes: Record<string, unknown>[] = [];
    await page.route(
      "**/api/tournaments/synthetic/player/availability",
      async (route) => {
        writes.push(route.request().postDataJSON());
        await route.fulfill({ json: { saved: true, version: 2 } });
      },
    );
    await page.goto(`/schedule-selection?captain&theme=${theme}`);
    const roster = page.getByRole("region", {
      name: "Team availability",
      exact: true,
    });
    const day = roster.locator('section[data-day="2026-11-01"]');
    await expect(day.locator("tbody th[scope='row']")).toHaveCount(3);
    await expect(
      day
        .locator("tbody th[scope='row']")
        .filter({ hasText: "Unreported player" }),
    ).toContainText("Not submitted");
    await expect(day.locator('tr[data-own="false"] button')).toHaveCount(0);
    const cell = day.locator(slot("10:00"));
    expect(
      await day
        .locator(slot("11:00"))
        .evaluate((element) => getComputedStyle(element).backgroundColor),
    ).toBe("rgba(0, 0, 0, 0)");
    await cell.click();
    await expect(cell).toHaveAccessibleName(/Unsure$/);
    await expect(
      page.getByText("Unsaved changes", { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(cell).toHaveAccessibleName(/Available$/);
    await cell.click();
    await page.getByRole("radio", { name: "UTC", exact: true }).check();
    await expect(cell).toHaveAccessibleName(/10:00 UTC · Unsure$/);
    await page.getByRole("radio", { name: "Local time", exact: true }).check();
    await page
      .getByRole("button", { name: "Save season timetable", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Saved");
    expect(writes).toHaveLength(1);
    expect(writes[0]).toEqual({
      action: "save_availability",
      expectedVersion: 1,
      requestKey: expect.any(String),
      intervals: [
        {
          start: "2026-11-01T10:00:00.000Z",
          end: "2026-11-01T10:30:00.000Z",
          status: "unsure",
        },
        { start: "2026-11-01T10:30:00.000Z", end: "2026-11-01T11:00:00.000Z" },
      ],
    });
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    await page.screenshot({
      path: info.outputPath(`timetable-${theme}.png`),
      fullPage: true,
    });
  });
  test(`${theme}: mouse and touch drag use the origin state over mixed cells and undo restores the stroke`, async ({
    page,
    isMobile,
  }) => {
    await page.goto(`/schedule-selection?captain&theme=${theme}`);
    const first = page.locator(slot("10:00")),
      last = page.locator(slot("11:00"));
    await first.click(); // Available -> Unsure.
    await last.scrollIntoViewIfNeeded();
    const a = (await first.boundingBox())!,
      b = (await last.boundingBox())!;
    if (isMobile) {
      const touch = await page.context().newCDPSession(page);
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: a.x + a.width / 2, y: a.y + a.height / 2 }],
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [{ x: b.x + b.width / 2, y: b.y + b.height / 2 }],
      });
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchEnd",
        touchPoints: [],
      });
      await touch.detach();
    } else {
      await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
      await page.mouse.down();
      await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {
        steps: 8,
      });
      await page.mouse.up();
    }
    for (const hour of ["10:00", "10:30", "11:00"])
      await expect(page.locator(slot(hour))).toHaveAccessibleName(/Unsure$/);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(first).toHaveAccessibleName(/Unsure$/);
    await expect(last).toHaveAccessibleName(/Not filled in$/);
    await first.focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(slot("10:30"))).toBeFocused();
    await page.keyboard.press("Space");
    await expect(page.locator(slot("10:30"))).toHaveAccessibleName(/Unsure$/);
  });
  test(`${theme}: read-only rows cannot edit; ordinary players retain only their own visibility`, async ({
    page,
    isMobile,
  }) => {
    await page.goto(`/schedule-selection?captain&readonly&theme=${theme}`);
    if (isMobile) {
      await expect(
        page
          .getByRole("region", { name: "Team availability", exact: true })
          .locator("tbody tr"),
      ).toHaveCount(3);
      await page.getByRole("button", { name: "Overview", exact: true }).click();
    }
    await expect(
      page
        .getByRole("region", { name: "Team availability", exact: true })
        .locator("tbody tr"),
    ).toHaveCount(12);
    await page
      .getByRole("button", { name: "Sunday, November 1, 2026", exact: true })
      .click();
    await expect(
      page
        .getByRole("region", { name: "Team availability", exact: true })
        .locator("tbody tr"),
    ).toHaveCount(3);
    await expect(page.locator("button[data-slot]")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Save season timetable", exact: true }),
    ).toHaveCount(0);
    await page.goto(`/schedule-selection?theme=${theme}`);
    await expect(
      page.getByRole("region", { name: "Team availability", exact: true }),
    ).toHaveCount(0);
    await expect(
      page.getByText("Synthetic teammate", { exact: true }),
    ).toHaveCount(0);
    if (isMobile) {
      await expect(
        page
          .getByRole("region", { name: "My availability", exact: true })
          .locator("tbody tr"),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "Overview", exact: true }).click();
    }
    await expect(
      page
        .getByRole("region", { name: "My availability", exact: true })
        .locator("tbody tr"),
    ).toHaveCount(4);
    await page
      .getByRole("button", { name: "Sunday, November 1, 2026", exact: true })
      .click();
    await expect(
      page
        .getByRole("region", { name: "My availability", exact: true })
        .locator("tbody tr"),
    ).toHaveCount(1);
  });
}
test("local/UTC midnight conversion retains draft instants", async ({
  page,
}) => {
  await page.goto("/schedule-selection?captain");
  await page.getByLabel("Week containing", { exact: true }).fill("2026-11-02");
  const monday = page.locator('button[data-start="2026-11-01T16:00:00.000Z"]');
  await monday.click();
  await expect(monday).toHaveAccessibleName(
    /2026-11-02 · 00:00 UTC\+8 · Available$/,
  );
  await page.getByRole("radio", { name: "UTC", exact: true }).check();
  await page.getByLabel("Week containing", { exact: true }).fill("2026-11-01");
  const sunday = page.locator('button[data-start="2026-11-01T16:00:00.000Z"]');
  await expect(sunday).toHaveAccessibleName(
    /2026-11-01 · 16:00 UTC · Available$/,
  );
});

test.describe("clock changes", () => {
  test.use({ timezoneId: "America/New_York" });
  test("clock-change dates keep equal cells while the actual slot count changes", async ({
    page,
  }) => {
    await page.goto("/schedule-selection?captain&readonly");
    for (const [date, expected] of [
      ["2026-11-01", [48, 48, 50, 48]],
      ["2026-03-08", [48, 48, 46, 48]],
    ] as const) {
      await page.getByLabel("Week containing", { exact: true }).fill(date);
      await page.getByRole("button", { name: "Overview", exact: true }).click();
      expect(
        await page
          .locator("[data-day] table")
          .evaluateAll((tables) =>
            tables.map(
              (table) => table.querySelectorAll("thead th[data-start]").length,
            ),
          ),
      ).toEqual(expected);
      await expectUniformGrid(page);
    }
  });
  test("repeated local hours have distinct offsets and edit different UTC instants", async ({
    page,
  }) => {
    const writes: Record<string, unknown>[] = [];
    await page.route(
      "**/api/tournaments/synthetic/player/availability",
      async (route) => {
        writes.push(route.request().postDataJSON());
        await route.fulfill({ json: { saved: true, version: 2 } });
      },
    );
    await page.goto("/schedule-selection?empty-own&captain");
    const early = page.locator('button[data-start="2026-11-01T05:30:00.000Z"]');
    const late = page.locator('button[data-start="2026-11-01T06:30:00.000Z"]');
    await expect(early).toHaveAccessibleName(/01:30 UTC-4 · Not filled in$/);
    await expect(late).toHaveAccessibleName(/01:30 UTC-5 · Not filled in$/);
    await late.click();
    await expect(early).toHaveAccessibleName(/Not filled in$/);
    await expect(late).toHaveAccessibleName(/Available$/);
    await page
      .getByRole("button", { name: "Save season timetable", exact: true })
      .click();
    await expect(page.getByRole("status")).toContainText("Saved");
    expect(writes[0].intervals).toEqual([
      { start: "2026-11-01T06:30:00.000Z", end: "2026-11-01T07:00:00.000Z" },
    ]);
  });
});
test("cycles every state, paints backwards and retries the same save", async ({
  page,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/availability",
    async (route) => {
      writes.push(route.request().postDataJSON());
      if (writes.length === 1) await route.abort();
      else await route.fulfill({ json: { saved: true, version: 2 } });
    },
  );
  await page.goto("/schedule-selection?captain");
  const first = page.locator(slot("10:00")),
    last = page.locator(slot("11:00"));
  await first.click();
  await first.click();
  await expect(first).toHaveAccessibleName(/Unavailable$/);
  await first.click();
  await expect(first).toHaveAccessibleName(/Not filled in$/);
  await first.click();
  await expect(first).toHaveAccessibleName(/Available$/);
  await last.click(); // Unfilled -> Available, then Unsure.
  await last.click();
  await first.scrollIntoViewIfNeeded();
  const a = (await last.boundingBox())!,
    b = (await first.boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await page.mouse.up();
  for (const hour of ["10:00", "10:30", "11:00"])
    await expect(page.locator(slot(hour))).toHaveAccessibleName(/Unsure$/);
  await page
    .getByRole("button", { name: "Save season timetable", exact: true })
    .click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page
    .getByRole("button", { name: "Save season timetable", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Saved");
  expect(writes[0]).toEqual(writes[1]);
});

for (const edit of ["add another slot", "undo the first edit"] as const) {
  test(`recovers a lost timetable receipt after choosing to ${edit}`, async ({
    page,
  }) => {
    const requests: {
      requestKey: string;
      expectedVersion: number;
      intervals: { start: string; end: string }[];
    }[] = [];
    await page.route(
      "**/api/tournaments/synthetic/player/availability",
      async (route) => {
        const body = route.request().postDataJSON();
        requests.push(body);
        // The first write committed version 2, but the connection dropped before the receipt arrived.
        if (requests.length === 1) return route.abort("connectionreset");
        if (body.requestKey === requests[0].requestKey) {
          expect(body).toEqual(requests[0]);
          return route.fulfill({ json: { saved: true, version: 2 } });
        }
        if (body.expectedVersion === 2)
          return route.fulfill({ json: { saved: true, version: 3 } });
        return route.fulfill({
          status: 409,
          json: { error: "Availability changed. Reload before saving." },
        });
      },
    );
    await page.goto("/schedule-selection?captain&empty-own");
    await page.getByLabel("Week containing").fill("2026-11-01");
    const save = page.getByRole("button", { name: "Save season timetable" });
    await page.locator(slot("10:00")).press("Space");
    await save.click();
    await expect(page.getByRole("alert")).toBeVisible();
    if (edit === "add another slot")
      await page.locator(slot("11:00")).press("Space");
    else await page.getByRole("button", { name: "Undo" }).click();
    await expect(save).toBeEnabled();
    await save.click();
    await expect.poll(() => requests.length).toBeGreaterThanOrEqual(2);
    expect(requests[1]).toEqual(requests[0]);
    await expect(page.getByRole("status")).toContainText("Saved");
    const expected =
      edit === "add another slot"
        ? [
            ...requests[0].intervals,
            {
              start: "2026-11-01T11:00:00.000Z",
              end: "2026-11-01T11:30:00.000Z",
            },
          ]
        : [];
    expect(requests).toHaveLength(3);
    expect(requests[2]).toMatchObject({
      expectedVersion: 2,
      intervals: expected,
    });
    expect(requests[2].requestKey).not.toBe(requests[0].requestKey);
    await expect(save).toBeDisabled();
  });
}

test("keeps the draft and surfaces a genuine version conflict without replaying rejected edits", async ({
  page,
}) => {
  const requests: {
    requestKey: string;
    expectedVersion: number;
    intervals: unknown[];
  }[] = [];
  const conflict = "Availability changed. Reload before saving.";
  await page.route(
    "**/api/tournaments/synthetic/player/availability",
    async (route) => {
      requests.push(route.request().postDataJSON());
      await route.fulfill({ status: 409, json: { error: conflict } });
    },
  );
  await page.goto("/schedule-selection?captain&empty-own");
  await page.getByLabel("Week containing").fill("2026-11-01");
  const save = page.getByRole("button", { name: "Save season timetable" });
  await page.locator(slot("10:00")).press("Space");
  await save.click();
  await expect(page.getByRole("alert")).toHaveText(conflict);
  await page.locator(slot("11:00")).press("Space");
  await save.click();
  await expect.poll(() => requests.length).toBe(2);
  await expect(page.getByRole("alert")).toHaveText(conflict);
  expect(requests[1].intervals).toHaveLength(2);
  expect(requests[1].expectedVersion).toBe(1);
  expect(requests[1].requestKey).not.toBe(requests[0].requestKey);
  await expect(page.getByRole("status")).toContainText("Unsaved changes");
});

test.describe("touch input on the timetable", () => {
  test.use({ hasTouch: true });

  async function point(button: Locator, id: number) {
    const box = (await button.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, id };
  }

  test("keeps a two-finger stroke with its first pointer and undoes it once", async ({
    page,
  }) => {
    await page.goto("/schedule-selection?captain");
    const first = page.locator(slot("10:00"));
    const last = page.locator(slot("11:00"));
    const extra = page.locator(slot("11:30"));
    await last.scrollIntoViewIfNeeded();
    const start = await point(first, 1);
    const end = await point(last, 1);
    const other = await point(extra, 2);
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [start],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [start, other],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [end, other],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(last).toHaveAccessibleName(/Available$/);
    await expect(extra).toHaveAccessibleName(/Not filled in$/);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await undo.click();
    await expect(first).toHaveAccessibleName(/Available$/);
    await expect(last).toHaveAccessibleName(/Not filled in$/);
    await expect(undo).toBeDisabled();
    await touch.detach();
  });

  test("only cancelling the active touch rolls back its preview", async ({
    page,
  }) => {
    await page.goto("/schedule-selection?captain");
    const first = page.locator(slot("10:00"));
    const last = page.locator(slot("11:00"));
    await first.click(); // Keep an earlier, unsaved edit when this stroke is cancelled.
    await last.scrollIntoViewIfNeeded();
    const touch = await page.context().newCDPSession(page);
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: [await point(first, 1)],
    });
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchMove",
      touchPoints: [await point(last, 1)],
    });
    await expect(last).toHaveAccessibleName(/Unsure$/);
    for (const event of ["pointercancel", "lostpointercapture"]) {
      await last.dispatchEvent(event, {
        pointerId: 9999,
        pointerType: "touch",
      });
      await expect(last).toHaveAccessibleName(/Unsure$/);
    }
    await touch.send("Input.dispatchTouchEvent", {
      type: "touchCancel",
      touchPoints: [],
    });
    await expect(last).toHaveAccessibleName(/Not filled in$/);
    await expect(first).toHaveAccessibleName(/Unsure$/);
    const undo = page.getByRole("button", { name: "Undo", exact: true });
    await undo.click();
    await expect(first).toHaveAccessibleName(/Available$/);
    await expect(undo).toBeDisabled();
    await touch.detach();
  });
});

test("Friday–Monday shortcuts and overview retain every unsaved instant", async ({
  page,
  isMobile,
}) => {
  const writes: Record<string, unknown>[] = [];
  await page.route(
    "**/api/tournaments/synthetic/player/availability",
    async (route) => {
      writes.push(route.request().postDataJSON());
      await route.fulfill({ json: { saved: true, version: 2 } });
    },
  );
  await page.goto("/schedule-selection?captain");
  const region = page.getByRole("region", {
    name: "Team availability",
    exact: true,
  });
  if (isMobile) {
    await expect(region.locator("section")).toHaveCount(1);
    await page.getByRole("button", { name: "Overview", exact: true }).click();
  }
  await expect(region.locator("section")).toHaveCount(4);
  await page.locator(slot("11:00")).click();
  await page
    .getByRole("button", { name: "Monday, November 2, 2026", exact: true })
    .click();
  await expect(region.locator("section")).toHaveCount(1);
  await expect(page.getByLabel("Week containing", { exact: true })).toHaveValue(
    "2026-11-02",
  );
  await page
    .getByRole("button", { name: "Sunday, November 1, 2026", exact: true })
    .click();
  await expect(page.locator(slot("11:00"))).toHaveAccessibleName(/Available$/);
  await page.getByRole("button", { name: "Overview", exact: true }).click();
  await expect(region.locator("section")).toHaveCount(4);
  await page
    .getByRole("button", { name: "Save season timetable", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Saved");
  expect(writes[0].intervals).toEqual([
    { start: "2026-11-01T10:00:00.000Z", end: "2026-11-01T11:30:00.000Z" },
  ]);
});
for (const theme of ["light", "dark"]) {
  test(`${theme}: narrow timetable keeps controls and optional help inside 320px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(`/schedule-selection?captain&theme=${theme}`);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
    const shortcuts = page.getByRole("group", { name: "Week", exact: true });
    await shortcuts
      .getByRole("button", { name: "Sunday, November 1, 2026", exact: true })
      .click();
    const selectedDay = (await shortcuts
      .locator('button[aria-pressed="true"]')
      .boundingBox())!;
    const strip = (await shortcuts.boundingBox())!;
    expect(selectedDay.x + selectedDay.width).toBeLessThanOrEqual(
      strip.x + strip.width + 1,
    );
    expect(selectedDay.x).toBeGreaterThanOrEqual(
      (await shortcuts
        .getByRole("button", { name: "Overview", exact: true })
        .boundingBox())!.x + 43,
    );
    await page.getByRole("button", { name: "Notes", exact: true }).click();
    await expect(page.getByRole("note")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("note")).not.toBeVisible();
    await expect(
      page.getByRole("button", { name: "Notes", exact: true }),
    ).toBeFocused();
  });
}

test("resizing keeps the selected day and its saved hour visible", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/schedule-selection?captain");
  const shortcuts = page.getByRole("group", { name: "Week", exact: true });
  await shortcuts
    .getByRole("button", { name: "Sunday, November 1, 2026", exact: true })
    .click();
  await page.setViewportSize({ width: 320, height: 900 });
  await expect(async () => {
    const selected = (await shortcuts
      .locator('button[aria-pressed="true"]')
      .boundingBox())!;
    const strip = (await shortcuts.boundingBox())!;
    expect(selected.x + selected.width).toBeLessThanOrEqual(
      strip.x + strip.width + 1,
    );
    const cell = (await page.locator(slot("10:00")).boundingBox())!;
    const region = (await page
      .getByRole("region", { name: "Team availability", exact: true })
      .boundingBox())!;
    expect(cell.x).toBeGreaterThanOrEqual(region.x + 107);
    expect(cell.x + cell.width).toBeLessThanOrEqual(region.x + region.width);
  }).toPass();
});

test("narrow mobile timetable defaults to single-day view without overflow at 390px and 360px", async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, "Narrow-width timetable default check runs on mobile");
  for (const viewport of NARROW_VIEWPORTS) {
    await page.setViewportSize(viewport);
    await page.goto("/schedule-selection?captain");
    const label = `${viewport.width}x${viewport.height}`;
    const region = page.getByRole("region", {
      name: "Team availability",
      exact: true,
    });
    await expect(region.locator("section")).toHaveCount(1);
    await expectNoHorizontalOverflow(page, `timetable ${label}`);
    await expectReadableTableHeaders(region, 72, `timetable ${label}`);
  }
});
