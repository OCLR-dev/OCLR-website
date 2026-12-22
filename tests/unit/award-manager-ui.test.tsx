import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { StaffReadOnlyContext } from "../../src/components/staff-read-only";
import { AwardManager } from "../../src/components/award-manager";
import type { awardWorkspace } from "../../src/lib/award-reads";

type AwardWorkspaceData = Awaited<ReturnType<typeof awardWorkspace>>;

function sampleWorkspace(): AwardWorkspaceData {
  return {
    edition: {
      slug: "s11",
      name: "OCLR Season 11",
      timeZone: "Asia/Shanghai",
    },
    version: 3,
    policy: "yumu-mra-v4",
    weeks: [
      {
        number: 1,
        startsAt: "2026-10-26T00:00:00.000Z",
        endsAt: "2026-11-02T00:00:00.000Z",
      },
      {
        number: 2,
        startsAt: "2026-11-02T00:00:00.000Z",
        endsAt: "2026-11-09T00:00:00.000Z",
      },
    ],
    tiers: [
      { userId: 1001, tier: 0 },
      { userId: 1002, tier: 4 },
      { userId: 1003, tier: 5 },
    ],
    participants: [
      { userId: 1001, username: "Kuroha", status: "accepted" },
      { userId: 1002, username: "HaruPixel", status: "accepted" },
      { userId: 1003, username: "YukiStar", status: "accepted" },
    ],
    releases: [
      {
        id: "rel-1",
        editionSlug: "s11",
        week: 1,
        revision: 1,
        fingerprint: "a".repeat(64),
        publishedBy: 1001,
        publishedAt: new Date("2026-11-03T00:00:00.000Z"),
        active: true,
        report: {} as AwardWorkspaceData["releases"][number]["report"],
      },
      {
        id: "rel-2",
        editionSlug: "s11",
        week: 2,
        revision: 1,
        fingerprint: "stale".padEnd(64, "0"),
        publishedBy: 1001,
        publishedAt: new Date("2026-11-10T00:00:00.000Z"),
        active: true,
        report: {} as AwardWorkspaceData["releases"][number]["report"],
      },
    ],
    reports: [
      {
        number: 1,
        startsAt: "2026-10-26T00:00:00.000Z",
        endsAt: "2026-11-02T00:00:00.000Z",
        policy: "yumu-mra-v4",
        timeZone: "Asia/Shanghai",
        fingerprint: "a".repeat(64),
        mvp: [1001],
        mip: [],
        rookie: [1002, 1003],
        issues: [],
        evidence: [
          {
            gameId: 5001,
            fixtureId: "fix-1",
            revision: 2,
            at: "2026-10-28T12:00:00.000Z",
            fingerprint: "1234567890abcdef".repeat(4),
          },
        ],
        identities: [
          { userId: 1001, username: "Kuroha", public: true },
          { userId: 1002, username: "HaruPixel", public: true },
          { userId: 1003, username: "YukiStar", public: true },
        ],
        candidates: [
          {
            userId: 1001,
            tier: 0,
            appearances: 8,
            performance: 1_261_000_000,
            previousAppearances: 0,
            previousPerformance: null,
            improvement: null,
          },
          {
            userId: 1002,
            tier: 4,
            appearances: 6,
            performance: 1_120_000_000,
            previousAppearances: 0,
            previousPerformance: null,
            improvement: null,
          },
          {
            userId: 1003,
            tier: 5,
            appearances: 5,
            performance: 1_120_000_000,
            previousAppearances: 0,
            previousPerformance: null,
            improvement: null,
          },
        ],
      },
      {
        number: 2,
        startsAt: "2026-11-02T00:00:00.000Z",
        endsAt: "2026-11-09T00:00:00.000Z",
        policy: "yumu-mra-v4",
        timeZone: "Asia/Shanghai",
        fingerprint: "b".repeat(64),
        mvp: [1001],
        mip: [1002],
        rookie: [1002],
        issues: [],
        evidence: [],
        identities: [
          { userId: 1001, username: "Kuroha", public: true },
          { userId: 1002, username: "HaruPixel", public: true },
        ],
        candidates: [],
      },
    ],
    roundRatings: [
      {
        roundId: "r-1",
        stage: "group",
        roundName: "Group Stage",
        groupKey: "all",
        groupName: "All groups",
        publishedFixtures: 6,
        ratedFixtures: 6,
        complete: true,
        report: {
          policy: "yumu-mra-v4",
          classificationPolicy: "yumu-class-v1",
          fingerprint: "r".repeat(64),
          gameCount: 24,
          scoreCount: 96,
          playerCount: 16,
          issues: [],
          players: [],
          evidence: [],
        },
      },
    ],
  };
}

function render(data: AwardWorkspaceData, readOnly = false) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <StaffReadOnlyContext.Provider value={readOnly}>
        <AwardManager initial={data} />
      </StaffReadOnlyContext.Provider>
    </NextIntlClientProvider>,
  );
}

describe("AwardManager redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders KPI strip, task-first review console with winner preview, collapsed reference panels, and preserved contracts", () => {
    const html = render(sampleWorkspace());

    // KPI summary strip
    expect(html).toContain("Configured weeks");
    expect(html).toContain("Published weeks");
    expect(html).toContain("1 / 2");
    expect(html).toContain("Attention needed");
    expect(html).toContain("1 stale · 0 with issues");

    // Task-first order: Review console & Winner preview before Config, RoundRatings, and AwardPolicy
    const reviewIdx = html.indexOf("Winner preview");
    const tableIdx = html.indexOf("award-table");
    const configIdx = html.indexOf("Weeks and player Tiers");
    const roundRatingsIdx = html.indexOf("Round MRA");
    const policyIdx = html.indexOf("Award policy and calculation");
    expect(reviewIdx).toBeGreaterThan(-1);
    expect(tableIdx).toBeGreaterThan(reviewIdx);
    expect(configIdx).toBeGreaterThan(tableIdx);
    expect(roundRatingsIdx).toBeGreaterThan(configIdx);
    expect(policyIdx).toBeGreaterThan(roundRatingsIdx);

    // Inline save bar appears before read-only player table inside config panel
    const saveIdx = html.indexOf("Save configuration");
    const searchPlayersIdx = html.indexOf("Search players");
    expect(saveIdx).toBeGreaterThan(configIdx);
    expect(saveIdx).toBeLessThan(searchPlayersIdx);

    // Winner spotlight preview & compact eligibility chips
    expect(html).toContain("Available starting from week 2.");
    expect(html).toContain("Best Rookie · Tied");
    expect(html).toContain("MVP 8/6");
    expect(html).toContain("Filter weekly candidates");

    // Preserved test contracts: exact canonical Published status appears once
    expect(html.match(/>Published</g)).toHaveLength(1);
    expect(html).toContain("Approve &amp; publish");
    expect(html).toContain("Unpublish");
  });

  it("lists captains and drafted players even when a selected player has no Tier", () => {
    const data = sampleWorkspace();
    data.participants.push(
      { userId: 1004, username: "DraftedWithoutTier", status: "accepted" },
      { userId: 1005, username: "UnpickedRegistration", status: "accepted" },
    );
    data.selectedPlayerIds = [1001, 1002, 1003, 1004];

    const html = render(data);
    expect(html).toContain('data-tier="captain">Captain');
    expect(html).toContain('data-tier="drafted">T4');
    expect(html).toContain("DraftedWithoutTier");
    expect(html).not.toContain("UnpickedRegistration");
    expect(html).toContain("4 / 4");
  });

  it("opens configuration automatically and shows empty guidance when no weeks exist", () => {
    const empty = sampleWorkspace();
    empty.weeks = [];
    empty.reports = [];
    empty.releases = [];
    empty.roundRatings = [];

    const html = render(empty);
    expect(html).toContain("Configure award weeks before reviewing results.");
    expect(html).toContain("All clear");
    expect(html).not.toContain("Round MRA");

    empty.awardWeekTemplate = [{ startOffsetMs: 0, endOffsetMs: 604800000 }];
    const template = render(empty);
    // A copied template starts blank outside the save form. It must never
    // supply actual dates or show an action on read-only staff sessions.
    expect(template).toMatch(/<input[^>]+type="date"[^>]+value=""/);
    expect(template.indexOf('type="date"')).toBeLessThan(
      template.indexOf("<form"),
    );
    expect(render(empty, true)).not.toContain('type="date"');
  });
});
