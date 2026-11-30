import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { PlayerTimetable } from "../../src/components/player-timetable";
import { ScheduleAvailabilityTable } from "../../src/components/schedule-availability-table";
import type { TimetableWorkspace } from "../../src/lib/player-workspace";

vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));

const baseData: TimetableWorkspace = {
  actorId: 1001,
  owner: { osuId: 1001, username: "Lapis" },
  players: [
    { osuId: 1001, username: "Lapis" },
    { osuId: 1002, username: "Knd" },
  ],
  teamAvailability: [
    {
      userId: 1001,
      username: "Lapis",
      intervals: [
        {
          start: "2026-11-01T10:00:00.000Z",
          end: "2026-11-01T11:30:00.000Z",
        },
      ],
    },
    {
      userId: 1002,
      username: "Knd",
      intervals: [
        {
          start: "2026-11-01T10:30:00.000Z",
          end: "2026-11-01T11:30:00.000Z",
        },
        {
          start: "2026-11-01T11:30:00.000Z",
          end: "2026-11-01T12:00:00.000Z",
          status: "unavailable",
        },
      ],
    },
  ],
  timeZone: "UTC",
  canEdit: true,
  intervals: [
    {
      start: "2026-11-01T10:00:00.000Z",
      end: "2026-11-01T11:30:00.000Z",
    },
  ],
  version: 1,
  updatedAt: null,
};

describe("PlayerTimetable continuous-bar timeline UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders all four competition days in overview with merged run caps, avatars, brush controls, and team overlap strip", () => {
    const html = renderToStaticMarkup(
      <PlayerTimetable slug="s11" data={baseData} />,
    );

    expect(html.match(/data-day="/g)).toHaveLength(4);
    expect(html).toContain('aria-pressed="true">Overview</button>');
    expect(html).toContain('data-state="available" aria-pressed="false"');
    expect(html).toContain('data-state="unsure" aria-pressed="false"');
    expect(html).toContain('data-state="unavailable" aria-pressed="false"');
    expect(html).toContain('data-state="unfilled" aria-pressed="false"');
    expect(html).toContain('class="avatar"');
    expect(html).toContain("<tfoot>");
    expect(html).toContain('data-overlap="full"');

    // Contiguous 3-slot available run (10:00, 10:30, 11:00): start -> middle -> end
    expect(html).toMatch(
      /data-state="available"[^>]*data-run-start="true"[^>]*data-run-end="false"[^>]*><button[^>]*data-start="2026-11-01T10:00:00\.000Z"/,
    );
    expect(html).toMatch(
      /data-state="available"[^>]*data-run-start="false"[^>]*data-run-end="false"[^>]*><button[^>]*data-start="2026-11-01T10:30:00\.000Z"/,
    );
    expect(html).toMatch(
      /data-state="available"[^>]*data-run-start="false"[^>]*data-run-end="true"[^>]*><button[^>]*data-start="2026-11-01T11:00:00\.000Z"/,
    );
  });

  it("omits interactive brush buttons, slot buttons, and team overlap footer when read-only and single-player", () => {
    const html = renderToStaticMarkup(
      <PlayerTimetable
        slug="s11"
        data={{
          ...baseData,
          canEdit: false,
          teamAvailability: [],
        }}
      />,
    );

    expect(html).not.toContain("button[data-slot]");
    expect(html).not.toContain('data-slot="0"');
    expect(html).not.toContain("<tfoot>");
    expect(html).not.toContain("Save season timetable");
  });

  it("reuses the shared continuous-bar grid in ScheduleAvailabilityTable for rescheduling", () => {
    const html = renderToStaticMarkup(
      <ScheduleAvailabilityTable
        members={[
          ...baseData.teamAvailability,
          { userId: 1003, username: "Fallen_HK", intervals: [] },
        ]}
        actorId={1001}
        timeZone="Asia/Taipei"
        scheduledAt="2026-11-01T10:00:00.000Z"
      />,
    );

    expect(html).toContain("schedule-availability-table-scroll");
    expect(html).toContain('aria-label="Calendar time slots"');
    expect(html).toContain('aria-label="18:30 · Available"');
    expect(html).toContain('aria-label="19:30 · Unavailable"');
    expect(html).toContain("<span>You</span>");
    expect(html).toContain("<span>Not submitted</span>");
    expect(html).toContain('class="avatar"');
    expect(html).toContain("<tfoot>");
    expect(html).toContain('data-overlap="full"');
    expect(html).toContain('data-run-start="true"');
    expect(html).toContain('data-run-end="true"');
  });
});
