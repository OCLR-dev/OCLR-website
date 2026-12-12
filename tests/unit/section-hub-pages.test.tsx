import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";

const mockAnnouncements = [
  {
    slug: "s11-group-stage-mappool",
    title: "S11 Group Stage Mappool Released",
    summary: "Group Stage mappool is now open for practice.",
    date: "2026-12-06",
    at: "2026-12-06T12:00:00.000Z",
    kind: "mappool" as const,
    future: false,
    editionSlug: "s11",
    url: "/tournaments/s11/mappools",
  },
];

const mockPlayerLeaderboard = vi.fn();
const mockTeamLeaderboard = vi.fn();
const mockCareerLeaderboard = vi.fn();
const mockBeatmapLeaderboard = vi.fn();

vi.mock("../../src/i18n/server", () => ({
  getAppTranslations: vi.fn(async () => english),
}));

vi.mock("../../src/lib/public-news", () => ({
  publicNews: vi.fn(async () => mockAnnouncements),
}));

vi.mock("../../src/lib/player-leaderboard", () => ({
  playerLeaderboard: () => mockPlayerLeaderboard(),
}));

vi.mock("../../src/lib/saved-rankings", () => ({
  teamLeaderboard: () => mockTeamLeaderboard(),
  careerLeaderboard: () => mockCareerLeaderboard(),
  beatmapLeaderboard: () => mockBeatmapLeaderboard(),
}));

vi.mock("../../src/lib/remote-page", () => ({
  remotePage: async <T,>(render: () => Promise<T>) => render(),
}));

import ResourcesPage from "../../src/app/docs/page";
import EntertainmentPage from "../../src/app/amusement/page";
import RankingPage from "../../src/app/ranking/page";

describe("section hub pages (/docs and /amusement)", () => {
  it("links each announcement and article separately from the section links", async () => {
    const html = renderToStaticMarkup(await ResourcesPage());
    expect(html).toContain("Resources");
    expect(html).toContain('href="/docs/news"');
    expect(html).toContain('href="/docs/news/s11-group-stage-mappool"');
    expect(html).toContain("S11 Group Stage Mappool Released");
    expect(html).toContain('href="/docs/article"');
    expect(html).toContain('href="/docs/article/ex"');
    expect(html).toContain('href="/docs/article/latency"');
    expect(html).toContain("EX mode and back-row players");
    expect(html).toContain('href="/docs/about"');
    expect(html.match(/<a /g)).toHaveLength(7);
  });

  it("renders /amusement Bento hub with three whole-card links, Liru artwork, and pixel grid", async () => {
    const html = renderToStaticMarkup(await EntertainmentPage());
    expect(html).toContain("Entertainment");
    expect(html).toContain('href="/amusement/gallery"');
    expect(html).toContain("Liru Gallery");
    expect(html).toContain('data-rarity="UR"');
    expect(html).toContain('data-rarity="SSR"');
    expect(html).toContain('href="/amusement/liru"');
    expect(html).toContain('href="/amusement/chess"');
    expect(html.indexOf('href="/amusement/gallery"')).toBeLessThan(
      html.indexOf('href="/amusement/chess"'),
    );
    expect(html.indexOf('href="/amusement/chess"')).toBeLessThan(
      html.indexOf('href="/amusement/liru"'),
    );
    expect(html.match(/128 × 128/g)).toHaveLength(1);
    expect(html).not.toMatch(/\b\d+ cards\b/);
    expect(html).not.toContain("paletteStrip");
    expect(html.match(/<a /g)).toHaveLength(3);
  });

  it("renders /ranking hub with Top 3 previews and dominance card", async () => {
    mockPlayerLeaderboard.mockResolvedValueOnce({
      state: "ready",
      calculatedAt: "2026-12-09T00:00:00.000Z",
      editions: 10,
      unavailableEditions: 0,
      maps: 420,
      skippedMaps: 0,
      art: new Map([[101, { avatarUrl: "https://a.ppy.sh/101", coverUrl: null }]]),
      players: [
        { osuId: 101, username: "Alpha", mra: 1.425, winRate: 0.78, appearances: 20 },
        { osuId: 102, username: "Beta", mra: 1.36, winRate: 0.71, appearances: 18 },
        { osuId: 103, username: "Gamma", mra: 1.29, winRate: 0.65, appearances: 15 },
        { osuId: 104, username: "Delta", mra: 1.21, winRate: 0.6, appearances: 12 },
      ],
    });
    mockTeamLeaderboard.mockResolvedValueOnce({
      state: "ready",
      editions: 1,
      teams: [{ slug: "s9", season: "S9", id: "one", name: "Team One", mra: 1.08, winRate: 0.67, captainId: 101 }],
    });
    mockCareerLeaderboard.mockResolvedValueOnce({
      state: "ready",
      calculatedAt: "2026-12-09T00:00:00.000Z",
      editions: 10,
      unavailableEditions: [],
      players: [
        {
          osuId: 202,
          username: "RunnerStar",
          avatarUrl: null,
          career: {
            championships: 1,
            runnerUps: 2,
            thirdPlaces: 0,
            seasons: 5,
            firstPlaces: 10,
            secondPlaces: 8,
            thirdPlaceMaps: 5,
            mapsWon: 40,
            mapsLost: 20,
          },
        },
        {
          osuId: 201,
          username: "LegendOne",
          avatarUrl: null,
          career: {
            championships: 3,
            runnerUps: 1,
            thirdPlaces: 0,
            seasons: 6,
            firstPlaces: 20,
            secondPlaces: 12,
            thirdPlaceMaps: 8,
            mapsWon: 60,
            mapsLost: 15,
          },
        },
        {
          osuId: 203,
          username: "BronzeAce",
          avatarUrl: null,
          career: {
            championships: 1,
            runnerUps: 0,
            thirdPlaces: 2,
            seasons: 4,
            firstPlaces: 8,
            secondPlaces: 6,
            thirdPlaceMaps: 4,
            mapsWon: 30,
            mapsLost: 18,
          },
        },
        {
          osuId: 204,
          username: "FourthPlace",
          avatarUrl: null,
          career: {
            championships: 0,
            runnerUps: 1,
            thirdPlaces: 1,
            seasons: 3,
            firstPlaces: 5,
            secondPlaces: 4,
            thirdPlaceMaps: 3,
            mapsWon: 20,
            mapsLost: 20,
          },
        },
      ],
    });
    mockBeatmapLeaderboard.mockResolvedValueOnce({
      state: "ready",
      calculatedAt: "2026-12-09T00:00:00.000Z",
      editions: 10,
      unavailableEditions: [],
      maps: [
        {
          beatmapId: 3002,
          beatmapSetId: 9002,
          title: "Unpicked Map",
          difficulty: "Insane",
          picks: null,
          plays: 12,
          averageAccuracy: 0.962,
        },
        {
          beatmapId: 3001,
          beatmapSetId: 9001,
          title: "VIBRA",
          difficulty: "Fluctuation",
          picks: 18,
          plays: 90,
          averageAccuracy: 0.974,
        },
        {
          beatmapId: 3003,
          beatmapSetId: 9003,
          title: "BAKENOHANA",
          difficulty: "Extra",
          picks: 14,
          plays: 70,
          averageAccuracy: 0.968,
        },
        {
          beatmapId: 3004,
          beatmapSetId: 9004,
          title: "Kinetic Club",
          difficulty: "Expert",
          picks: 15,
          plays: 75,
          averageAccuracy: 0.981,
        },
      ],
    });

    const html = renderToStaticMarkup(await RankingPage());
    expect(html).toContain("Ranking");
    expect(html).toContain("10 editions");
    expect(html).toContain("4 players");
    expect(html).toContain("4 maps");
    expect(html).toContain('href="/ranking/performance"');
    expect(html).toContain('href="/ranking/team"');
    expect(html).toContain('href="/ranking/career"');
    expect(html).toContain('href="/ranking/beatmap"');
    expect(html).toContain('href="/ranking/dominance"');
    expect(html).toContain('href="/players/101"');
    expect(html).toContain("Alpha");
    expect(html).toContain("1.43");
    expect(html).toContain("78%");
    expect(html).not.toContain("Delta");
    expect(html.indexOf("LegendOne")).toBeLessThan(html.indexOf("RunnerStar"));
    expect(html.indexOf("RunnerStar")).toBeLessThan(html.indexOf("BronzeAce"));
    expect(html).not.toContain("FourthPlace");
    expect(html).toContain('href="https://osu.ppy.sh/beatmaps/3001"');
    expect(html.indexOf("VIBRA")).toBeLessThan(html.indexOf("Kinetic Club"));
    expect(html.indexOf("Kinetic Club")).toBeLessThan(html.indexOf("BAKENOHANA"));
    expect(html).not.toContain("Unpicked Map");
    expect(html).toContain('href="/tournaments/s9/teams/one"');
    expect(html.match(/<a /g)).toHaveLength(15);
  });

  it("renders /ranking cleanly while leaderboard snapshots are pending", async () => {
    mockPlayerLeaderboard.mockResolvedValueOnce({
      state: "pending",
      calculatedAt: null,
      editions: 0,
      unavailableEditions: 0,
      maps: 0,
      skippedMaps: 0,
      art: new Map(),
      players: [],
    });
    mockTeamLeaderboard.mockResolvedValueOnce({ state: "pending", editions: 0, teams: [] });
    mockCareerLeaderboard.mockResolvedValueOnce({
      state: "pending",
      calculatedAt: null,
      editions: 0,
      unavailableEditions: [],
      players: [],
    });
    mockBeatmapLeaderboard.mockResolvedValueOnce({
      state: "pending",
      calculatedAt: null,
      editions: 0,
      unavailableEditions: [],
      maps: [],
    });

    const html = renderToStaticMarkup(await RankingPage());
    expect(html).toContain('href="/ranking/performance"');
    expect(html).toContain('href="/ranking/team"');
    expect(html).toContain('href="/ranking/career"');
    expect(html).toContain('href="/ranking/beatmap"');
    expect(html).toContain('href="/ranking/dominance"');
    expect(html.match(/Leaderboard calculation pending/g)).toHaveLength(4);
    expect(html.match(/<a /g)).toHaveLength(5);
  });
});
