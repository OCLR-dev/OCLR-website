import { describe, expect, it } from "vitest";
import { teamRawRatings } from "../../src/lib/mra-v4";
import {
  seriesRatingGame,
  type SeriesGame,
} from "../../src/lib/season-series-model";
import { rankTeams } from "../../src/lib/team-leaderboard";

const teams = ["alpha", "beta"].map((id, index) => ({
  id,
  name: id,
  avatarKey: null,
  captainId: index + 1,
  members: [
    { osuId: 11 + index, username: "First pick", tier: 1 },
    { osuId: 21 + index, username: "Last pick", tier: 6 },
    { osuId: index + 1, username: "Captain", tier: 0 },
  ],
}));
const match = { id: "final", sides: ["alpha", "beta"], winner: "alpha" };
const game: SeriesGame = {
  gameId: 1,
  fixtureId: match.id,
  teamIds: match.sides,
  winnerTeamId: "alpha",
  beatmapId: null,
  slot: null,
  scoringType: "ScoreV2",
  scores: [
    { userId: 1, teamId: "alpha", total: 900000, accuracy: 0.9, combo: 500 },
    { userId: 11, teamId: "alpha", total: 600000, accuracy: 70, combo: 300 },
    { userId: 2, teamId: "beta", total: 300000, accuracy: null, combo: 200 },
  ],
};
const season = {
  slug: "s1",
  season: "S1",
  teams,
  matches: [match],
  games: [game],
  placements: new Map(),
};

describe("team leaderboard", () => {
  it("rates a single mean score per side against the full map guidance", () => {
    const input = seriesRatingGame(game);
    const raw = teamRawRatings(input);
    expect(raw.get("alpha")).toBeCloseTo(750000 / 600000);
    expect(raw.get("beta")).toBeCloseTo(300000 / 600000);
    const classic = { ...input, scoringType: "Score", maxCombo: 1000 };
    // ScoreV1 cannot compare stored totals against the projection guidance;
    // both sides use their counted scores' combo/accuracy projections.
    expect(teamRawRatings(classic).get("alpha")).toBeCloseTo(1);
    expect(teamRawRatings(classic).has("beta")).toBe(false);
    expect(teamRawRatings({ ...classic, maxCombo: 0 }).size).toBe(0);
    const [alpha, beta] = rankTeams([season]);
    expect(alpha.classCategory).toBe("BC");
    expect(beta.classCategory).toBe("EB");
    const era = (1.25 * 2) / 1.75;
    const dra = (2 * Math.sqrt(1.25)) / (Math.sqrt(1.25) + Math.sqrt(0.5));
    expect(alpha.mra).toBeCloseTo(0.61803398875 * era + 0.38196601125 * dra);
  });

  it("orders the marked vice captain before T1 and unmarked untiered members", () => {
    const withVice = [
      {
        ...teams[0],
        members: [
          { osuId: 1, username: "Captain", tier: 0 },
          { osuId: 21, username: "Last pick", tier: 6 },
          { osuId: 11, username: "First pick", tier: 1 },
          { osuId: 31, username: "Vice", tier: null, vice: true },
          { osuId: 41, username: "Unknown", tier: null },
        ],
      },
      teams[1],
    ];
    const [alpha] = rankTeams([{ ...season, teams: withVice }]);
    expect(alpha.members.map((member) => member.username)).toEqual([
      "Captain",
      "Vice",
      "First pick",
      "Last pick",
      "Unknown",
    ]);
  });

  it("counts fixture and map winners separately and weights each fixture equally", () => {
    const second = { ...match, id: "group", winner: "beta" };
    const [alpha, beta] = rankTeams([
      {
        ...season,
        matches: [match, second, { ...match, id: "draw", winner: null }],
        games: [
          game,
          { ...game, gameId: 2 },
          {
            ...game,
            gameId: 3,
            fixtureId: second.id,
            winnerTeamId: "beta",
            scores: [
              { ...game.scores[0], accuracy: 1, combo: 1000 },
              game.scores[2],
            ],
          },
        ],
      },
    ]);
    expect(alpha).toMatchObject({
      wins: 1,
      losses: 1,
      appearances: 3,
      winRate: 0.5,
      mapsWon: 2,
      mapsLost: 1,
      mapWinRate: 2 / 3,
      averageCombo: 700,
    });
    expect(alpha.averageAccuracy).toBeCloseTo(0.9);
    expect(beta.averageAccuracy).toBeNull();
    expect(alpha.members.map((p) => p.tier)).toEqual([0, 1, 6]);
  });

  it("separates repeated team IDs by edition and keeps missing guidance out of MRA", () => {
    const rows = rankTeams([
      season,
      {
        ...season,
        slug: "s2",
        season: "S2",
        games: [{ ...game, scoringType: "Score" }],
      },
    ]);
    expect(rows).toHaveLength(4);
    expect(rows[2]).toMatchObject({
      slug: "s2",
      id: "alpha",
      mapsWon: 1,
      mra: null,
    });
    expect(rankTeams([{ ...season, teams: [teams[0]] }])).toEqual([]);
  });
});
