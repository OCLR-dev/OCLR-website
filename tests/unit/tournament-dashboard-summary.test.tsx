import React, { type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TournamentDashboardSummary } from "@/components/tournament-dashboard-summary";
import { english } from "@/i18n/translate";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import type { StreamingWorkspace } from "@/lib/streaming-workspace";

const base = "/admin/tournaments/test";
const now = Date.parse("2026-12-02T12:00:00Z");
const hour = 3_600_000;
const timeZone = "Asia/Taipei";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

function render(
  overrides: Partial<ComponentProps<typeof TournamentDashboardSummary>>,
) {
  return renderToStaticMarkup(
    <TournamentDashboardSummary
      base={base}
      teams={null}
      pools={null}
      fixtures={null}
      streams={null}
      tr={english}
      now={now}
      timeZone={timeZone}
      canReviewResults={false}
      {...overrides}
    />,
  );
}

type Fixture = FixtureWorkspace["fixtures"][number];
function fixture(
  id: string,
  hoursFromNow: number,
  overrides: Partial<Fixture> = {},
): Fixture {
  return {
    id,
    label: id,
    editionSlug: "test",
    roundId: "round",
    mappoolId: null,
    homeTeamId: null,
    awayTeamId: null,
    homeSourceId: null,
    awaySourceId: null,
    homeSourceOutcome: null,
    awaySourceOutcome: null,
    scheduledAt: new Date(now + hoursFromNow * hour),
    timeZone,
    position: 1,
    status: "scheduled",
    version: 1,
    assignmentRevision: 1,
    streamRevision: 0,
    publishedAt: new Date(0),
    updatedAt: new Date(0),
    referees: [],
    refereeIds: [],
    result: null,
    ...overrides,
  };
}

function result(
  fixtureId: string,
  state: "approved" | "submitted",
): NonNullable<Fixture["result"]> {
  return {
    fixtureId,
    state,
    version: 1,
    currentRevision: 1,
    latestImportId: null,
    publishedRevision: state === "approved" ? 1 : null,
    publishedAt: state === "approved" ? new Date(0) : null,
  };
}

function workspace(fixtures: Fixture[], canManage = false): FixtureWorkspace {
  return {
    fixtures,
    canManage,
    canViewAll: canManage,
    timeZone,
    eligibleReferees: [],
    stages: [],
    rounds: [],
    teams: [],
    pools: [],
  };
}

it("links to team and pool directories and summarizes publication without listing their records", () => {
  const teams = Array.from({ length: 12 }, (_, i) => ({
    id: String(i),
    name: `Private team ${i}`,
    identityPublished: i < 10,
  }));
  const pools = Array.from({ length: 3 }, (_, i) => ({
    id: String(i),
    name: `Pool name ${i}`,
    roundId: "group",
    version: 1,
    fmMode: null,
    fmRestrictions: "",
    lockedAt: null,
    selectionLockedAt: null,
    showcaseAt: null,
    publishedAt: i === 0 ? new Date(0) : null,
    updatedAt: new Date(0),
  }));
  const html = render({ teams, pools: { rounds: [], pools, entries: [] } });
  expect(html).toContain(`href="${base}/teams"`);
  expect(html).toContain(`href="${base}/mappools"`);
  expect(html).toContain("10 published");
  expect(html).toContain("1 published · 2 drafts");
  expect(html).not.toMatch(/Private team|Pool name/);
  expect(html).not.toContain(`href="${base}/matches"`);
});

it("selects the earliest scheduled match and the next three in time order, preserving bracket sources", () => {
  const fixtures = workspace([
    fixture("Fifth", 4),
    fixture("Second", 1),
    fixture("Finished", 0, { status: "ended" }),
    fixture("Reviewed", 0, { result: result("Reviewed", "approved") }),
    fixture("Fourth", 3),
    fixture("Third", 2),
    fixture("Cancelled", 0, { status: "cancelled" }),
    fixture("First", 0, {
      homeSourceId: "Finished",
      homeSourceOutcome: "winner",
    }),
    fixture("Past", -1),
  ]);
  const html = render({ fixtures });
  expect(
    Array.from(
      html.matchAll(/href="\/admin\/tournaments\/test\/matches\/([^"?]+)"/g),
      (match) => match[1],
    ),
  ).toEqual(["First", "Second", "Third", "Fourth"]);
  expect(html).toContain("Winner of Finished");
});

type Stream = StreamingWorkspace["fixtures"][number];
function stream(
  id: string,
  hoursFromNow = 0,
  overrides: Partial<Stream> = {},
): Stream {
  return {
    id,
    label: "Stream final",
    roundId: "round",
    roundName: "Final",
    scheduledAt: new Date(now + hoursFromNow * hour).toISOString(),
    timeZone,
    status: "scheduled",
    completed: false,
    version: 1,
    streamRevision: 1,
    home: { name: "Stream home", source: null, outcome: null },
    away: { name: null, source: "Lower final", outcome: "loser" },
    assignment: null,
    conflicts: [],
    commentators: [],
    sameStartBookings: [],
    vodUrl: null,
    canEditVod: false,
    ...overrides,
  };
}

function broadcastWorkspace(
  fixtures: Stream[],
  canManage = false,
): StreamingWorkspace {
  return {
    actorId: 1,
    operational: true,
    canManage,
    canSelect: true,
    canSelectCommentary: false,
    filters: { date: "", round: "", view: "all" },
    rounds: [],
    candidates: [],
    commentaryCandidates: [],
    history: [],
    fixtures,
  };
}

it("keeps streaming-only matches navigable without exposing fixture-management or team data", () => {
  const streams = broadcastWorkspace([
    stream("old", 0, { label: "Completed stream", completed: true }),
    stream("stream"),
  ]);
  const html = render({ streams });
  expect(html).toContain(`href="${base}/matches/stream"`);
  expect(html).toContain("Stream home");
  expect(html).toContain("Loser of Lower final");
  expect(html).not.toContain("Completed stream");
  expect(html).not.toMatch(/href="[^"]*\/(teams|mappools|matches)"/);
});

it("uses the saved group order for next-match and schedule badges", () => {
  const fixtures = workspace(
    [
      fixture("First", 1, {
        label: "B · 2",
        homeTeamId: "b1",
        awayTeamId: "b2",
      }),
      fixture("Second", 2, {
        label: "A · 3",
        homeTeamId: "a1",
        awayTeamId: "a2",
      }),
    ],
    true,
  );
  fixtures.stages = [
    {
      id: "stage",
      editionSlug: "test",
      kind: "group",
      version: 1,
      groupsPublishedAt: null,
      groupConfiguration: {
        version: "1",
        groups: [
          { key: "group-a", name: "A", teamIds: ["a1", "a2"] },
          { key: "group-b", name: "B", teamIds: ["b1", "b2"] },
        ],
      },
    },
  ];
  fixtures.rounds = [
    {
      stage: "group",
      round: {
        id: "round",
        editionSlug: "test",
        stageId: "stage",
        name: "Group Stage",
        position: 1,
        version: 1,
        scoringRules: null,
        standingsRules: null,
      },
    },
  ];
  const html = render({ fixtures });
  expect(html).toContain('data-group-tone="1">Group B 2</span>');
  expect(html).toContain('data-group-tone="0">Group A 3</span>');
  expect(html).not.toContain("B · 2");
  expect(html).not.toContain("A · 3");
});

it("joins the next match assignments and counts only actionable broadcast gaps within a week", () => {
  const streamer = {
    userId: 10,
    username: "Streamer Alice",
    source: "staff",
    assignedBy: 1,
    assignedByName: "Admin",
    assignedAt: new Date(now).toISOString(),
    eligible: true,
    needsConfirmation: false,
  } satisfies NonNullable<Stream["assignment"]>;
  const commentators = [
    { ...streamer, userId: 11, username: "Caster Bob", conflicts: [] },
    { ...streamer, userId: 12, username: "Caster Eve", conflicts: [] },
  ];
  const streams = broadcastWorkspace(
    [
      stream("next", 1, { assignment: streamer, commentators }),
      stream("streamer-needed", 2, { commentators }),
      stream("commentators-needed", 3, { assignment: streamer }),
      stream("complete", 4, { completed: true }),
      stream("later", 168),
    ],
    true,
  );
  const fixtures = workspace(
    [
      fixture("next", 1, {
        referees: [{ osuId: 101, username: "Referee Dan" }],
        refereeIds: [101],
      }),
    ],
    true,
  );
  const html = render({ fixtures, streams });
  expect(html).toContain("Streamer Alice");
  expect(html).toContain("Caster Bob, Caster Eve");
  expect(html).toContain("Referee Dan");
  expect(html).toContain(
    'href="/admin/tournaments/test/matches/streamer-needed#broadcast"',
  );
  expect(html).toContain(
    'href="/admin/tournaments/test/matches/commentators-needed#broadcast"',
  );
  expect(html).toContain("2 tasks");
  expect(html).not.toMatch(/\/matches\/(complete|later)/);
  expect(render({ fixtures })).not.toContain("Streamer Alice");
  expect(
    render({ fixtures, streams: { ...streams, canManage: false } }),
  ).not.toContain("#broadcast");
});

it("limits the referee queue to imminent assignments and the results queue to reviewers", () => {
  const needsReview = fixture("AwaitingReview", -2, {
    status: "ended",
    result: result("AwaitingReview", "submitted"),
  });
  const fixtures = workspace(
    [
      needsReview,
      fixture("RefNeeded", 167),
      fixture("OutsideWeek", 168),
      fixture("Assigned", 4, {
        referees: [{ osuId: 101, username: "Referee" }],
        refereeIds: [101],
      }),
    ],
    true,
  );
  const resultLink = `href="${base}/matches/AwaitingReview"`;
  const unassignedLink = `href="${base}/matches#match-RefNeeded"`;
  const manager = render({ fixtures });
  expect(manager).toContain(unassignedLink);
  expect(manager).not.toContain(`href="${base}/matches#match-Assigned"`);
  expect(manager).not.toContain(`href="${base}/matches#match-OutsideWeek"`);
  expect(manager).not.toContain(resultLink);
  expect(render({ fixtures, canReviewResults: true })).toContain(resultLink);
  const restricted = render({
    fixtures: { ...fixtures, canManage: false, canViewAll: false },
  });
  expect(restricted).not.toContain('id="tasks"');
  expect(restricted).not.toContain(unassignedLink);
  expect(restricted).not.toContain(resultLink);
});
