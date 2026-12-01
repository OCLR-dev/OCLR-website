import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { ScheduleManager } from "../../src/components/schedule-manager";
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
      referees: [9001],
      commentators: [],
      streamer: 9002,
    },
  ],
};

describe("schedule overlap helpers and redesigned ScheduleManager UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("computes best overlap suggestions, counts, and quick dates accurately", () => {
    const members = baseWorkspace.timetable!;
    const best = findBestOverlapSlots(
      members,
      "Asia/Shanghai",
      "2026-12-02T12:00:00.000Z",
      3,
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
    expect(html).toContain("schedule-review-arrow");
    expect(html).toContain("Approve schedule change");
    expect(html).toContain("Reject schedule change");
  });
});
