import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import zhHant from "../../messages/zh-Hant";
import {
  MatchReviewPanel,
  resolveMatchReviewTabFromHash,
} from "../../src/components/match-review";
import { previewMatch } from "../../src/lib/match-scoring";
import type { MatchSource } from "../../src/lib/match-model";
import type { MatchReview } from "../../src/lib/result-review";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const homeId = "22222222-2222-4222-8222-222222222222";
const awayId = "33333333-3333-4333-8333-333333333333";

const source: MatchSource = {
  schemaVersion: 1,
  apiVersion: "20220705",
  fetchedAt: "2026-12-08T10:30:00Z",
  fingerprint: "a".repeat(64),
  match: {
    id: 116543210,
    title: "OCLR S11: (Red Team) vs (Blue Team)",
    startTime: "2026-12-08T10:00:00Z",
    endTime: "2026-12-08T10:25:00Z",
  },
  firstEventId: 1,
  latestEventId: 10,
  currentGameId: null,
  pages: 1,
  complete: true,
  warnings: [],
  events: [
    {
      id: 10,
      at: "2026-12-08T10:25:00Z",
      type: "match-disbanded",
      actorOsuId: null,
      gameId: null,
    },
  ],
  games: [
    {
      id: 5001,
      beatmapId: 1003,
      startTime: "2026-12-08T10:05:00Z",
      endTime: "2026-12-08T10:08:00Z",
      mode: "osu",
      teamType: "team-vs",
      scoringType: "scorev2",
      mods: ["NF"],
      problems: [],
      beatmap: {
        setId: 1003,
        title: "Free Mod Anthem",
        artist: "Artist",
        difficulty: "Extra",
      },
      scores: [
        {
          osuId: 101,
          total: 810000,
          team: "red",
          slot: 0,
          passed: true,
          mods: ["HD"],
          accuracy: 0.98,
          combo: 600,
          providerFields: {},
          problems: [],
        },
        {
          osuId: 201,
          total: 740000,
          team: "blue",
          slot: 1,
          passed: true,
          mods: [],
          accuracy: 0.96,
          combo: 510,
          providerFields: {},
          problems: [],
        },
      ],
    },
  ],
};

const baseReview = (): MatchReview => {
  const context: MatchReview["context"] = {
    fixture: {
      id: "11111111-1111-4111-8111-111111111111",
      editionSlug: "s11",
      roundId: "44444444-4444-4444-8444-444444444444",
      label: "GS-1",
      homeTeamId: homeId,
      awayTeamId: awayId,
      scheduledAt: new Date("2026-12-08T10:00:00Z"),
      timeZone: "Asia/Taipei",
      status: "scheduled",
      mappoolId: "55555555-5555-4555-8555-555555555555",
      position: 1,
      homeSourceId: null,
      homeSourceOutcome: null,
      awaySourceId: null,
      awaySourceOutcome: null,
      publishedAt: null,
      assignmentRevision: 1,
      streamRevision: 0,
      version: 1,
      updatedAt: new Date("2026-12-08T10:00:00Z"),
    },
    round: {
      id: "44444444-4444-4444-8444-444444444444",
      editionSlug: "s11",
      stageId: "77777777-7777-4777-8777-777777777777",
      name: "Group Stage",
      stage: "group",
      position: 1,
      version: 1,
      standingsRules: null,
      scoringRules: {
        version: "s11-v1",
        mode: "osu",
        teamType: "team-vs",
        scoringType: "scorev2",
        aggregation: "sum",
        playersPerTeam: 1,
        series: { type: "first_to", wins: 4 },
        allowSubstitutions: false,
        allowShortHanded: false,
        failedScorePolicy: "include",
        tiedMapPolicy: "require_replay",
      },
    },
    teams: [
      {
        id: homeId,
        name: "Red Team",
        captainId: 101,
        members: [{ osuId: 101, username: "RedOne" }],
      },
      {
        id: awayId,
        name: "Blue Team",
        captainId: 201,
        members: [{ osuId: 201, username: "BlueOne" }],
      },
    ],
    pool: {
      id: "55555555-5555-4555-8555-555555555555",
      name: "GS Pool",
      version: 1,
      fmMode: "free_mod",
      fmRestrictions: "",
      entries: [
        {
          beatmapId: 1003,
          category: "FM",
          position: 1,
          title: "Free Mod Anthem",
        },
      ],
    },
    exDeclarations: [],
    refereeBans: [],
    result: null,
    canRecord: true,
    canApprove: true,
    canViewAll: true,
  };
  return {
    context,
    refereeMpId: 116543210,
    source,
    importId: "66666666-6666-4666-8666-666666666666",
    sourceError: null,
    preview: previewMatch(source, context),
    imports: [],
    revisions: [],
    current: null,
    published: null,
    diff: null,
    dependents: [],
  };
};

describe("MatchReviewPanel streamlined workflow and Free Mod review", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders auto-check summary, referee MP prefill, loaded player mods, and clickable FM mod picker", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MatchReviewPanel slug="s11" data={baseReview()} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Auto-check summary");
    expect(html).toContain("Apply auto-check suggestions");
    expect(html).toContain("Saved referee room: MP #116543210.");
    expect(html).toContain("Loaded mods");
    expect(html).toContain("FM review needed");
    expect(html).toContain("Free Mod auto-check");
    expect(html).toContain("Away team has no Free Mod (HD/HR/EZ) loaded.");
    expect(html).toContain('data-mod-code="HD"');
    expect(html).toContain('data-mod-code="HR"');
    expect(html).toContain('data-mod-code="EZ"');
    expect(html).toContain('data-mod-code="NF"');
    expect(html).toContain('aria-label="Mods for BlueOne"');
    // FM mod picker must only offer NF, HD, HR, EZ
    const bluePickerMatch = html.match(
      /aria-label="Mods for BlueOne"[^>]*>([\s\S]*?)<\/div>/,
    );
    expect(bluePickerMatch).not.toBeNull();
    expect(bluePickerMatch![1]).toContain('data-mod-code="NF"');
    expect(bluePickerMatch![1]).toContain('data-mod-code="HD"');
    expect(bluePickerMatch![1]).toContain('data-mod-code="HR"');
    expect(bluePickerMatch![1]).toContain('data-mod-code="EZ"');
    expect(bluePickerMatch![1]).not.toContain('data-mod-code="NM"');
    expect(bluePickerMatch![1]).not.toContain('data-mod-code="DT"');
    expect(bluePickerMatch![1]).not.toContain('data-mod-code="HT"');
    expect(bluePickerMatch![1]).not.toContain('data-mod-code="FL"');
  });

  it("renders Traditional Chinese labels for auto-check and Free Mod review", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="zh-Hant" messages={zhHant} timeZone="UTC">
        <MatchReviewPanel slug="s11" data={baseReview()} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("自動校對總覽");
    expect(html).toContain("套用自動校對建議");
    expect(html).toContain("載入 Mods");
  });

  it("prefills clean games while leaving every confirmation unchecked", () => {
    const cleanReview = baseReview();
    // Make it a 1-win series with both sides loading valid FM mods so it completes cleanly
    cleanReview.context.round.scoringRules = {
      ...cleanReview.context.round.scoringRules!,
      series: { type: "first_to", wins: 1 },
    };
    cleanReview.source = {
      ...source,
      games: [
        {
          ...source.games[0],
          scores: [
            source.games[0].scores[0],
            { ...source.games[0].scores[1], mods: ["HR"] },
          ],
        },
      ],
    };
    cleanReview.preview = previewMatch(cleanReview.source, cleanReview.context);

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MatchReviewPanel slug="s11" data={cleanReview} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('data-decision="included"');
    expect(html).not.toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*>Submit proposed result<\/button>/,
    );
  });

  it("shows the saved room as an alternative without replacing an imported source", () => {
    const data = { ...baseReview(), refereeMpId: 116543211 };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MatchReviewPanel slug="s11" data={data} />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('value="116543210"');
    expect(html).toContain("Saved referee room: MP #116543211.");
    expect(html).toContain("Use referee MP");
  });

  it("maps section and tab hashes to the matching workspace tab", () => {
    expect(resolveMatchReviewTabFromHash("#broadcast", true)).toBe("streaming");
    expect(resolveMatchReviewTabFromHash("#broadcast", false)).toBeNull();
    expect(resolveMatchReviewTabFromHash("#streaming", true)).toBe("streaming");
    expect(resolveMatchReviewTabFromHash("#release-heading", false)).toBe(
      "release",
    );
    expect(resolveMatchReviewTabFromHash("#games-heading", false)).toBe(
      "review",
    );
    expect(resolveMatchReviewTabFromHash("#result-source-heading", false)).toBe(
      "review",
    );
    expect(resolveMatchReviewTabFromHash("#history", false)).toBe("history");
    expect(resolveMatchReviewTabFromHash("#history-heading", false)).toBe(
      "history",
    );
    expect(resolveMatchReviewTabFromHash("#unknown", true)).toBeNull();
    expect(resolveMatchReviewTabFromHash("", true)).toBeNull();
  });

  it("hides the MP review tabpanel when release is the default tab and wires ARIA tabpanel controls", () => {
    const base = baseReview();
    const publishedRevision: NonNullable<MatchReview["published"]> = {
      fixtureId: base.context.fixture.id,
      revision: 1,
      importId: base.importId,
      createdBy: 101,
      createdAt: new Date("2026-12-08T10:35:00Z"),
      approvedBy: 101,
      approvedAt: new Date("2026-12-08T10:40:00Z"),
      reason: "Initial publication",
      proposal: {
        schemaVersion: 1,
        fixtureVersion: base.context.fixture.version,
        roundId: base.context.round.id,
        poolVersion: null,
        poolSnapshot: null,
        teamIds: [homeId, awayId],
        rosterSnapshot: [
          { teamId: homeId, osuIds: [101] },
          { teamId: awayId, osuIds: [201] },
        ],
        rulesSnapshot: base.context.round.scoringRules,
        sourceFingerprint: source.fingerprint,
        decisions: [
          {
            gameId: 5001,
            included: true,
            reason: "",
            complianceConfirmed: true,
            substitutions: [],
          },
        ],
        publicNote: "",
        games: [
          {
            gameId: 5001,
            beatmapId: 1003,
            beatmap: source.games[0].beatmap,
            mods: ["NF"],
            scoringType: "scorev2",
            homeScore: 810000,
            awayScore: 740000,
            winnerTeamId: homeId,
            tied: false,
          },
        ],
        series: {
          homeWins: 1,
          awayWins: 0,
          tiedMaps: 0,
          includedGames: 1,
          winnerTeamId: homeId,
          draw: false,
          complete: true,
        },
      },
    };
    const publishedData: MatchReview = {
      ...base,
      context: {
        ...base.context,
        canApprove: false,
        result: {
          fixtureId: base.context.fixture.id,
          state: "approved",
          currentRevision: 1,
          latestImportId: base.importId,
          publishedRevision: 1,
          publishedAt: new Date("2026-12-08T10:40:00Z"),
          version: 2,
        },
      },
      current: publishedRevision,
      published: publishedRevision,
      revisions: [publishedRevision],
    };

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MatchReviewPanel
          slug="s11"
          data={publishedData}
          streamingPanel={<section id="broadcast">Broadcast panel</section>}
          streamingSummary={{
            streamerName: "CasterOne",
            commentatorCount: 1,
            hasVod: false,
          }}
        />
      </NextIntlClientProvider>,
    );

    // Release tabpanel is active (not hidden); review/streaming/history panels are hidden
    expect(html).toMatch(
      /id="[^"]*-panel-release" role="tabpanel" aria-labelledby="[^"]*-tab-release">/,
    );
    expect(html).toMatch(
      /id="[^"]*-panel-review" role="tabpanel" aria-labelledby="[^"]*-tab-review" hidden="">/,
    );
    expect(html).toMatch(
      /id="[^"]*-panel-streaming" role="tabpanel" aria-labelledby="[^"]*-tab-streaming" hidden="">/,
    );
    expect(html).toMatch(
      /id="[^"]*-panel-history" role="tabpanel" aria-labelledby="[^"]*-tab-history" hidden="">/,
    );
    // Non-approver published match renders Recorded MP scores in Tab 1 instead of an empty left column
    expect(html).toContain("Recorded MP scores");
    expect(html).toContain("Edit scores / re-review MP →");
  });
});
