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
import { StreamingManager } from "../../src/components/streaming-manager";
import { RemoteReadOnlyContext } from "../../src/components/staff-read-only";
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

    expect(html).toMatch(
      /aria-controls="[^"]*-panel-review" aria-selected="true"/,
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

  it("offers only missing roster members and recalculates the private MP preview after saving", () => {
    const data = baseReview();
    data.context.teams[1].members.push({ osuId: 202, username: "BlueTwo" });
    const render = () =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <MatchReviewPanel slug="s11" data={data} />
        </NextIntlClientProvider>,
      );
    const before = render();
    expect(before).toContain('<option value="202">BlueTwo</option>');
    expect(before).not.toContain('<option value="201">BlueOne</option>');
    data.draftScores = [
      {
        gameId: 5001,
        osuId: 202,
        total: 200000,
        team: "blue",
        mods: ["HR"],
        accuracy: null,
        passed: true,
        combo: null,
        slot: null,
        evidence: "Private draft evidence",
      },
    ];
    const after = render();
    expect(after).toContain("940,000");
    expect(after).toContain("Private draft evidence");
    expect(after).toContain("Remove draft score");
    expect(after).not.toContain('<option value="202">BlueTwo</option>');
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
    expect(html).toContain(
      "1 included games still need mod and rule confirmation",
    );
    expect(html).toContain("Confirm all compliant (1)");
    expect(html).not.toContain("confirm mod and rule compliance.");
    expect(html).not.toContain("Official teams and scoring rules");
    expect(html).not.toContain("Back to overview");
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
    expect(resolveMatchReviewTabFromHash("#bans", false)).toBe("release");
    expect(resolveMatchReviewTabFromHash("#saved-games", false)).toBe(
      "release",
    );
    expect(resolveMatchReviewTabFromHash("#saved-game", false)).toBe("release");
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

  function publishedReview(): MatchReview {
    const base = baseReview();
    base.context.fixture.publishedAt = new Date("2026-12-08T09:00:00Z");
    base.context.round.scoringRules = {
      ...base.context.round.scoringRules!,
      series: { type: "first_to", wins: 1 },
    };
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
    return {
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
  }

  function renderOverview(data: MatchReview, readOnly = false) {
    return renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <RemoteReadOnlyContext value={readOnly}>
          <MatchReviewPanel
            slug="s11"
            data={data}
            streamingPanel={<section id="broadcast">Broadcast panel</section>}
            streamingSummary={{
              streamerName: "CasterOne",
              commentatorCount: 1,
              hasVod: false,
            }}
          />
        </RemoteReadOnlyContext>
      </NextIntlClientProvider>,
    );
  }

  it("opens the pre-match overview with staff assignments and a link to the referee panel", () => {
    const data = baseReview();
    data.source = null;
    data.preview = null;
    data.importId = null;
    delete data.refereeMpId;
    data.assignedReferees = ["RefOne", "RefTwo"];
    data.context.canApprove = false;
    const html = renderOverview(data);

    expect(html).toMatch(
      /aria-controls="[^"]*-panel-release" aria-selected="true"/,
    );
    expect(html).toContain("RefOne, RefTwo");
    expect(html).toContain("CasterOne");
    expect(html).toContain(
      `href="/admin/tournaments/s11/matches/${data.context.fixture.id}/referee"`,
    );
    expect(html).not.toContain(
      `href="/tournaments/s11/matches/${data.context.fixture.id}"`,
    );
  });

  it("offers a missing slot only to admins and displays one-based lobby positions", () => {
    const data = publishedReview();
    const supplement = {
      baseRevision: null,
      sourceImportId: data.importId!,
      sourceFingerprint: source.fingerprint,
      scores: [
        {
          gameId: 5001,
          osuId: 201,
          team: "blue" as const,
          slot: null as number | null,
          mods: ["NF"],
          combo: null,
          accuracy: null,
          passed: true,
          total: 1234,
          evidence: "Synthetic score",
        },
      ],
    };
    data.published!.proposal!.scoreSupplement = supplement;
    expect(renderOverview(data)).not.toContain("Add lobby slot");
    data.context.canApprove = true;
    expect(renderOverview(data)).toContain("Add lobby slot");
    supplement.scores[0].slot = 7;
    const html = renderOverview(data);
    expect(html).toContain("Lobby slot 8");
    expect(html).not.toContain("Add lobby slot");
  });

  it("opens the published overview for a referee with re-review but no admin controls", () => {
    const data = publishedReview();
    const html = renderOverview(data);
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
    expect(html).toContain(
      `href="/tournaments/s11/matches/${data.context.fixture.id}"`,
    );
    expect(html).toContain("Score progression");
    expect(html).toContain(
      `https://osu.ppy.sh/community/matches/${data.source!.match.id}`,
    );
    expect(html.match(/id="saved-game"/g)).toHaveLength(1);
    expect(html).toContain("Re-review MP");
    expect(html).not.toContain("Edit bans");
    expect(html).not.toContain("Unpublish result");
  });

  it("reviews the proposed correction against the published score and keeps bans on the published revision", () => {
    const data = publishedReview();
    const published = data.published!;
    const correction = structuredClone(published);
    published.proposal!.bans = [
      { teamId: homeId, beatmapId: 1001, category: "NM", slot: "NM1" },
    ];
    correction.revision = 2;
    correction.approvedBy = null;
    correction.approvedAt = null;
    const proposal = correction.proposal!;
    proposal.series.homeWins = 0;
    proposal.series.awayWins = 1;
    proposal.series.winnerTeamId = awayId;
    proposal.games[0].awayScore = 840000;
    proposal.games[0].winnerTeamId = awayId;
    data.current = correction;
    data.revisions = [correction, published];
    data.context.canApprove = true;
    data.context.result = {
      ...data.context.result!,
      state: "submitted",
      currentRevision: 2,
    };

    const html = renderOverview(data);
    const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("Published · Rev #1 1 : 0");
    expect(text).toContain("Pending approval · Rev #2 0 : 1");
    expect(text).toContain("Winner changed");
    expect(text).toContain("Blue team · Published score 740,000 → 840,000");
    expect(html).toMatch(
      /aria-label="Game 1 [^"]*Blue Team · 0 : 1 · Changes"/,
    );
    const bans = html.match(/<section id="bans"[^>]*>[\s\S]*?<\/section>/)?.[0];
    expect(bans).toContain("Published · Rev #1");
    expect(bans?.replace(/<[^>]+>/g, "")).toContain(
      "Current proposal · Banned beatmaps (0)",
    );
    expect(bans).toContain("NM1");
    expect(bans).toContain("Edit bans");
    expect(bans).not.toContain("Save match bans");
    expect(html).toMatch(
      /<button[^>]*disabled=""[^>]*>Approve &amp; publish result<\/button>/,
    );
    expect(html).toContain("Unpublish result");

    const readOnly = renderOverview(data, true);
    expect(readOnly).toContain("Winner changed");
    expect(readOnly).not.toContain("Approve &amp; publish result");
    expect(readOnly).not.toContain("Edit bans");
    expect(readOnly).not.toContain("Unpublish result");
  });

  it("keeps rejection available when a private or unreadable proposal cannot be published", () => {
    const data = publishedReview();
    data.context.canApprove = true;
    data.context.fixture.publishedAt = null;
    data.published = null;
    data.context.result = {
      ...data.context.result!,
      state: "submitted",
      publishedRevision: null,
      publishedAt: null,
    };
    data.current!.approvedAt = null;
    data.current!.approvedBy = null;
    const privateMatch = renderOverview(data);
    expect(privateMatch).toContain("Publish the fixture and approve");
    expect(privateMatch).not.toContain("I reviewed the effect on dependent");
    expect(privateMatch).toContain("Reject proposed result");

    data.context.fixture.publishedAt = new Date("2026-12-08T09:00:00Z");
    data.current!.proposal = null;
    const unreadable = renderOverview(data);
    expect(unreadable).toMatch(
      /<button[^>]*disabled=""[^>]*>Approve &amp; publish result<\/button>/,
    );
    expect(unreadable).toMatch(
      /<button(?![^>]*disabled)[^>]*>Reject proposed result<\/button>/,
    );
  });

  it("renders team avatars (custom avatarKey and captain fallback) and winner/loser score contrast in the review header", () => {
    const data = publishedReview();
    const avatarId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    data.context.teams = [
      { ...data.context.teams[0], captainId: 101, avatarKey: avatarId },
      { ...data.context.teams[1], captainId: 201, avatarKey: null },
    ];
    const html = renderOverview(data);
    expect(html).toContain(`/api/teams/${homeId}/avatar?v=${avatarId}`);
    expect(html).toContain(
      `/api/osu-images/avatar/${data.context.teams[1].captainId}`,
    );
    expect(html).toContain('data-side="home" data-winner="true"');
    expect(html).toContain('data-side="away" data-loser="true"');
    expect(html).toContain('id="fixture-heading"');
  });

  it("gates Tab 2 behind the Re-review summary card when a review record already exists and removes Back to overview and rosters drawer", () => {
    const data = publishedReview();
    const html = renderOverview(data);
    expect(html).not.toContain("Back to overview");
    expect(html).not.toContain("Official teams and scoring rules");
    expect(html).toContain('id="rereview-gate-heading"');
    expect(html).toContain("Existing review record");
    expect(html).toMatch(/<button[^>]*>Re-review<\/button>/);
    expect(html).not.toContain("Submit proposed result");

    const readOnlyHtml = renderOverview(data, true);
    expect(readOnlyHtml).toContain("Existing review record");
    expect(readOnlyHtml).not.toMatch(/<button[^>]*>Re-review<\/button>/);
  });

  it("renders StreamingManager detail mode without My broadcast tasks or duplicated match pairing header", () => {
    const fixture = {
      id: "11111111-1111-4111-8111-111111111111",
      roundId: "44444444-4444-4444-8444-444444444444",
      roundName: "Group Stage",
      roundPosition: 1,
      label: "D · 8",
      home: { id: homeId, name: "Red Team", source: null, outcome: null },
      away: { id: awayId, name: "Blue Team", source: null, outcome: null },
      scheduledAt: "2026-12-12T12:00:00Z",
      timeZone: "Asia/Taipei",
      status: "ended" as const,
      completed: true,
      version: 1,
      streamRevision: 2,
      assignment: {
        userId: 11204891,
        username: "Lapis",
        source: "self" as const,
        assignedBy: 11204891,
        assignedByName: "Lapis",
        assignedAt: "2026-12-11T10:40:00Z",
        needsConfirmation: false,
        eligible: true,
        conflicts: [],
      },
      commentators: [],
      conflicts: [],
      sameStartBookings: [],
      vodUrl: "https://example.com/vod/123",
      canEditVod: true,
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <StreamingManager
          slug="s11"
          detail
          data={{
            actorId: 11204891,
            canSelect: true,
            canSelectCommentary: true,
            canManage: true,
            operational: true,
            candidates: [],
            commentaryCandidates: [],
            filters: { date: "", round: "", view: "all" },
            rounds: [],
            fixtures: [fixture],
            history: [],
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(html).not.toContain("My broadcast tasks");
    expect(html).not.toContain("streaming-pairing");
    expect(html).toContain('aria-label="D · 8"');
    expect(html).toContain('data-detail="true"');
    expect(html).toContain("Streamer");
    expect(html).toContain("Commentators");
    expect(html).toContain("Match recording");
    expect(html).toContain("Watch match recording");
    expect(html).toContain("Streaming task history");
  });
});
