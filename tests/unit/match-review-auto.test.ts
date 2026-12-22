import { seasonSettings } from "../../src/lib/season-settings";
import { describe, expect, it } from "vitest";
import {
  analyzeGameMods,
  buildAutoReviewPlan,
  canApplyReviewSuggestions,
  computeInitialAutoReview,
  decisionsFromAutoPlan,
  formatManualModSummary,
  toggleFmModSelection,
  toggleModSelection,
  type AutoReviewContext,
} from "../../src/lib/match-review-auto";
import { previewMatch, previewNewMpReview } from "../../src/lib/match-scoring";
import type { MatchGame, MatchSource } from "../../src/lib/match-model";

const rules = {
  version: "s11-v1",
  mode: "osu" as const,
  teamType: "team-vs" as const,
  scoringType: "scorev2" as const,
  aggregation: "sum" as const,
  playersPerTeam: 2,
  series: { type: "first_to" as const, wins: 2 },
  allowSubstitutions: false,
  allowShortHanded: false,
  failedScorePolicy: "include" as const,
  tiedMapPolicy: "require_replay" as const,
};

const context: AutoReviewContext = {
  fixture: {
    id: "11111111-1111-4111-8111-111111111111",
    homeTeamId: "22222222-2222-4222-8222-222222222222",
    awayTeamId: "33333333-3333-4333-8333-333333333333",
    status: "scheduled",
  },
  round: { scoringRules: rules, stage: "group" },
  teams: [
    {
      id: "22222222-2222-4222-8222-222222222222",
      name: "Red Team",
      members: [
        { osuId: 101, username: "RedOne" },
        { osuId: 102, username: "RedTwo" },
      ],
    },
    {
      id: "33333333-3333-4333-8333-333333333333",
      name: "Blue Team",
      members: [
        { osuId: 201, username: "BlueOne" },
        { osuId: 202, username: "BlueTwo" },
      ],
    },
  ],
  pool: {
    fmMode: "free_mod",
    fmRestrictions: "",
    entries: [
      { beatmapId: 1001, category: "NM", position: 1 },
      { beatmapId: 1002, category: "HD", position: 1 },
      { beatmapId: 1003, category: "FM", position: 1 },
      { beatmapId: 1004, category: "FM", position: 2 },
      { beatmapId: 1005, category: "TB", position: 1 },
    ],
  },
};

function makeGame(
  id: number,
  beatmapId: number,
  gameMods: string[],
  playerMods: [string[], string[], string[], string[]],
  homeWins = true,
  endTime: string | null = "2026-12-08T10:10:00Z",
): MatchGame {
  return {
    id,
    beatmapId,
    startTime: "2026-12-08T10:05:00Z",
    endTime,
    mode: "osu",
    teamType: "team-vs",
    scoringType: "scorev2",
    mods: gameMods,
    problems: [],
    beatmap: {
      setId: beatmapId,
      title: `Song ${beatmapId}`,
      artist: "Artist",
      difficulty: "Insane",
    },
    scores: [
      {
        osuId: 101,
        total: homeWins ? 800000 : 500000,
        team: "red",
        slot: 0,
        passed: true,
        mods: playerMods[0],
        accuracy: 0.98,
        combo: 500,
        providerFields: {},
        problems: [],
      },
      {
        osuId: 102,
        total: homeWins ? 750000 : 480000,
        team: "red",
        slot: 1,
        passed: true,
        mods: playerMods[1],
        accuracy: 0.97,
        combo: 450,
        providerFields: {},
        problems: [],
      },
      {
        osuId: 201,
        total: homeWins ? 600000 : 810000,
        team: "blue",
        slot: 2,
        passed: true,
        mods: playerMods[2],
        accuracy: 0.96,
        combo: 420,
        providerFields: {},
        problems: [],
      },
      {
        osuId: 202,
        total: homeWins ? 580000 : 790000,
        team: "blue",
        slot: 3,
        passed: true,
        mods: playerMods[3],
        accuracy: 0.95,
        combo: 410,
        providerFields: {},
        problems: [],
      },
    ],
  };
}

function makeSource(games: MatchGame[]): MatchSource {
  return {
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
    games,
  };
}

describe("match-review-auto mod picker and auto-check engine", () => {
  it("toggles mod pills with standard mutual exclusions", () => {
    expect(toggleModSelection([], "HD")).toEqual(["HD"]);
    expect(toggleModSelection(["HD"], "HR")).toEqual(["HD", "HR"]);
    expect(toggleModSelection(["HD", "HR"], "EZ")).toEqual(["HD", "EZ"]);
    expect(toggleModSelection(["DT"], "HT")).toEqual(["HT"]);
    expect(toggleModSelection(["NF"], "SD")).toEqual(["SD"]);
    expect(toggleModSelection(["HD", "HR", "NF"], "NM")).toEqual([]);
    expect(toggleModSelection(["HD", "HR"], "HD")).toEqual(["HR"]);
    expect(toggleFmModSelection(["NF"], "HD")).toEqual(["HD", "NF"]);
    expect(toggleFmModSelection(["HD", "HR", "NF"], "EZ")).toEqual([
      "HD",
      "EZ",
      "NF",
    ]);
    expect(toggleFmModSelection(["HD", "EZ", "NF"], "NF")).toEqual(["NF"]);
    expect(toggleFmModSelection(["HR", "NF"], "HR")).toEqual(["NF"]);
  });

  it("auto-checks Free Mod (HD/EZ + HR) loads, EZ warning, and requires manual evidence for overrides", () => {
    const fmGood = makeGame(1, 1003, ["NF"], [["HD"], ["HR"], ["HR"], ["HD"]]);
    const fmMissingBlue = makeGame(2, 1004, ["NF"], [["HD"], ["HR"], [], []]);
    const fmMissingHr = makeGame(
      3,
      1004,
      ["NF"],
      [["HD"], ["HD"], ["HD"], ["HR"]],
    );
    const fmWithEz = makeGame(
      4,
      1003,
      ["NF"],
      [["EZ"], ["HR"], ["HD"], ["HR"]],
    );
    const source = makeSource([fmGood, fmMissingBlue, fmMissingHr, fmWithEz]);
    const preview = previewMatch(source, context);

    const goodCheck = analyzeGameMods(preview.games[0], context);
    expect(goodCheck.isFm).toBe(true);
    expect(goodCheck.status).toBe("ok");
    expect(goodCheck.homeFmLoadedCount).toBe(2);
    expect(goodCheck.homeHdEzCount).toBe(1);
    expect(goodCheck.homeHrCount).toBe(1);
    expect(goodCheck.awayFmLoadedCount).toBe(2);

    const badCheck = analyzeGameMods(preview.games[1], context);
    expect(badCheck.status).toBe("needs_review");
    expect(badCheck.awayFmLoadedCount).toBe(0);
    expect(badCheck.issues).toContain(
      "Away team has no Free Mod (HD/HR/EZ) loaded.",
    );

    const missingHrCheck = analyzeGameMods(preview.games[2], context);
    expect(missingHrCheck.status).toBe("needs_review");
    expect(missingHrCheck.issues).toContain(
      "Home team needs at least 1 solo HR player for Free Mod.",
    );

    const ezCheck = analyzeGameMods(preview.games[3], context);
    expect(ezCheck.status).toBe("needs_review");
    expect(ezCheck.hasEz).toBe(true);
    expect(ezCheck.issues).toContain(
      "EZ detected. Verify the saved scoring rules; the preview uses the recorded MP scores.",
    );

    const corrected = analyzeGameMods(preview.games[1], context, {
      201: ["HR", "NF"],
      202: ["HD", "NF"],
    });
    expect(corrected.status).toBe("needs_review");
    expect(corrected.awayFmLoadedCount).toBe(2);
    expect(corrected.players[2].source).toBe("manual");

    const note = formatManualModSummary(corrected.players, (id) => `P${id}`);
    expect(note).toContain("P201 [HR+NF]");
  });

  it("accepts optional TB mods while retaining checks for incomplete or edited evidence", () => {
    const tb = makeGame(3, 1005, ["NF"], [["HD"], ["EZ"], [], []]);
    const source = makeSource([
      makeGame(1, 1001, [], [[], [], [], []]),
      makeGame(2, 1002, ["HD"], [[], [], [], []], false),
      tb,
    ]);
    const decisions = computeInitialAutoReview(source, context, false);
    expect(decisions[3]).toMatchObject({
      included: true,
      complianceConfirmed: true,
      reason: "",
    });
    expect(decisions[2].complianceConfirmed).toBe(false);

    const preview = previewNewMpReview(source, context);
    const edited = buildAutoReviewPlan(preview, context, {
      3: { 101: ["HR"] },
    });
    expect(edited.byGame[3].action).toBe("manual");
    tb.scores[0].problems.push("Player mod data is unavailable.");
    expect(computeInitialAutoReview(source, context, false)).toEqual({});
  });

  it("checks EX player counts, undeclared EX games, and EX captain restriction", () => {
    const exRules = {
      ...rules,
      playersPerTeam: 4,
      exPlayersPerTeam: 3,
      series: { type: "first_to" as const, wins: 1 },
    };
    const makeExGame = (
      id: number,
      beatmapId: number,
      homeIds: number[],
      awayIds: number[],
    ): MatchGame => ({
      id,
      beatmapId,
      startTime: "2026-12-08T10:05:00Z",
      endTime: "2026-12-08T10:10:00Z",
      mode: "osu",
      teamType: "team-vs",
      scoringType: "scorev2",
      mods: ["NF"],
      problems: [],
      beatmap: {
        setId: beatmapId,
        title: "EX Map",
        artist: "A",
        difficulty: "D",
      },
      scores: [
        ...homeIds.map((osuId, idx) => ({
          osuId,
          total: 700000,
          team: "red" as const,
          slot: idx,
          passed: true,
          mods: [] as string[],
          accuracy: 0.98,
          combo: 400,
          providerFields: {},
          problems: [],
        })),
        ...awayIds.map((osuId, idx) => ({
          osuId,
          total: 600000,
          team: "blue" as const,
          slot: idx + 4,
          passed: true,
          mods: [] as string[],
          accuracy: 0.97,
          combo: 380,
          providerFields: {},
          problems: [],
        })),
      ],
    });
    const exContextBase: AutoReviewContext = {
      ...context,
      round: { scoringRules: exRules, stage: "group" },
      teams: [
        {
          id: context.fixture.homeTeamId,
          name: "Red Team",
          captainId: 101,
          members: [
            { osuId: 101, username: "RedCap" },
            { osuId: 102, username: "Red2" },
            { osuId: 103, username: "Red3" },
            { osuId: 104, username: "Red4" },
          ],
        },
        {
          id: context.fixture.awayTeamId,
          name: "Blue Team",
          captainId: 201,
          members: [
            { osuId: 201, username: "BlueCap" },
            { osuId: 202, username: "Blue2" },
            { osuId: 203, username: "Blue3" },
            { osuId: 204, username: "Blue4" },
          ],
        },
      ],
    };

    // The same recorded players can have different Tiers in another edition.
    expect(
      seasonSettings({ slug: "s11", seasonSettings: { exTiers: false } })
        .exTiers,
    ).toBe(false);
    expect(
      seasonSettings({ slug: "cup", seasonSettings: { exTiers: true } })
        .exTiers,
    ).toBe(true);
    const cleanExSource = makeSource([
      makeExGame(1, 1001, [102, 103, 104], [202, 203, 204]),
    ]);
    const declaredCtx: AutoReviewContext = {
      ...exContextBase,
      exDeclarations: [{ id: "ex-1", beatmapId: 1001, exMode: true }],
    };
    expect(computeInitialAutoReview(cleanExSource, declaredCtx, false)).toEqual(
      {},
    );
    expect(
      previewNewMpReview(cleanExSource, declaredCtx).games[0].problems,
    ).toEqual([]);
    const publishedTiers = {
      ...declaredCtx,
      exLineupTiers: { 102: 2, 103: 3, 104: 4, 202: 2, 203: 3, 204: 4 },
    };
    const validPlan = buildAutoReviewPlan(
      previewNewMpReview(cleanExSource, publishedTiers),
      publishedTiers,
    );
    expect(validPlan.byGame[1]).toMatchObject({
      action: "include",
      exLineupVerified: true,
      lineupIssues: [],
    });
    expect(decisionsFromAutoPlan(validPlan, {})[1].complianceConfirmed).toBe(
      false,
    );

    const incompleteTiers = {
      ...declaredCtx,
      exLineupTiers: { 102: 1, 103: 3, 104: 4, 202: 2, 203: 3 },
    };
    const flagged = buildAutoReviewPlan(
      previewNewMpReview(cleanExSource, incompleteTiers),
      incompleteTiers,
    ).byGame[1];
    expect(
      buildAutoReviewPlan(
        previewNewMpReview(cleanExSource, declaredCtx),
        declaredCtx,
      ).byGame[1].lineupIssues,
    ).toEqual([
      "Verify EX lineup eligibility against the tournament rules manually.",
    ]);
    expect(flagged.action).toBe("manual");
    expect(flagged.exLineupVerified).toBeUndefined();
    expect(flagged.lineupIssues).toEqual([
      "EX mode check: T1 player (Red2) played in this EX game.",
      "EX mode check: no published Tier for player (Blue4).",
    ]);

    const shortExSource = makeSource([
      makeExGame(1, 1001, [102, 103], [202, 203, 204]),
    ]);
    expect(
      previewNewMpReview(shortExSource, declaredCtx).games[0].problems,
    ).toContain("EX mode expects 3v3, but recorded 2v3.");
    // Earlier saved proposals can still be reconstructed.
    expect(previewMatch(shortExSource, declaredCtx).games[0].problems).toEqual(
      [],
    );
    expect(
      previewNewMpReview(shortExSource, exContextBase).games[0].problems,
    ).toEqual([]);

    // Undeclared 3v3 in 4v4 match flags manual review and does not auto-confirm
    const undeclaredPlan = buildAutoReviewPlan(
      previewMatch(cleanExSource, exContextBase),
      exContextBase,
    );
    expect(undeclaredPlan.byGame[1].action).toBe("manual");
    expect(undeclaredPlan.byGame[1].lineupIssues[0]).toContain(
      "matches EX mode (3v3) without an EX declaration",
    );
    expect(
      computeInitialAutoReview(cleanExSource, exContextBase, false),
    ).toEqual({});

    // Declared EX 3v3 with captain playing flags EX captain check
    const capExSource = makeSource([
      makeExGame(2, 1001, [101, 103, 104], [202, 203, 204]),
    ]);
    const capPlan = buildAutoReviewPlan(
      previewNewMpReview(capExSource, publishedTiers),
      publishedTiers,
    );
    expect(capPlan.byGame[2].action).toBe("manual");
    expect(capPlan.byGame[2].lineupIssues).toContain(
      "EX mode check: team captain (RedCap) played in this EX game.",
    );
  });

  it("requires manual review for customized FM rules and unrecognized mods", () => {
    const game = makeGame(1, 1003, ["NF"], [["HD"], ["HR"], ["HD"], ["HR"]]);
    const custom: AutoReviewContext = {
      ...context,
      pool: { ...context.pool!, fmRestrictions: "Tournament-specific rules" },
    };
    const preview = previewMatch(makeSource([game]), context);
    expect(buildAutoReviewPlan(preview, custom).byGame[1].action).toBe(
      "manual",
    );
    expect(
      buildAutoReviewPlan(preview, {
        ...context,
        pool: { ...context.pool!, fmMode: null },
      }).byGame[1].action,
    ).toBe("manual");
    game.scores[0].mods.push("SD");
    const flagged = buildAutoReviewPlan(
      previewMatch(makeSource([game]), context),
      context,
    ).byGame[1];
    expect(flagged.action).toBe("manual");
    expect(flagged.modCheck.players[0].disallowedMods).toEqual(["SD"]);
    expect(toggleFmModSelection([], "HD")).toEqual(["HD"]);
  });

  it("does not infer warmups or later exclusions and keeps existing decisions", () => {
    const source = makeSource([
      makeGame(1, 9999, ["NF"], [[], [], [], []]),
      makeGame(2, 1004, ["NF"], [[], [], [], []], true, null),
      makeGame(3, 1001, ["NF"], [[], [], [], []]),
      makeGame(4, 1003, ["NF"], [["HD"], ["HR"], ["HD"], ["HR"]]),
      makeGame(5, 1002, ["HD", "NF"], [[], [], [], []], false),
    ]);
    const plan = buildAutoReviewPlan(previewMatch(source, context), context);
    expect(
      Object.values(plan.byGame).map((suggestion) => suggestion.action),
    ).toEqual(["manual", "exclude", "include", "include", "include"]);
    const existingDecision = {
      gameId: 3,
      included: false,
      reason: "Reviewed warmup",
      complianceConfirmed: false,
      substitutions: [],
    };
    const applied = decisionsFromAutoPlan(plan, { 3: existingDecision });
    expect(applied[3]).toBe(existingDecision);
    expect(applied[4].complianceConfirmed).toBe(false);
    expect(computeInitialAutoReview(source, context, false)).toEqual({});

    const rematchSource = makeSource([
      makeGame(10, 1001, ["NF"], [[], [], [], []], true, null),
      makeGame(11, 1001, ["NF"], [[], [], [], []]),
    ]);
    const rematchPlan = buildAutoReviewPlan(
      previewMatch(rematchSource, context),
      context,
    );
    expect(rematchPlan.byGame[10].action).toBe("manual");
    expect(rematchPlan.byGame[11].action).toBe("manual");
  });

  it("only prefills a clean closed series and leaves compliance unconfirmed", () => {
    const source = makeSource([
      makeGame(1, 1001, ["NF"], [[], [], [], []]),
      makeGame(2, 1002, ["HD"], [[], [], [], []]),
    ]);
    expect(computeInitialAutoReview(source, context, false)[1]).toMatchObject({
      included: true,
      complianceConfirmed: false,
    });
    expect(computeInitialAutoReview(source, context, true)).toEqual({});
    expect(
      canApplyReviewSuggestions({ ...source, currentGameId: 2 }, false),
    ).toBe(false);
    const live = {
      ...source,
      match: { ...source.match, endTime: null },
      events: [],
    };
    expect(computeInitialAutoReview(live, context, false)).toEqual({});
    expect(
      computeInitialAutoReview(
        { ...source, warnings: ["Untrusted page"] },
        context,
        false,
      ),
    ).toEqual({});
  });
});
