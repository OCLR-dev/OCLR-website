import { beforeEach, expect, it, vi } from "vitest";
import { remoteMode } from "../../src/lib/data-source";
import { frontendPlayers } from "../../src/lib/frontend-data";
import { cachedDirectoryStatistics } from "../../src/lib/osu-profiles";
import { publishedTeamRosterProfiles } from "../../src/lib/team-roster-profiles";

vi.mock("../../src/lib/data-source", () => ({ remoteMode: vi.fn() }));
vi.mock("../../src/lib/frontend-data", () => ({ frontendPlayers: vi.fn() }));
vi.mock("../../src/lib/osu-profiles", () => ({
  cachedDirectoryStatistics: vi.fn(),
}));

const roster = [
  {
    id: "released",
    name: "Released roster",
    avatarKey: null,
    captainId: 101,
    captainName: "Captain one",
    finalized: true,
    members: [
      {
        osuId: 101,
        username: "Captain one",
        countryCode: "TW",
        countryName: null,
      },
      {
        osuId: 102,
        username: "Player two",
        countryCode: "JP",
        countryName: null,
      },
    ],
    coaches: [{ osuId: 103, username: "Coach" }],
  },
  {
    id: "unreleased",
    name: "Unreleased roster",
    avatarKey: null,
    captainId: 201,
    captainName: "Captain two",
    finalized: false,
    members: null,
    coaches: [{ osuId: 202, username: "Hidden coach" }],
  },
];

beforeEach(() => vi.resetAllMocks());

it("reads saved profiles in one batch after roster publication and preserves zero PP", async () => {
  vi.mocked(cachedDirectoryStatistics).mockResolvedValue({
    countries: new Map([
      [102, "JP"],
      [103, "TW"],
    ]),
    statistics: new Map([
      [
        102,
        {
          globalRank: 45238,
          pp: 7362.4,
          fetchedAt: "2026-12-01T00:00:00Z",
          stale: true,
        },
      ],
      [
        103,
        {
          globalRank: null,
          pp: 0,
          fetchedAt: "2026-12-01T00:00:00Z",
          stale: false,
        },
      ],
    ]),
    art: new Map(),
    refreshIds: [],
  });

  expect(await publishedTeamRosterProfiles("s11", roster)).toMatchObject({
    102: { countryCode: "JP", globalRank: 45238, pp: 7362.4 },
    103: { countryCode: "TW", globalRank: null, pp: 0 },
    201: { countryCode: null, globalRank: null, pp: null },
  });
  expect(cachedDirectoryStatistics).toHaveBeenCalledExactlyOnceWith([
    101, 102, 103, 201,
  ]);
  expect(frontendPlayers).not.toHaveBeenCalled();
});

it("uses saved remote directory figures only for released card identities", async () => {
  vi.mocked(remoteMode).mockReturnValue(true);
  vi.mocked(frontendPlayers).mockResolvedValue({
    rows: [102, 202].map((osuId) => ({
      source: {
        kind: "database",
        revision: null,
        updatedAt: null,
        capturedOn: null,
      },
      osuId,
      username: "Player",
      editionSlug: "s11",
      editionName: "Season 11",
      team: null,
      captain: false,
      role: "player",
      participation: "accepted",
      coachedTeams: [],
      tier: null,
      tierLabel: null,
      bio: null,
      statistics: {
        globalRank: 11235,
        pp: 9246.62,
        fetchedAt: null,
        state: "fresh",
      },
    })),
    refreshIds: [],
  });

  const result = await publishedTeamRosterProfiles("s11", roster);
  expect(result[102]).toEqual({
    countryCode: "JP",
    globalRank: 11235,
    pp: 9246.62,
  });
  expect(result[202]).toBeUndefined();
  expect(cachedDirectoryStatistics).not.toHaveBeenCalled();
  expect(frontendPlayers).toHaveBeenCalledExactlyOnceWith("s11");
});
