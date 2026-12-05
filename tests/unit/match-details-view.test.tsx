import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MatchPage from "../../src/app/tournaments/[edition]/matches/[fixtureId]/page";
import { MatchDetailsView } from "../../src/components/match-details";
import { PlayerRatings } from "../../src/components/player-ratings";
import { archiveMatchDetails } from "../../src/lib/match-details-model";
import { publicMappools } from "../../src/lib/mappool-reads";
import { modCategoryFromLabel } from "../../src/lib/mod-category";
import { publicFixture } from "../../src/lib/public-competition";
import { ratingSnapshot } from "../../src/lib/rating-snapshot";
import {
  statisticsArchive,
  statisticsSource,
} from "../fixtures/archive-statistics";
import en from "../../messages/en";

vi.mock("../../src/components/historical-archive", () => ({
  historicalPage: async () => null,
}));
vi.mock("../../src/i18n/server", async () => ({
  getAppTranslations: async () =>
    (await import("../../src/i18n/translate")).english,
}));
vi.mock("../../src/lib/mappool-reads", () => ({ publicMappools: vi.fn() }));
vi.mock("../../src/lib/public-competition", () => ({ publicFixture: vi.fn() }));

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

function details() {
  const data = archiveMatchDetails(
    statisticsArchive,
    statisticsArchive.matches[0].id,
    [
      {
        revision: "public-source-fingerprint",
        snapshot: {
          archiveKey: "synthetic",
          source: statisticsSource(),
          poolId: "final",
          included: [1, 2],
        },
      },
    ],
  );
  data.rating = ratingSnapshot(
    [
      {
        gameId: 1,
        fixtureId: "synthetic",
        at: "2020-01-01T00:01:00Z",
        revision: 7,
        fingerprint: "public-source-fingerprint",
        teamIds: data.teamIds,
        winnerTeamId: data.teamIds[0],
        scores: data.games[0].scores.map((s) => ({
          userId: s.osuId,
          teamId: s.teamId!,
          total: s.total!,
        })),
      },
    ],
    new Map(data.games[0].scores.map((s) => [s.osuId, s.username])),
  );
  return data;
}
function render(children: React.ReactNode) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {children}
    </NextIntlClientProvider>,
  );
}
function match(data: ReturnType<typeof details> | null, historical = false) {
  return render(
    <MatchDetailsView
      details={data}
      slug="s7"
      teams={statisticsArchive.teams}
      timeZone="UTC"
      historical={historical}
    />,
  );
}

describe("match-page presentation", () => {
  it("shows referee outcome slots and titles from released map data", async () => {
    const data = details();
    const game = data.games[0];
    game.beatmapId = 30002;
    game.beatmap = {
      setId: null,
      title: "Saved MP Title",
      artist: null,
      difficulty: null,
    };
    const pool = { id: "released", name: "Group Pool" };
    const publishedAt = "2026-01-01T00:00:00Z";
    const [homeTeam, awayTeam] = statisticsArchive.teams;
    vi.mocked(publicFixture).mockResolvedValue({
      id: "fixture",
      label: "Test match",
      status: "ended",
      stage: "group",
      roundName: "Group Stage",
      roundId: "round",
      roundPosition: 1,
      stageId: "group",
      position: 1,
      confirmed: true,
      scheduledAt: null,
      timeZone: "UTC",
      publishedAt,
      updatedAt: publishedAt,
      home: {
        team: homeTeam,
        label: homeTeam.name,
        sourceId: null,
        outcome: null,
      },
      away: {
        team: awayTeam,
        label: awayTeam.name,
        sourceId: null,
        outcome: null,
      },
      pool,
      details: data,
      result: {
        revision: 1,
        homeWins: 2,
        awayWins: 1,
        tiedMaps: 0,
        draw: false,
        winnerTeamId: homeTeam.id,
        mpId: null,
        mpUrl: null,
        publicNote: "",
        updatedAt: publishedAt,
        games: [],
        refereeGames: [
          { beatmapId: 30001, category: "NM", winnerTeamId: homeTeam.id },
          { beatmapId: 30002, category: "FM", winnerTeamId: awayTeam.id },
          { beatmapId: 30003, category: "HR", winnerTeamId: homeTeam.id },
        ],
      },
    });
    vi.mocked(publicMappools).mockResolvedValue([
      {
        ...pool,
        entries: [
          {
            id: "entry",
            poolId: pool.id,
            category: "NM",
            position: 6,
            beatmapId: 30001,
            metadata: {
              title: "Released Song Title",
              setId: 1,
              artist: "Artist",
              difficulty: "Extra",
              mapper: "Mapper",
              stars: 6,
              bpm: 180,
              duration: 120,
            },
          },
        ],
        fmMode: null,
        fmRestrictions: "",
        publishedAt: new Date(publishedAt),
        updatedAt: new Date(publishedAt),
        roundId: "round",
        roundName: "Group Stage",
        roundPosition: 1,
        stage: "group",
      },
    ]);

    const html = render(
      await MatchPage({
        params: Promise.resolve({ edition: "test", fixtureId: "fixture" }),
      }),
    );
    expect(publicMappools).toHaveBeenCalledWith("test", pool.id);
    expect(html).toMatch(
      /beatmaps\/30001[^>]*><span[^>]*>NM6<\/span><span>Released Song Title<\/span>/,
    );
    expect(html).toMatch(
      /beatmaps\/30002[^>]*><span[^>]*>FM<\/span><span>Saved MP Title<\/span>/,
    );
    expect(html).toMatch(
      /beatmaps\/30003[^>]*><span[^>]*>HR<\/span><span>Beatmap 30003<\/span>/,
    );
  });

  for (const historical of [false, true])
    it(`keeps scores and rating without generic policy or source metadata (${historical ? "historical" : "ordinary"})`, () => {
      const data = details();
      const html = match(data, historical);
      expect(html).toContain("Actual MP totals");
      expect(html).toContain("Original MP and game details");
      expect(html).toContain("/tournaments/s7/mappools?pool=final#map-NM1");
      expect(html).toContain("Reviewed score");
      expect(html).toContain("Accuracy");
      expect(html).toContain("300 / 100 / 50");
      expect(html).toContain("MRA");
      expect(html).toContain(data.rating!.players[0].mra.toFixed(4));
      expect(html).toContain("/players/");
      expect(html).not.toContain("/tournaments/s7/players/");
      for (const text of [
        "Failed-score policy",
        "MRA combines",
        "Calculation sources",
        "public-source-fingerprint",
        data.rating!.policy,
        "Published source version",
        "Scope: this fixture only",
        "Technical adjudication; recorded series score",
        "Team mapping adjusted",
        "Player data incomplete",
        "Failed scores counted as 0",
      ])
        expect(html).not.toContain(text);
      expect(html.match(/<h2>/g)).toHaveLength(2);
    });

  it("shows only applicable exceptions and preserves actual/zero/missing/excluded values", () => {
    const data = details();
    data.technicalAdjudication = true;
    data.sources[0].complete = false;
    data.failedScorePolicy = "zero";
    const game = data.games[0];
    game.rosterMapping = true;
    game.withheldScores = 1;
    game.scores[0] = {
      ...game.scores[0],
      total: 123,
      effectiveTotal: 0,
      passed: false,
      combo: null,
      hits: null,
    };
    game.scores[1] = { ...game.scores[1], total: 0, effectiveTotal: 0 };
    const html = match(data);
    for (const text of [
      "Technical adjudication; recorded series score",
      "Partial source",
      "Team mapping adjusted",
      "Player data incomplete",
      "Failed scores counted as 0",
      "Excluded from official result",
      "Not applicable",
    ])
      expect(html).toContain(text);
    expect(html).toContain("<td>123</td><td>0</td>");
    expect(html).toContain("<td>0</td><td>0</td>");
    expect(html).toContain(
      "<td>Not recorded</td><td>Not recorded / Not recorded / Not recorded / Not recorded</td>",
    );
    game.scores[0].included = false;
    expect(match(data)).not.toContain("Failed scores counted as 0");
  });

  it("shows recorded MP scores alongside a referee result without assigning reviewed wins", () => {
    const data = details();
    const html = render(
      <MatchDetailsView
        details={data}
        slug="s7"
        teams={statisticsArchive.teams}
        timeZone="UTC"
        mpRecordOnly
      />,
    );
    expect(html).toContain(`/community/matches/${data.sources[0].mpId}`);
    expect(html).toContain("Actual MP totals");
    expect(html).toContain("Recorded MP scores");
    expect(html).toContain(data.games[0].scores[0].username);
    expect(html).not.toContain("Reviewed played-map wins");
    expect(html).not.toContain("Excluded from official result");
    expect(html).not.toContain("Reviewed score");
  });

  it("marks the recorded lobby side regardless of reviewed team mapping", () => {
    const data = details();
    data.rating = null;
    const game = data.games[0];
    game.rosterMapping = true;
    const scores = game.scores.slice(0, 4).map((score, index) => ({
      ...score,
      teamId: data.teamIds[0],
      lobbyTeam: (["red", "blue", "none", null] as const)[index],
    }));
    game.scores = scores;
    data.games = [game];

    const html = match(data);
    expect(html.match(/<tr(?: data-lobby-team="[^"]+")?>/g)).toEqual([
      "<tr>",
      '<tr data-lobby-team="red">',
      '<tr data-lobby-team="blue">',
      "<tr>",
      "<tr>",
    ]);
  });

  it("keeps unavailable states and the full rating view used by other pages", () => {
    expect(match(null)).toContain("Match details unavailable.");
    const data = details();
    const full = render(<PlayerRatings report={data.rating!} slug="s7" />);
    for (const text of [
      "MRA combines",
      "Calculation sources",
      "Revision 7",
      data.rating!.policy,
      "YumuRating",
    ])
      expect(full).toContain(text);
    data.rating = null;
    expect(match(data)).toContain(
      "Rating unavailable; approved score data needs review.",
    );
  });

  it("shows cumulative reviewed wins and each map's margin without counting excluded, missing or tied scores", () => {
    const data = details();
    const game = data.games[0];
    const totals: [number | null, number | null][] = [
      [2_123_456, 1_000_000],
      [1, 234_568],
      [200, 100],
      [null, 100],
      [100, 100],
      [100, 0],
    ];
    data.games = totals.map((effectiveTotals, index) => ({
      ...game,
      gameId: index + 1,
      included: index !== 2,
      effectiveTotals,
    }));
    const html = match(data).replaceAll("&#x27;", "'");
    const timeline = html.match(
      /<nav[^>]*aria-label="Played maps timeline"[^>]*>([\s\S]*?)<\/nav>/,
    )![1];
    const cards = Array.from(
      timeline.matchAll(/<a\b[^>]*>[\s\S]*?<\/a>/g),
      (match) => match[0],
    );
    const scores = cards.map((card) =>
      Array.from(
        card.matchAll(/data-side="(?:home|away)">(\d+)<\/span>/g),
        (match) => match[1],
      ).join("-"),
    );
    expect(scores).toEqual(["1-0", "1-1", "", "", "1-1", "2-1"]);
    expect(cards[0]).toContain('data-winner="home"');
    expect(cards[0]).toContain("◀");
    expect(cards[0]).toContain("1'123'456");
    expect(cards[0]).toContain(">#1</span>");
    expect(cards[0]).toContain(game.poolSlot!.slot);
    expect(cards[1]).toContain('data-winner="away"');
    expect(cards[1]).toContain("▶");
    expect(cards[1]).toContain("234'567");
    expect(cards[2]).toContain("Excluded");
    expect(cards[3]).toContain("Not recorded");
    expect(cards[4]).toContain("Tied");
    expect(cards[4]).toContain('data-tied="true"');
    for (const index of [0, 1, 2, 3, 5]) {
      expect(cards[index]).not.toContain("data-tied");
    }
    for (const index of [2, 3, 4]) {
      expect(cards[index]).not.toContain("data-winner");
      expect(cards[index]).not.toMatch(/[◀▶]/);
    }
  });

  it("applies global mod categories across timeline, slot badges, and score mods", () => {
    expect(modCategoryFromLabel("NM1")).toBe("NM");
    expect(modCategoryFromLabel("HD2")).toBe("HD");
    expect(modCategoryFromLabel("HR1")).toBe("HR");
    expect(modCategoryFromLabel("DT3")).toBe("DT");
    expect(modCategoryFromLabel("NC")).toBe("DT");
    expect(modCategoryFromLabel("FM1")).toBe("FM");
    expect(modCategoryFromLabel("TB")).toBe("TB");
    expect(modCategoryFromLabel("NF")).toBeUndefined();

    const data = details();
    const html = match(data, true);
    expect(html).toContain('aria-label="Played maps timeline"');
    expect(html).toContain('data-mod="NM"');
    expect(html).toContain('href="#section-match-rating"');
    expect(html).toContain("Margin +");
  });
});
