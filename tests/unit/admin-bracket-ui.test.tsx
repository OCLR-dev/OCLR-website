import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { FixtureManager } from "../../src/components/fixture-manager";
import { progressionColumns } from "../../src/lib/bracket-routing";
import type { BracketDisplayMatch } from "../../src/lib/bracket-model";
import type { FixtureWorkspace } from "../../src/lib/fixture-reads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams("view=bracket"),
}));

const homeId = "11111111-1111-4111-8111-111111111111";
const awayId = "22222222-2222-4222-8222-222222222222";
const stageId = "33333333-3333-4333-8333-333333333333";
const round1Id = "44444444-4444-4444-8444-444444444444";
const round2Id = "55555555-5555-4555-8555-555555555555";
const poolId = "66666666-6666-4666-8666-666666666666";
const w1Id = "77777777-7777-4777-8777-777777777777";
const w3Id = "88888888-8888-4888-8888-888888888888";

function workspaceData(): FixtureWorkspace {
  return {
    timeZone: "Asia/Taipei",
    canManage: true,
    canViewAll: true,
    stages: [
      {
        id: stageId,
        editionSlug: "s11",
        kind: "knockout",
        version: 1,
        groupConfiguration: null,
        groupsPublishedAt: null,
      },
    ],
    rounds: [
      {
        stage: "knockout",
        round: {
          id: round1Id,
          editionSlug: "s11",
          stageId,
          name: "Semi-finals",
          position: 1,
          version: 1,
          scoringRules: null,
          standingsRules: null,
        },
      },
      {
        stage: "knockout",
        round: {
          id: round2Id,
          editionSlug: "s11",
          stageId,
          name: "Finals",
          position: 2,
          version: 1,
          scoringRules: null,
          standingsRules: null,
        },
      },
    ],
    teams: [
      {
        id: homeId,
        name: "Red Team",
        captainId: 101,
        members: [{ osuId: 101, username: "RedCap" }],
        unpublished: false,
      },
      {
        id: awayId,
        name: "Blue Team",
        captainId: 201,
        members: [{ osuId: 201, username: "BlueCap" }],
        unpublished: false,
      },
    ],
    pools: [{ id: poolId, name: "SF Pool", roundId: round1Id }],
    eligibleReferees: [{ osuId: 1001, username: "RefOne" }],
    fixtures: [
      {
        id: w1Id,
        editionSlug: "s11",
        roundId: round1Id,
        label: "W1",
        homeTeamId: homeId,
        awayTeamId: awayId,
        scheduledAt: new Date("2026-12-19T12:00:00Z"),
        timeZone: "Asia/Taipei",
        status: "ended",
        mappoolId: poolId,
        position: 1,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
        publishedAt: new Date("2026-12-10T00:00:00Z"),
        assignmentRevision: 1,
        streamRevision: 0,
        version: 2,
        updatedAt: new Date("2026-12-19T13:00:00Z"),
        referees: [{ osuId: 1001, username: "RefOne" }],
        refereeIds: [1001],
        result: {
          fixtureId: w1Id,
          state: "approved",
          version: 2,
          currentRevision: 1,
          latestImportId: null,
          publishedRevision: 1,
          publishedAt: new Date("2026-12-19T13:00:00Z"),
        },
      },
      {
        id: w3Id,
        editionSlug: "s11",
        roundId: round2Id,
        label: "W3",
        homeTeamId: homeId,
        awayTeamId: null,
        scheduledAt: new Date("2026-12-20T12:00:00Z"),
        timeZone: "Asia/Taipei",
        status: "scheduled",
        mappoolId: null,
        position: 1,
        homeSourceId: w1Id,
        homeSourceOutcome: "winner",
        awaySourceId: null,
        awaySourceOutcome: null,
        publishedAt: new Date("2026-12-10T00:00:00Z"),
        assignmentRevision: 0,
        streamRevision: 0,
        version: 1,
        updatedAt: new Date("2026-12-19T13:00:00Z"),
        referees: [],
        refereeIds: [],
        result: null,
      },
    ],
  };
}

describe("Admin bracket Option B UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders compact two-row score bracket cards, restores the team tracking toolbar, and flags missing referees", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <FixtureManager
          slug="s11"
          data={workspaceData()}
          canApproveResults
          bracketScores={{
            [w1Id]: { scores: [6, 3], winnerSlot: 0 },
          }}
        />
      </NextIntlClientProvider>,
    );

    // Restored bracket toolbar with team tracker (replaces static InfoNote)
    expect(html).toContain('class="bracket-toolbar"');
    expect(html).toContain("Track team");
    expect(html).not.toContain("Scroll across rounds.");

    // Compact Option B bracket cards with scores & winner highlight
    expect(html).toContain('class="bcard"');
    expect(html).toContain('data-outcome="winner"');
    expect(html).toContain('data-outcome="loser"');
    expect(html).toContain('<span class="bcard-score">6</span>');
    expect(html).toContain('<span class="bcard-score">3</span>');
    expect(html).toContain("Published");
    expect(html).toContain("No referee");
    expect(html).toContain('data-alert="warn"');
    expect(html).toContain("SF Pool");

    // Inline management actions preserved on the card
    expect(html).toContain("Open match");
    expect(html).toContain("Referee panel");
    expect(html).toContain('aria-label="Manage fixture"');
  });

  it("keeps W3 under the Final column instead of merging it into Semi Final", () => {
    const slot = (
      sourceMatchId: string | null = null,
      kind: "team" | "winner" | "loser" = "team",
    ) => ({
      teamId: null,
      label: sourceMatchId ?? "TBD",
      sourceMatchId,
      kind,
    });
    const m = (
      id: string,
      homeSource: string | null = null,
      homeKind: "team" | "winner" | "loser" = "team",
      awaySource: string | null = null,
      awayKind: "team" | "winner" | "loser" = "team",
    ): BracketDisplayMatch => ({
      id,
      label: id,
      status: "pending",
      slots: [slot(homeSource, homeKind), slot(awaySource, awayKind)],
      scores: [null, null],
      winnerSlot: null,
      note: null,
    });

    const columns = progressionColumns([
      {
        id: "sf",
        label: "Semi Final",
        matches: [
          m("L1"),
          m("L2"),
          m("L3"),
          m("L4"),
          m("W1"),
          m("W2"),
          m("L5", "L1", "winner", "L2", "winner"),
          m("L6", "L3", "winner", "L4", "winner"),
        ],
      },
      {
        id: "f",
        label: "Final",
        matches: [
          m("W3", "W1", "winner", "W2", "winner"),
          m("L7", "L5", "winner", "W1", "loser"),
          m("L8", "L6", "winner", "W2", "loser"),
          m("L9", "L7", "winner", "L8", "winner"),
        ],
      },
      {
        id: "gf",
        label: "Grand Final",
        matches: [
          m("L10", "L9", "winner", "W3", "loser"),
          m("GF", "W3", "winner", "L10", "winner"),
        ],
      },
    ]);

    expect(
      columns.map((col) => ({
        label: col.label,
        ids: col.matches.map((match) => match.id),
      })),
    ).toEqual([
      { label: "Semi Final", ids: ["L1", "L2", "L3", "L4", "W1", "W2"] },
      { label: "Semi Final", ids: ["L5", "L6"] },
      { label: "Final", ids: ["W3", "L7", "L8"] },
      { label: "Final", ids: ["L9"] },
      { label: "Grand Final", ids: ["L10"] },
      { label: "Grand Final", ids: ["GF"] },
    ]);
  });
});
