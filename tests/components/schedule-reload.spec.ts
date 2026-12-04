import { expect, test, type Route } from "@playwright/test";
import type { ScheduleWorkspace } from "../../src/lib/schedule-reads";

function snapshot(version: number): ScheduleWorkspace {
  return {
    admin: false,
    serverNow: Date.now(),
    actorId: 676001,
    captain: false,
    ownTeamId: "00000000-0000-4000-8000-000000000001",
    requests: [],
    timetable: [],
    fixtures: [
      {
        id: "00000000-0000-4000-8000-000000000002",
        label: `Snapshot ${version}`,
        roundId: "synthetic-round",
        roundName: "Synthetic round",
        version,
        timeZone: "Asia/Taipei",
        scheduledAt: `2090-01-0${version}T08:00:00.000Z`,
        eligible: true,
        home: "Synthetic home",
        away: "Synthetic away",
        participant: true,
        ownAvailability: { version: 1, intervals: [] },
        roster: [],
        summary: [],
        unreported: 0,
        sameStart: [],
        referees: [],
        refereeNames: [],
        commentators: [],
        streamer: null,
        streamerName: null,
      },
    ],
  };
}

test("offers only future overlap suggestions and removes them when they start", async ({
  page,
}) => {
  // The device is an hour behind the schedule server.
  await page.clock.install({ time: new Date("2090-01-01T08:58:00Z") });
  await page.clock.pauseAt(new Date("2090-01-01T08:59:00Z"));
  const data = snapshot(3);
  data.serverNow = Date.parse("2090-01-01T09:59:00Z");
  data.captain = true;
  const intervals = ["08", "10", "11"].map((hour) => ({
    start: `2090-01-01T${hour}:00:00.000Z`,
    end: `2090-01-01T${hour}:30:00.000Z`,
  }));
  data.timetable = [
    { userId: data.actorId, username: "Captain", intervals },
    { userId: 2, username: "Teammate", intervals },
  ];
  await page.route("**/api/tournaments/synthetic/schedule/requests", (route) =>
    route.fulfill({ json: data }),
  );
  await page.goto("/schedule-selection?fixture");
  await page.getByRole("button", { name: "Reload schedule" }).click();
  const chips = page.locator(".schedule-overlap-chips").getByRole("button");
  await expect(chips).toHaveText([/18:00/, /19:00/]);
  await page.clock.fastForward(60_000);
  await expect(chips).toHaveText([/19:00/]);
  await chips.click();
  await expect(
    page.getByLabel("Proposed start: time (HH:mm)", { exact: true }),
  ).toHaveValue("19:00");
  await page.clock.fastForward(60 * 60_000);
  await expect(chips).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Team availability" }),
  ).toBeVisible();
});

test("filters deleted fixture history and shows an empty state only when nothing matches", async ({
  page,
}) => {
  const data = snapshot(1);
  data.admin = true;
  data.fixtures = [];
  data.requests = [
    {
      id: "deleted-request",
      fixtureId: null,
      label: "Deleted A vs B",
      basis: {
        scheduledAt: "2090-01-01T08:00:00.000Z",
        timeZone: "Asia/Taipei",
        homeTeamId: "home",
        awayTeamId: "away",
        homeCaptainId: 1,
        awayCaptainId: 2,
      },
      proposedAt: "2090-01-02T08:00:00.000Z",
      proposedTimes: ["2090-01-02T08:00:00.000Z"],
      availableProposedTimes: [],
      proposerId: 1,
      proposerName: "Synthetic captain",
      status: "expired",
      version: 1,
      decisionNote: null,
      updatedAt: "2090-01-01T08:00:00.000Z",
      canReview: true,
      history: [],
    },
  ];
  await page.route("**/api/tournaments/synthetic/schedule/requests", (route) =>
    route.fulfill({ json: data }),
  );
  await page.goto("/schedule-selection?fixture");
  await page
    .getByRole("button", { name: "Reload schedule", exact: true })
    .click();
  await expect(page.locator(".schedule-heading")).toHaveCount(0);
  const history = page.locator("summary").filter({ hasText: "Deleted A vs B" });
  const empty = page.getByText("No matching schedule requests.", {
    exact: true,
  });
  for (const status of ["pending", "approved", "expired", "all"]) {
    await page
      .getByRole("combobox", { name: "Request status", exact: true })
      .selectOption(status);
    const matching = status === "expired" || status === "all";
    await expect(history).toHaveCount(matching ? 1 : 0);
    await expect(empty).toHaveCount(matching ? 0 : 1);
  }
});

test("keeps review buttons aligned below the decision note", async ({
  page,
}, testInfo) => {
  const data = snapshot(1);
  const [fixture] = data.fixtures;
  const proposedAt = "2090-01-02T08:00:00.000Z";
  data.admin = true;
  data.requests = [
    {
      id: "pending-request",
      fixtureId: fixture.id,
      label: fixture.label,
      basis: {
        scheduledAt: fixture.scheduledAt!,
        timeZone: fixture.timeZone,
        homeTeamId: "home",
        awayTeamId: "away",
        homeCaptainId: 1,
        awayCaptainId: 2,
      },
      proposedAt,
      proposedTimes: [proposedAt],
      availableProposedTimes: [proposedAt],
      proposerId: 1,
      proposerName: "Synthetic captain",
      status: "pending",
      version: 1,
      decisionNote: null,
      updatedAt: "2090-01-01T08:00:00.000Z",
      canReview: true,
      history: [],
    },
  ];
  await page.route("**/api/tournaments/synthetic/schedule/requests", (route) =>
    route.fulfill({ json: data }),
  );
  const mobile = testInfo.project.name === "mobile";
  await page.goto(
    `/schedule-selection?fixture&review&theme=${mobile ? "dark" : "light"}`,
  );
  await page.getByRole("button", { name: "Reload schedule" }).click();
  const approve = page.getByRole("button", { name: "Approve schedule change" });
  const reject = page.getByRole("button", { name: "Reject schedule change" });
  const note = page.getByRole("textbox", { name: "Decision note" });
  await expect(approve).toBeVisible();
  const [approveBox, rejectBox, noteBox] = await Promise.all([
    approve.boundingBox(),
    reject.boundingBox(),
    note.boundingBox(),
  ]);
  expect(approveBox!.y).toBeGreaterThanOrEqual(noteBox!.y + noteBox!.height);
  expect(rejectBox!.y).toBeGreaterThanOrEqual(noteBox!.y + noteBox!.height);
  expect(approveBox!.height).toBe(rejectBox!.height);
  const times = page.locator(".schedule-review-times");
  await expect(times.locator("time")).toHaveCount(2);
  await expect(
    times.getByText("Official start", { exact: true }),
  ).toBeVisible();
  await expect(
    times.getByText("Proposed start", { exact: true }),
  ).toBeVisible();
  const [officialBox, proposedBox] = await Promise.all([
    times.locator("time").first().boundingBox(),
    times.locator("time").last().boundingBox(),
  ]);
  if (mobile) {
    expect(proposedBox!.y).toBeGreaterThan(
      officialBox!.y + officialBox!.height,
    );
  } else {
    expect(proposedBox!.x).toBeGreaterThan(officialBox!.x + officialBox!.width);
  }
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("lists every staff review match that meets the round and status filters", async ({
  page,
}) => {
  const data = snapshot(1);
  const [fixture] = data.fixtures;
  data.admin = true;
  data.fixtures = [
    fixture,
    { ...fixture, id: "other-pending", home: "Other pending team" },
    { ...fixture, id: "approved", home: "Approved team", roundId: "final", roundName: "Final" },
    { ...fixture, id: "no-request", home: "Team without request" },
  ];
  const proposedAt = "2090-01-02T08:00:00.000Z";
  data.requests = data.fixtures.slice(0, 3).map(({ id, label }) => ({
    id: `request-${id}`,
    fixtureId: id,
    label,
    basis: {
      scheduledAt: fixture.scheduledAt!,
      timeZone: fixture.timeZone,
      homeTeamId: "home",
      awayTeamId: "away",
      homeCaptainId: 1,
      awayCaptainId: 2,
    },
    proposedAt,
    proposedTimes: [proposedAt],
    availableProposedTimes: [proposedAt],
    proposerId: 1,
    proposerName: "Synthetic captain",
    status: id === "approved" ? "approved" : "pending",
    version: 1,
    decisionNote: null,
    updatedAt: "2090-01-01T08:00:00.000Z",
    canReview: true,
    history: [],
  }));
  await page.route("**/api/tournaments/synthetic/schedule/requests", (route) =>
    route.fulfill({ json: data }),
  );
  await page.goto("/schedule-selection?fixture&review");
  await page.getByRole("button", { name: "Reload schedule" }).click();
  const cards = page.getByRole("article");
  const status = page.getByRole("combobox", { name: "Request status" });
  await expect(cards).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Approve schedule change" })).toHaveCount(2);
  await expect(page.getByRole("combobox", { name: "Match", exact: true })).toHaveCount(0);

  await status.selectOption("all");
  await expect(cards).toHaveCount(4);
  await status.selectOption("approved");
  await expect(cards).toHaveCount(1);
  await expect(cards.getByRole("heading", { name: "Approved team vs Synthetic away" })).toBeVisible();

  const round = page.getByRole("combobox", { name: "Round", exact: true });
  await round.selectOption("synthetic-round");
  await expect(cards).toHaveCount(0);
  await expect(page.getByText("No matching schedule requests.")).toBeVisible();
  await status.selectOption("all");
  await expect(cards).toHaveCount(3);
});

for (const stale of ["success", "http-error", "network-error"] as const) {
  test(`ignores a late ${stale} after the newest schedule is shown`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const requests: Route[] = [];
    await page.route(
      "**/api/tournaments/synthetic/schedule/requests",
      (route) => {
        requests.push(route);
      },
    );
    await page.goto("/schedule-selection?fixture");
    const reload = page.getByRole("button", {
      name: "Reload schedule",
      exact: true,
    });
    await reload.click();
    await expect.poll(() => requests.length).toBe(1);
    await reload.click();
    await expect.poll(() => requests.length).toBe(2);
    await requests[1].fulfill({ json: snapshot(2) });
    const heading = page.locator(".schedule-heading");
    await expect(heading).toContainText("Snapshot 2");
    await expect(heading).toContainText("Jan 2, 2090");
    if (stale === "network-error") await requests[0].abort();
    else
      await requests[0].fulfill({
        status: stale === "http-error" ? 500 : 200,
        json: snapshot(1),
      });
    await page.evaluate(
      () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        ),
    );
    await expect(heading).toContainText("Snapshot 2");
    await expect(heading).toContainText("Jan 2, 2090");
    await expect(page.getByRole("alert")).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test("retains the newest reload error when an older success arrives, then retries", async ({
  page,
}) => {
  const requests: Route[] = [];
  await page.route(
    "**/api/tournaments/synthetic/schedule/requests",
    (route) => {
      requests.push(route);
    },
  );
  await page.goto("/schedule-selection?fixture");
  const reload = page.getByRole("button", {
    name: "Reload schedule",
    exact: true,
  });
  await reload.click();
  await expect.poll(() => requests.length).toBe(1);
  await reload.click();
  await expect.poll(() => requests.length).toBe(2);
  await requests[1].abort();
  await expect(page.getByRole("alert")).toHaveText(
    "Reload failed. Refresh before continuing.",
  );
  await requests[0].fulfill({ json: snapshot(1) });
  await page.evaluate(
    () =>
      new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      ),
  );
  await expect(page.getByRole("alert")).toHaveText(
    "Reload failed. Refresh before continuing.",
  );
  await expect(page.locator(".schedule-heading")).not.toContainText(
    "Snapshot 1",
  );
  await reload.click();
  await expect.poll(() => requests.length).toBe(3);
  await requests[2].fulfill({ json: snapshot(2) });
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.locator(".schedule-heading")).toContainText("Snapshot 2");
});
