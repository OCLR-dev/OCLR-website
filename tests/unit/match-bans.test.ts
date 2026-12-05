import { describe, expect, it } from "vitest";
import { reviewedResultSchema } from "../../src/lib/match-model";
import { previewRefereeResult } from "../../src/lib/referee-result";
import type { RefereeWorkspace } from "../../src/lib/referee-workspace";
import { normalizeReviewedBans } from "../../src/lib/results";

const HOME = "11111111-1111-4111-8111-111111111111";
const AWAY = "22222222-2222-4222-8222-222222222222";
const OTHER = "33333333-3333-4333-8333-333333333333";
const ROUND = "44444444-4444-4444-8444-444444444444";
const POOL = "55555555-5555-4555-8555-555555555555";
const ATTEMPT = "66666666-6666-4666-8666-666666666666";
const FINGERPRINT = "a".repeat(64);

const baseProposal = {
  schemaVersion: 1 as const,
  fixtureVersion: 1,
  roundId: ROUND,
  poolVersion: 1,
  poolSnapshot: {
    poolId: POOL,
    fmMode: "free_mod" as const,
    fmRestrictions: "",
    entries: [
      { beatmapId: 1001, category: "NM", position: 1 },
      { beatmapId: 1002, category: "NM", position: 2 },
      { beatmapId: 2001, category: "HD", position: 1 },
      { beatmapId: 9001, category: "TB", position: 1 },
    ],
  },
  teamIds: [HOME, AWAY] as [string, string],
  rosterSnapshot: [
    { teamId: HOME, osuIds: [10] },
    { teamId: AWAY, osuIds: [20] },
  ],
  rulesSnapshot: {
    version: "1",
    mode: "osu" as const,
    teamType: "team-vs" as const,
    scoringType: "scorev2" as const,
    aggregation: "sum" as const,
    playersPerTeam: 4,
    series: { type: "first_to" as const, wins: 6 },
    allowSubstitutions: false,
    allowShortHanded: false,
    failedScorePolicy: "include" as const,
    tiedMapPolicy: "require_replay" as const,
  },
  sourceFingerprint: FINGERPRINT,
  referee: {
    revision: 5,
    games: [
      {
        attemptId: ATTEMPT,
        beatmapId: 1001,
        category: "NM",
        winnerTeamId: HOME,
      },
    ],
  },
  decisions: [],
  publicNote: "",
  games: [],
  series: {
    homeWins: 1,
    awayWins: 0,
    tiedMaps: 0,
    includedGames: 1,
    winnerTeamId: HOME,
    draw: false,
    complete: true as const,
  },
};

describe("match bans model and validation", () => {
  it("accepts valid bans on reviewedResultSchema and rejects invalid team, duplicate map, or TB", () => {
    const valid = reviewedResultSchema.safeParse({
      ...baseProposal,
      bans: [
        { teamId: HOME, beatmapId: 1002, category: "NM", slot: "NM2", order: 1 },
        { teamId: AWAY, beatmapId: 2001, category: "HD", slot: "HD1", order: 2 },
      ],
    });
    expect(valid.success).toBe(true);

    expect(
      reviewedResultSchema.safeParse({
        ...baseProposal,
        bans: [{ teamId: OTHER, beatmapId: 1002, category: "NM" }],
      }).success,
    ).toBe(false);

    expect(
      reviewedResultSchema.safeParse({
        ...baseProposal,
        bans: [
          { teamId: HOME, beatmapId: 1002, category: "NM" },
          { teamId: AWAY, beatmapId: 1002, category: "NM" },
        ],
      }).success,
    ).toBe(false);

    expect(
      reviewedResultSchema.safeParse({
        ...baseProposal,
        bans: [{ teamId: HOME, beatmapId: 9001, category: "TB" }],
      }).success,
    ).toBe(false);
  });

  it("extracts active referee bans with pool slots and sequential order in previewRefereeResult", () => {
    const workspace = {
      fixture: {
        id: "77777777-7777-4777-8777-777777777777",
        label: "A · 9",
        roundId: ROUND,
        status: "in_progress",
        homeTeamId: HOME,
        awayTeamId: AWAY,
        version: 1,
      },
      rules: baseProposal.rulesSnapshot,
      dependencyFingerprint: FINGERPRINT,
      session: {
        revision: 8,
        dependencyFingerprint: FINGERPRINT,
        firstBanTeamId: HOME,
        firstPickTeamId: HOME,
        settings: {},
        basis: {
          policy: null,
          teamIds: [HOME, AWAY],
          maps: [
            { id: "e1", beatmapId: 1001, category: "NM", position: 1 },
            { id: "e2", beatmapId: 1002, category: "NM", position: 2 },
            { id: "e3", beatmapId: 2001, category: "HD", position: 1 },
          ],
          series: baseProposal.rulesSnapshot.series,
          tiedMapPolicy: "replay",
          exPlayersPerTeam: null,
        },
      },
      projection: {
        selections: [],
        activeSelections: [
          {
            id: "b1",
            stepIndex: 0,
            kind: "ban",
            teamId: HOME,
            entryId: "e2",
            beatmapId: 1002,
            category: "NM",
            attempts: [],
            voided: false,
          },
          {
            id: "b2",
            stepIndex: 1,
            kind: "ban",
            teamId: AWAY,
            entryId: "e3",
            beatmapId: 2001,
            category: "HD",
            attempts: [],
            voided: false,
          },
          {
            id: "p1",
            stepIndex: 2,
            kind: "pick",
            teamId: HOME,
            entryId: "e1",
            beatmapId: 1001,
            category: "NM",
            attempts: [
              {
                id: ATTEMPT,
                number: 1,
                status: "completed",
                winnerTeamId: HOME,
              },
            ],
            voided: false,
          },
        ],
        score: { [HOME]: 1, [AWAY]: 0 },
        nextStep: null,
        complete: true,
        issues: [],
        lastSelectionId: "p1",
      },
    } as unknown as RefereeWorkspace;

    const preview = previewRefereeResult(workspace);
    expect(preview?.blocker).toBeNull();
    expect(preview?.bans).toEqual([
      { teamId: HOME, beatmapId: 1002, category: "NM", slot: "NM2", order: 1 },
      { teamId: AWAY, beatmapId: 2001, category: "HD", slot: "HD1", order: 2 },
    ]);
  });

  it("normalizes pool bans and rejects played, TB, duplicate, or out-of-pool maps", () => {
    const context = {
      fixture: {
        homeTeamId: HOME,
        awayTeamId: AWAY,
      },
      pool: {
        id: POOL,
        version: 1,
        name: "Group Stage",
        fmMode: "free_mod" as const,
        fmRestrictions: "",
        entries: [
          { beatmapId: 1001, category: "NM" as const, position: 1 },
          { beatmapId: 1002, category: "NM" as const, position: 2 },
          { beatmapId: 2001, category: "HD" as const, position: 1 },
          { beatmapId: 9001, category: "TB" as const, position: 1 },
        ],
      },
    } as Parameters<typeof normalizeReviewedBans>[1];

    expect(normalizeReviewedBans([], context, new Set([1001]))).toBeUndefined();

    expect(
      normalizeReviewedBans(
        [
          { teamId: HOME, beatmapId: 1002, category: "nm" },
          { teamId: AWAY, beatmapId: 2001, category: "HD" },
        ],
        context,
        new Set([1001]),
      ),
    ).toEqual([
      { teamId: HOME, beatmapId: 1002, category: "NM", slot: "NM2", order: 1 },
      { teamId: AWAY, beatmapId: 2001, category: "HD", slot: "HD1", order: 2 },
    ]);

    expect(() =>
      normalizeReviewedBans(
        [{ teamId: HOME, beatmapId: 1001, category: "NM" }],
        context,
        new Set([1001]),
      ),
    ).toThrow(/played/i);

    expect(() =>
      normalizeReviewedBans(
        [{ teamId: HOME, beatmapId: 9001, category: "TB" }],
        context,
        new Set(),
      ),
    ).toThrow(/Tiebreaker/i);

    expect(() =>
      normalizeReviewedBans(
        [{ teamId: HOME, beatmapId: 99999, category: "NM" }],
        context,
        new Set(),
      ),
    ).toThrow(/mappool/i);

    expect(() =>
      normalizeReviewedBans(
        [{ teamId: OTHER, beatmapId: 1002, category: "NM" }],
        context,
        new Set(),
      ),
    ).toThrow(/match team/i);
  });
});
