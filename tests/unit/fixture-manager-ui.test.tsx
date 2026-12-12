import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import {
  FixtureForm,
  FixtureManager,
} from "../../src/components/fixture-manager";
import type { FixtureWorkspace } from "../../src/lib/fixture-reads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));

const baseData: FixtureWorkspace = {
  canManage: true,
  canViewAll: true,
  timeZone: "Asia/Shanghai",
  eligibleReferees: [
    { osuId: 101, username: "Lapis" },
    { osuId: 102, username: "Sonoaoi" },
    { osuId: 103, username: "Tensorera" },
  ],
  stages: [],
  rounds: [
    {
      stage: "exhibition",
      round: {
        id: "round-ex",
        editionSlug: "s11",
        stageId: "stage-ex",
        name: "Exhibition",
        position: 1,
        version: 0,
        scoringRules: null,
        standingsRules: null,
      },
    },
    {
      stage: "group",
      round: {
        id: "round-gs",
        editionSlug: "s11",
        stageId: "stage-gs",
        name: "Group Stage",
        position: 2,
        version: 0,
        scoringRules: null,
        standingsRules: null,
      },
    },
  ],
  teams: [
    {
      id: "t1",
      name: "fuyukiS",
      captainId: 201,
      members: [],
      unpublished: false,
    },
    {
      id: "t2",
      name: "Phalaenopsis",
      captainId: 202,
      members: [],
      unpublished: false,
    },
  ],
  pools: [
    { id: "pool-ex", name: "Exhibition 3", roundId: "round-ex" },
    { id: "pool-gs", name: "Group Stage", roundId: "round-gs" },
  ],
  fixtures: [
    {
      id: "fx-ex3",
      editionSlug: "s11",
      roundId: "round-ex",
      mappoolId: "pool-ex",
      label: "Exhibition 3",
      homeTeamId: null,
      awayTeamId: null,
      exhibitionSides: {
        redId: "ex-red",
        blueId: "ex-blue",
        redName: "Red Team",
        blueName: "Blue Team",
      },
      homeSourceId: null,
      homeSourceOutcome: null,
      awaySourceId: null,
      awaySourceOutcome: null,
      scheduledAt: new Date("2026-11-22T12:00:00Z"),
      timeZone: "Asia/Shanghai",
      position: 3,
      status: "ended",
      version: 1,
      assignmentRevision: 1,
      streamRevision: 0,
      publishedAt: new Date("2026-11-01T00:00:00Z"),
      updatedAt: new Date("2026-11-22T14:00:00Z"),
      referees: [
        { osuId: 101, username: "Lapis" },
        { osuId: 102, username: "Sonoaoi" },
        { osuId: 103, username: "Tensorera" },
        { osuId: 104, username: "DAQAO" },
      ],
      refereeIds: [101, 102, 103, 104],
      result: {
        fixtureId: "fx-ex3",
        state: "approved",
        version: 2,
        currentRevision: 1,
        latestImportId: null,
        publishedRevision: 1,
        publishedAt: new Date("2026-11-22T14:00:00Z"),
      },
    },
    {
      id: "fx-a1",
      editionSlug: "s11",
      roundId: "round-gs",
      mappoolId: "pool-gs",
      label: "A · 1",
      homeTeamId: "t1",
      awayTeamId: "t2",
      homeSourceId: null,
      homeSourceOutcome: null,
      awaySourceId: null,
      awaySourceOutcome: null,
      scheduledAt: new Date("2026-12-06T12:30:00Z"),
      timeZone: "Asia/Shanghai",
      position: 1,
      status: "scheduled",
      version: 1,
      assignmentRevision: 1,
      streamRevision: 0,
      publishedAt: new Date("2026-11-25T00:00:00Z"),
      updatedAt: new Date("2026-11-25T00:00:00Z"),
      referees: [],
      refereeIds: [],
      result: {
        fixtureId: "fx-a1",
        state: "submitted",
        version: 1,
        currentRevision: 1,
        latestImportId: null,
        publishedRevision: null,
        publishedAt: null,
      },
    },
  ],
};

describe("FixtureManager redesigned admin matches UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders self-contained match cards with referee assignment and contextual actions", () => {
    const html = renderToStaticMarkup(
      <FixtureManager slug="s11" data={baseData} canApproveResults />,
    );

    expect(html).toContain("fixture-toolbar-card");
    expect(html).toContain("Review schedule requests");
    expect(html).toContain("Create a fixture");
    expect(html).toContain("fixture-filter-bar");
    expect(html).toContain("Needs referee");
    expect(html).toContain("Pending review");
    expect(html).toContain("fixture-round-section");
    expect(html).not.toContain("fixture-table-head");
    expect(
      html.match(/class="fixture-ref-label">Referee</g),
    ).toHaveLength(baseData.fixtures.length);

    // Active round (Group Stage) appears before fully ended round (Exhibition)
    expect(html.indexOf("A · 1")).toBeLessThan(html.indexOf("Exhibition 3"));

    // Clickable inline referee trigger collapses 4 referees to 2 names + "+2"
    expect(html).toContain("fixture-ref-trigger");
    expect(html).toContain('aria-label="Assign Referee"');
    expect(html).toContain("Lapis, Sonoaoi");
    expect(html).toContain("+2");
    expect(html).toContain("fixture-ref-pill is-missing");

    // Semantic status, contextual primary CTA, and compact icon group
    expect(html).toContain('data-needs-review="true"');
    expect(html).toContain("Approve &amp; publish result");
    expect(html).toContain("fixture-icon-group");
    expect(html).toContain("fixture-btn-referee");
    expect(html).toContain("fixture-btn-open");
    expect(html).toContain("fixture-btn-repost fixture-icon-btn");
    expect(html).toContain('aria-label="Manage fixture"');
  });

  it("offers automatic review to approvers before the first proposal and points approved results to publication", () => {
    const fixture = baseData.fixtures[1];
    function render(result: typeof fixture.result, canApproveResults = true) {
      return renderToStaticMarkup(
        <FixtureManager
          slug="s11"
          canApproveResults={canApproveResults}
          data={{ ...baseData, fixtures: [{ ...fixture, result }] }}
        />,
      );
    }
    expect(render(null)).toContain("Auto-review");
    expect(render(null, false)).not.toContain("Auto-review");
    expect(render(fixture.result)).not.toContain("Auto-review");
    const approved = render({ ...fixture.result!, state: "approved" });
    expect(approved).not.toContain("Auto-review");
    expect(approved).toContain("Publish approved result");
    expect(approved).toContain("/matches/fx-a1#release-heading");
  });

  it("renders redesigned Create / Edit fixture dialog form sections, matchup swap, progression, and sticky footer", () => {
    const knockoutData: FixtureWorkspace = {
      ...baseData,
      rounds: [
        {
          stage: "knockout",
          round: {
            id: "round-qf",
            editionSlug: "s11",
            stageId: "stage-ko",
            name: "Quarterfinals",
            position: 1,
            version: 0,
            scoringRules: null,
            standingsRules: null,
          },
        },
        ...baseData.rounds,
      ],
    };

    const createHtml = renderToStaticMarkup(
      <FixtureForm slug="s11" data={knockoutData} onCancel={() => {}} />,
    );
    expect(createHtml).toContain("Basic info");
    expect(createHtml).toContain("Fixture label");
    expect(createHtml).toContain("Competition round");
    expect(createHtml).toContain("fixture-dlg-side is-red");
    expect(createHtml).toContain("fixture-dlg-side is-blue");
    expect(createHtml).toContain('aria-label="Swap Red and Blue sides"');
    expect(createHtml).toContain("Explicit bracket progression");
    expect(createHtml).toContain("Schedule &amp; time zone");
    expect(createHtml).toContain("Match options");
    expect(createHtml).toContain("oclr-dialog-footer");
    expect(createHtml).toContain("Cancel");
    expect(createHtml).toContain("Create fixture");

    const editHtml = renderToStaticMarkup(
      <FixtureForm
        slug="s11"
        data={baseData}
        fixture={baseData.fixtures[1]}
        onCancel={() => {}}
      />,
    );
    expect(editHtml).toContain("Save fixture amendment");
    expect(editHtml).toContain("Changes will be saved to this fixture.");
  });
});
