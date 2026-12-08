import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import zhHant from "../../messages/zh-Hant";
import { MatchReviewPanel } from "../../src/components/match-review";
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
});
