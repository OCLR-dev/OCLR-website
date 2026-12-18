import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import {
  filterScheduleFixtures,
  ScheduleManager,
} from "../../src/components/schedule-manager";
import {
  buildQuickDates,
  countAvailableAt,
  findBestOverlapSlots,
} from "../../src/lib/schedule-overlap";
import type { ScheduleWorkspace } from "../../src/lib/schedule-reads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));

const baseWorkspace: ScheduleWorkspace = {
  admin: false,
  serverNow: Date.parse("2026-12-01T00:00:00Z"),
  actorId: 1001,
  captain: true,
  ownTeamId: "team-a",
  requests: [],
  timetable: [
    {
      userId: 1001,
      username: "CaptainA",
      intervals: [
        {
          start: "2026-12-03T11:00:00.000Z",
          end: "2026-12-03T14:00:00.000Z",
        },
      ],
    },
    {
      userId: 1002,
      username: "PlayerB",
      intervals: [
        {
          start: "2026-12-03T12:00:00.000Z",
          end: "2026-12-03T14:00:00.000Z",
        },
      ],
    },
    {
      userId: 1003,
      username: "PlayerC",
      intervals: [],
    },
  ],
  fixtures: [
    {
      id: "fixture-1",
      label: "SF 2",
      roundId: "round-sf",
      roundName: "Semifinals",
      version: 1,
      timeZone: "Asia/Shanghai",
      scheduledAt: "2026-12-02T12:00:00.000Z",
      eligible: true,
      home: "Snowfield",
      away: "Dawn",
      participant: true,
      ownAvailability: { version: 1, intervals: [] },
      roster: [],
      summary: [],
      unreported: 1,
      sameStart: [],
      referees: [9001, 9003],
      refereeNames: ["Ref A", "Ref B"],
      commentators: [],
      streamer: 9002,
      streamerName: "Stream A",
    },
  ],
};

describe("schedule overlap helpers and redesigned ScheduleManager UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("only suggests starts strictly after the current instant", () => {
    const intervals = [
      { start: "2026-12-01T09:00:00Z", end: "2026-12-01T09:30:00Z" },
      { start: "2026-12-02T10:30:00Z", end: "2026-12-02T11:00:00Z" },
      { start: "2026-12-02T12:00:00Z", end: "2026-12-02T12:30:00Z" },
    ];
    const best = findBestOverlapSlots(
      [{ userId: 1, username: "Captain", intervals }],
      "Asia/Shanghai",
      "2026-12-04T09:00:00Z",
      3,
      Date.parse("2026-12-02T10:30:00Z"),
    );
    expect(best.map((slot) => slot.start)).toEqual([
      "2026-12-02T12:00:00.000Z",
    ]);
  });

  it("keeps a future report in the search when fourteen old dates are closer to the match", () => {
    const future = Date.parse("2026-12-31T09:00:00Z");
    const starts = [
      ...Array.from({ length: 14 }, (_, day) =>
        Date.UTC(2026, 10, 18 + day, 9),
      ),
      future,
    ];
    const intervals = starts.map((start) => ({
      start: new Date(start).toISOString(),
      end: new Date(start + 30 * 60_000).toISOString(),
    }));
    const best = findBestOverlapSlots(
      [{ userId: 1, username: "Captain", intervals }],
      "Asia/Shanghai",
      "2026-12-03T09:00:00Z",
      3,
      Date.parse("2026-12-02T10:30:00Z"),
    );
    expect(best.map((slot) => slot.start)).toEqual([
      new Date(future).toISOString(),
    ]);
  });

  it("computes best overlap suggestions, counts, and quick dates accurately", () => {
    const members = baseWorkspace.timetable!;
    const best = findBestOverlapSlots(
      members,
      "Asia/Shanghai",
      "2026-12-02T12:00:00.000Z",
      3,
      baseWorkspace.serverNow,
    );
    expect(best.length).toBeGreaterThanOrEqual(2);
    expect(best[0].start).toBe("2026-12-03T12:00:00.000Z");
    expect(best[0].available).toBe(2);
    expect(best[0].total).toBe(3);

    const count = countAvailableAt(members, "2026-12-03T12:00:00.000Z");
    expect(count).toEqual({
      available: 2,
      unsure: 0,
      unavailable: 0,
      total: 3,
    });

    const dates = buildQuickDates(
      members,
      "2026-12-03",
      "2026-12-02T12:00:00.000Z",
      "Asia/Shanghai",
    );
    expect(dates).toContain("2026-12-02");
    expect(dates).toContain("2026-12-03");
  });

  it("omits FullCalendar disclosure and renders stepper, best-overlap chips, and interactive timeline for captains", () => {
    const html = renderToStaticMarkup(
      <ScheduleManager slug="s11" data={baseWorkspace} />,
    );

    expect(html).not.toContain("schedule-calendar-disclosure");
    expect(html).not.toContain("Schedule calendar");
    expect(html).toContain('aria-label="Reschedule progress"');
    expect(html).toContain("Best team overlap");
    expect(html).toContain("2/3");
    expect(html).toContain("Click a time slot to propose it");
    expect(html).toContain('data-pick-start="2026-12-03T12:00:00.000Z"');
    expect(html).toContain('aria-label="Date shortcuts"');
    expect(html).not.toContain("Enter both a date and a time.");
  });

  it("shows staff all request statuses on the tournament page and pending requests in the review queue", () => {
    const data = { ...baseWorkspace, admin: true, captain: false };
    const page = renderToStaticMarkup(
      <ScheduleManager slug="s11" data={data} />,
    );
    const queue = renderToStaticMarkup(
      <ScheduleManager slug="s11" data={data} review />,
    );

    expect(page).toContain('value="all" selected=""');
    expect(queue).toContain('value="pending" selected=""');
  });

  it("opens the linked fixture in the authorized workspace, including for captains with staff access", () => {
    const first = baseWorkspace.fixtures[0];
    const data = {
      ...baseWorkspace,
      admin: true,
      fixtures: [first, { ...first, id: "fixture-2", home: "Next opponent" }],
    };
    const html = renderToStaticMarkup(
      <ScheduleManager slug="s11" data={data} initialFixtureId="fixture-2" />,
    );
    expect(html).toContain('value="fixture-2" selected=""');
    expect(html).toContain("schedule-editor panel");
  });

  it("identifies the next responder only on the captain's active matches in the match selector", () => {
    const fixture = baseWorkspace.fixtures[0];
    const fixtures = [
      "incoming",
      "outgoing",
      "staff",
      "expired",
      "unrelated",
    ].map((id) => ({
      ...fixture,
      id,
      participant: id !== "unrelated",
    }));
    const requests: ScheduleWorkspace["requests"] = fixtures.map(({ id }) => ({
      id: `request-${id}`,
      fixtureId: id,
      label: fixture.label,
      basis: {
        scheduledAt: "2026-12-02T12:00:00.000Z",
        timeZone: fixture.timeZone,
        homeTeamId: "team-a",
        awayTeamId: "team-b",
        homeCaptainId: 1001,
        awayCaptainId: 2001,
      },
      proposedAt: "2026-12-03T12:00:00.000Z",
      proposedTimes: ["2026-12-03T12:00:00.000Z"],
      availableProposedTimes: ["2026-12-03T12:00:00.000Z"],
      proposerId: id === "outgoing" ? 1001 : 2001,
      proposerName: "Captain",
      status:
        id === "expired" ? "expired" : id === "staff" ? "pending" : "waiting",
      version: 1,
      decisionNote: null,
      updatedAt: "2026-12-01T00:00:00.000Z",
      canReview: false,
      history: [],
    }));
    const data = { ...baseWorkspace, fixtures, requests };
    const render = (workspace: ScheduleWorkspace, review = false) =>
      renderToStaticMarkup(
        <ScheduleManager slug="s11" data={workspace} review={review} />,
      ).match(
        /<label class="field schedule-match-filter">[\s\S]*?<\/label>/,
      )?.[0];
    const selector = render(data);
    expect(selector).toContain("Active reschedule requests");
    expect(render({ ...data, admin: true })).toContain(
      "Awaiting your response",
    );
    expect(selector).toMatch(
      /value="incoming"[^>]*>Awaiting your response · SF 2 · Snowfield vs Dawn</,
    );
    expect(selector).toMatch(
      /value="outgoing"[^>]*>Awaiting other captain · SF 2 · Snowfield vs Dawn</,
    );
    expect(selector).toMatch(
      /value="staff"[^>]*>Awaiting staff review · SF 2 · Snowfield vs Dawn</,
    );
    expect(selector).toMatch(/value="expired"[^>]*>SF 2 · Snowfield vs Dawn</);
    expect(selector).toMatch(
      /value="unrelated"[^>]*>SF 2 · Snowfield vs Dawn</,
    );
    for (const hidden of [
      render({
        ...data,
        requests: requests.map((r) => ({
          ...r,
          status: r.status === "expired" ? "expired" : "approved",
        })),
      }),
      render({ ...data, captain: false }),
    ]) {
      expect(hidden).toBeDefined();
      expect(hidden).not.toMatch(/schedule-match-hint|Awaiting/);
    }
    expect(render({ ...data, admin: true }, true)).toBeUndefined();
  });

  it("renders multi-choice proposal cards with team availability badges for opposing captains", () => {
    const html = renderToStaticMarkup(
      <ScheduleManager
        slug="s11"
        data={{
          ...baseWorkspace,
          requests: [
            {
              id: "req-1",
              fixtureId: "fixture-1",
              label: "SF 2",
              basis: {
                scheduledAt: "2026-12-02T12:00:00.000Z",
                timeZone: "Asia/Shanghai",
                homeTeamId: "team-a",
                awayTeamId: "team-b",
                homeCaptainId: 1001,
                awayCaptainId: 2001,
              },
              proposedAt: "2026-12-03T12:00:00.000Z",
              proposedTimes: [
                "2026-12-03T12:00:00.000Z",
                "2026-12-03T13:00:00.000Z",
              ],
              availableProposedTimes: [
                "2026-12-03T12:00:00.000Z",
                "2026-12-03T13:00:00.000Z",
              ],
              proposerId: 2001,
              proposerName: "OpponentCap",
              status: "waiting",
              version: 1,
              decisionNote: null,
              updatedAt: "2026-12-01T00:00:00.000Z",
              canReview: false,
              history: [],
            },
          ],
        }}
      />,
    );

    expect(html).toContain("schedule-choice-card");
    expect(html).toContain("2/3 available");
    expect(html).toContain("Agree and submit to staff");
    expect(html).toContain('data-marker="proposed"');
  });

  it("renders side-by-side comparison and arrow for staff review", () => {
    const html = renderToStaticMarkup(
      <ScheduleManager
        slug="s11"
        review
        data={{
          ...baseWorkspace,
          admin: true,
          captain: false,
          timetable: [],
          requests: [
            {
              id: "req-2",
              fixtureId: "fixture-1",
              label: "SF 2",
              basis: {
                scheduledAt: "2026-12-02T12:00:00.000Z",
                timeZone: "Asia/Shanghai",
                homeTeamId: "team-a",
                awayTeamId: "team-b",
                homeCaptainId: 1001,
                awayCaptainId: 2001,
              },
              proposedAt: "2026-12-03T12:00:00.000Z",
              proposedTimes: ["2026-12-03T12:00:00.000Z"],
              availableProposedTimes: ["2026-12-03T12:00:00.000Z"],
              proposerId: 1001,
              proposerName: "CaptainA",
              status: "pending",
              version: 2,
              decisionNote: null,
              updatedAt: "2026-12-01T00:00:00.000Z",
              canReview: true,
              history: [],
            },
          ],
        }}
      />,
    );

    expect(html).toContain("schedule-review-times");
    expect(html).toContain("<dd>Ref A, Ref B</dd>");
    expect(html).toContain("<dd>Stream A</dd>");
    expect(html).toContain("schedule-review-arrow");
    expect(html).toContain("Approve schedule change");
    expect(html).toContain("Reject schedule change");
    expect(html).toContain('aria-label="Request queue summary"');
    expect(html).toContain('data-request-status="pending"');
    expect(html).toContain("schedule-toolbar-meta");
    expect(html).toContain("schedule-card-topbar");
    expect(html).toContain("schedule-card-titlerow");
    expect(html).toContain("schedule-history-chevron");
  });

  it("shows only fixtures with schedule requests in admin review mode even when status is all", () => {
    const base = baseWorkspace.fixtures[0];
    const noReqFixture = {
      ...base,
      id: "fixture-no-req",
      roundId: "round-empty",
      roundName: "Quarterfinals",
      label: "QF 1",
      home: "Silent A",
      away: "Silent B",
    };
    const waitingFixture = {
      ...base,
      id: "fixture-waiting",
      roundId: "round-sf",
      roundName: "Semifinals",
      label: "SF 1",
    };
    const pendingFixture = {
      ...base,
      id: "fixture-pending",
      roundId: "round-sf",
      roundName: "Semifinals",
      label: "SF 2",
    };
    const approvedFixture = {
      ...base,
      id: "fixture-approved",
      roundId: "round-sf",
      roundName: "Semifinals",
      label: "SF 3",
    };
    const makeReq = (
      id: string,
      fixtureId: string,
      status: ScheduleWorkspace["requests"][number]["status"],
      updatedAt: string,
    ): ScheduleWorkspace["requests"][number] => ({
      id,
      fixtureId,
      label: fixtureId,
      basis: {
        scheduledAt: "2026-12-02T12:00:00.000Z",
        timeZone: "Asia/Shanghai",
        homeTeamId: "team-a",
        awayTeamId: "team-b",
        homeCaptainId: 1001,
        awayCaptainId: 2001,
      },
      proposedAt: "2026-12-03T12:00:00.000Z",
      proposedTimes: ["2026-12-03T12:00:00.000Z"],
      availableProposedTimes: ["2026-12-03T12:00:00.000Z"],
      proposerId: 1001,
      proposerName: "CaptainA",
      status,
      version: 1,
      decisionNote: null,
      updatedAt,
      canReview: status === "pending",
      history: [],
    });

    const fixtures = [
      noReqFixture,
      approvedFixture,
      waitingFixture,
      pendingFixture,
    ];
    const requests = [
      makeReq("r-app", approvedFixture.id, "approved", "2026-12-01T10:00:00Z"),
      makeReq("r-wait", waitingFixture.id, "waiting", "2026-12-01T11:00:00Z"),
      makeReq("r-pend", pendingFixture.id, "pending", "2026-12-01T09:00:00Z"),
    ];
    const byFixture = Map.groupBy(requests, (r) => r.fixtureId);

    const reviewAll = filterScheduleFixtures(fixtures, byFixture, {
      review: true,
      round: "",
      status: "all",
    });
    expect(reviewAll.map((f) => f.id)).toEqual([
      "fixture-pending",
      "fixture-waiting",
      "fixture-approved",
    ]);

    const captainAll = filterScheduleFixtures(fixtures, byFixture, {
      review: false,
      round: "",
      status: "all",
    });
    expect(captainAll.map((f) => f.id)).toContain("fixture-no-req");

    const reviewHtml = renderToStaticMarkup(
      <ScheduleManager
        slug="s11"
        review
        data={{
          ...baseWorkspace,
          admin: true,
          captain: false,
          timetable: [],
          fixtures,
          requests,
        }}
      />,
    );
    expect(reviewHtml).not.toContain("Silent A");
    expect(reviewHtml).not.toContain("Quarterfinals");
    expect(reviewHtml).toContain("Semifinals");

    const emptyPendingHtml = renderToStaticMarkup(
      <ScheduleManager
        slug="s11"
        review
        data={{
          ...baseWorkspace,
          admin: true,
          captain: false,
          timetable: [],
          fixtures: [noReqFixture, approvedFixture],
          requests: [requests[0]],
        }}
      />,
    );
    expect(emptyPendingHtml).toContain("No matching schedule requests.");
    expect(emptyPendingHtml).toContain("Show all requests");
    expect(emptyPendingHtml).not.toContain("Silent A");

    const historicalHtml = renderToStaticMarkup(
      <ScheduleManager
        slug="s11"
        review
        initialFixtureId={approvedFixture.id}
        data={{
          ...baseWorkspace,
          admin: true,
          captain: false,
          timetable: [],
          fixtures: [noReqFixture, approvedFixture],
          requests: [requests[0]],
        }}
      />,
    );
    expect(historicalHtml).toContain("schedule-official-inline");
    expect(historicalHtml).toContain("schedule-history-chevron");
    expect(historicalHtml).not.toContain("Silent A");
  });

  it("renders status-coded conditional states for delta, Discord delivery failure, resolved rejection note, and staffing", () => {
    const baseFixture = baseWorkspace.fixtures[0];
    const waitingHtml = renderToStaticMarkup(
      <ScheduleManager
        slug="s11"
        review
        initialFixtureId={baseFixture.id}
        data={{
          ...baseWorkspace,
          admin: true,
          captain: false,
          timetable: [],
          fixtures: [{ ...baseFixture, sameStart: ["SF 1"] }],
          requests: [
            {
              id: "req-wait-discord",
              fixtureId: baseFixture.id,
              label: baseFixture.label,
              basis: {
                scheduledAt: "2026-12-02T12:00:00.000Z",
                timeZone: "Asia/Shanghai",
                homeTeamId: "team-a",
                awayTeamId: "team-b",
                homeCaptainId: 1001,
                awayCaptainId: 2001,
              },
              proposedAt: "2026-12-02T14:00:00.000Z",
              proposedTimes: ["2026-12-02T14:00:00.000Z"],
              availableProposedTimes: ["2026-12-02T14:00:00.000Z"],
              proposerId: 1001,
              proposerName: "CaptainA",
              status: "waiting",
              version: 1,
              decisionNote: null,
              updatedAt: "2026-12-01T00:00:00.000Z",
              canReview: false,
              discordDelivery: {
                status: "attention",
                failure: "uncertain",
                updatedAt: "2026-12-01T00:05:00.000Z",
              },
              history: [],
            },
          ],
        }}
      />,
    );
    expect(waitingHtml).toContain("schedule-delta-pill");
    expect(waitingHtml).toContain("+2h");
    expect(waitingHtml).toContain('data-tone="warn"');
    expect(waitingHtml).toContain("schedule-discord-bar");
    expect(waitingHtml).toContain("schedule-discord-failure");
    expect(waitingHtml).toContain('data-assigned="true"');

    const rejectedHtml = renderToStaticMarkup(
      <ScheduleManager
        slug="s11"
        review
        initialFixtureId={baseFixture.id}
        data={{
          ...baseWorkspace,
          admin: true,
          captain: false,
          timetable: [],
          fixtures: [
            {
              ...baseFixture,
              eligible: false,
              refereeNames: [],
              streamerName: null,
            },
          ],
          requests: [
            {
              id: "req-rejected",
              fixtureId: baseFixture.id,
              label: baseFixture.label,
              basis: {
                scheduledAt: "2026-12-02T12:00:00.000Z",
                timeZone: "Asia/Shanghai",
                homeTeamId: "team-a",
                awayTeamId: "team-b",
                homeCaptainId: 1001,
                awayCaptainId: 2001,
              },
              proposedAt: "2026-12-03T12:00:00.000Z",
              proposedTimes: ["2026-12-03T12:00:00.000Z"],
              availableProposedTimes: [],
              proposerId: 1001,
              proposerName: "CaptainA",
              status: "rejected",
              version: 2,
              decisionNote: "Past round cutoff.",
              updatedAt: "2026-12-01T00:00:00.000Z",
              canReview: false,
              history: [],
            },
          ],
        }}
      />,
    );
    expect(rejectedHtml).toContain("schedule-resolved-note");
    expect(rejectedHtml).toContain("Past round cutoff.");
    expect(rejectedHtml).toContain('data-tone="lock"');
    expect(rejectedHtml).toContain('data-empty="true"');
  });
});
