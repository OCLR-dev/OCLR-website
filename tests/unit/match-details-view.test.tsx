import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MatchPage from "../../src/app/tournaments/[edition]/matches/[fixtureId]/page";
import { MatchDetailsView } from "../../src/components/match-details";
import { PlayerRatings } from "../../src/components/player-ratings";
import { MatchRatings } from "../../src/components/match-ratings";
import { PlayerRatingsTable } from "../../src/components/player-ratings-table";
import { fixedDecimal } from "../../src/lib/decimal-format";
import { formatDate } from "../../src/lib/editions";
import { archiveMatchDetails } from "../../src/lib/match-details-model";
import { teamStandouts } from "../../src/lib/match-standouts-model";
import { publicMappoolPageReferences } from "../../src/lib/mappool-reads";
import { modCategoryFromLabel } from "../../src/lib/mod-category";
import { publicFixtureForPage } from "../../src/lib/public-competition";
import { publicMappoolReferences } from "../../src/lib/public-url-aliases";
import { ratingSnapshot } from "../../src/lib/rating-snapshot";
import {
  statisticsArchive,
  statisticsSource,
} from "../fixtures/archive-statistics";
import en from "../../messages/en";

vi.mock("@/data/beatmap-max-combos.json", () => ({
  default: { combos: { "10001": 1000 } },
}));

vi.mock("../../src/components/historical-archive", () => ({
  historicalPage: async () => null,
}));
vi.mock("../../src/components/match-ratings-section", async () => ({
  MatchRatingsSection: (await import("../../src/components/match-ratings"))
    .MatchRatings,
}));
vi.mock("../../src/i18n/server", async () => ({
  getAppTranslations: async () =>
    (await import("../../src/i18n/translate")).english,
}));
vi.mock("../../src/lib/mappool-reads", () => ({
  publicMappoolPageReferences: vi.fn(),
}));
vi.mock("../../src/lib/public-competition", () => ({
  publicFixtureForPage: vi.fn(),
}));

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
        beatmapId: data.games[0].beatmapId,
        scoringType: data.games[0].scoringType,
        scores: data.games[0].scores.map((s) => ({
          userId: s.osuId,
          teamId: s.teamId!,
          total: s.total!,
          accuracy: s.accuracy,
          combo: s.combo,
          mods: s.mods,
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

function match(data: ReturnType<typeof details> | null) {
  return render(
    <MatchDetailsView
      details={data}
      slug="s7"
      teams={statisticsArchive.teams}
      timeZone="UTC"
    />,
  );
}

describe("match-page presentation", () => {
  it("shows the approved referee score and saved MP record with a short pool link", async () => {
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
    const mpUrl = `https://osu.ppy.sh/community/matches/${game.mpId}`;
    const publishedAt = "2026-01-01T00:00:00Z";
    const [homeTeam, awayTeam] = statisticsArchive.teams;
    vi.mocked(publicFixtureForPage).mockResolvedValueOnce({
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
        mpId: game.mpId,
        mpUrl,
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
    vi.mocked(publicMappoolPageReferences).mockResolvedValueOnce(
      publicMappoolReferences([{ ...pool, stage: "group" }]),
    );

    const html = render(
      await MatchPage({
        params: Promise.resolve({ edition: "test", fixtureId: "A9" }),
      }),
    );
    expect(publicFixtureForPage).toHaveBeenCalledWith("test", "A9");
    expect(html).toContain(
      'href="/tournaments/test/mappools?pool=group-stage"',
    );
    expect(html).toMatch(
      /data-side="home">2<\/span><span[^>]*> : <\/span><span data-side="away">1<\/span>/,
    );
    expect(html).toContain(`href="${mpUrl}"`);
    expect(html).toContain("Saved MP Title");
    expect(html).toContain("Inferred");
    expect(html).toContain("Player scores (MP recorded)");
    expect(html).not.toContain("<caption>Inferred</caption>");
    expect(html).not.toContain("Referee-recorded map outcomes");
  });

  it("keeps scores and rating without generic policy or source metadata", () => {
    const data = details();
    const html = match(data);
    expect(html).toContain(`>Game #1 ${data.games[0].gameId}</span>`);
    expect(html).not.toContain("/tournaments/s7/mappools?pool=final#map-NM1");
    expect(html).toContain(">Score</th>");
    expect(html).toContain("Accuracy");
    expect(html).toMatch(/300<\/span>[\s\S]*?100<\/span>[\s\S]*?50<\/span>/);
    expect(html).toContain("MRA");
    expect(html).toContain(fixedDecimal(data.rating!.players[0].mra));
    expect(html).toContain("/players/");
    expect(html).not.toContain("/tournaments/s7/players/");
    for (const text of [
      "Failed-score policy",
      "MRA v4 combines",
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
    expect(html).not.toContain("<h2>");
    expect(html).not.toContain("scored games ·");
  });

  it("lists team bans beside the scoreboard heading in the timeline badge style", () => {
    const data = details();
    const html = render(
      <MatchDetailsView
        details={data}
        slug="s7"
        teams={statisticsArchive.teams}
        timeZone="UTC"
        bans={[
          {
            teamId: data.teamIds[0],
            beatmapId: 1,
            category: "NM",
            slot: "NM1",
          },
          { teamId: data.teamIds[0], beatmapId: 2, category: "HD" },
        ]}
      />,
    );
    expect(html.indexOf("Scoreboard")).toBeLessThan(html.indexOf("Red bans:"));
    expect(html.indexOf("Blue bans:")).toBeLessThan(
      html.indexOf("Played maps timeline"),
    );
    expect(html).toContain('data-mod="NM">NM1</span>');
    expect(html).toContain('data-mod="HD">HD</span>');
    expect(html).toMatch(/Blue bans:<\/span><span[^>]*>—<\/span>/);
    expect(match(data)).not.toContain("Red bans:");
  });

  it.each([
    ["2020-01-01T00:04:00Z", "4 minutes"],
    ["2020-01-01T00:00:30Z", "30 seconds"],
    ["2020-01-01T00:00:00Z", "0 seconds"],
    [null, "Not finished"],
    ["invalid", "Not finished"],
    ["2019-12-31T23:59:59Z", "Not finished"],
  ] as const)(
    "shows the start time and elapsed time before the result status (%s)",
    (endTime, expected) => {
      const data = details();
      data.games = [
        {
          ...data.games[0],
          included: true,
          startTime: "2020-01-01T00:00:00Z",
          endTime,
        },
      ];
      const html = match(data);
      const header = html.match(/<header\b[^>]*>([\s\S]*?)<\/header>/)![1];
      const start = formatDate(data.games[0].startTime, "UTC", "en");
      expect(header).toContain(`${start}</span>`);
      expect(header.indexOf(start)).toBeLessThan(
        header.indexOf("Game duration"),
      );
      expect(header).toContain(`${expected}</span>`);
      expect(header.indexOf(expected)).toBeLessThan(
        header.indexOf("Validated"),
      );
      expect(html).not.toContain("<dt>Time</dt>");
    },
  );

  it("splits ratings by reviewed teams in red/blue order while retaining match-wide ranks", () => {
    const data = details();
    const reviewedTeams = new Map(
      data.games[0].scores.map((score) => [score.osuId, score.teamId]),
    );
    for (const game of data.games)
      for (const score of game.scores)
        score.lobbyTeam = score.teamId === data.teamIds[0] ? "blue" : "red";
    for (const [index, teamId] of data.teamIds.entries()) {
      data
        .rating!.players.filter(
          (player) => reviewedTeams.get(player.userId) === teamId,
        )
        .forEach((player, playerIndex) => {
          player.mra = (index === 0 ? 0.8 : 0.6) / (playerIndex * 5 + 1);
        });
    }
    const playerCovers = Object.fromEntries(
      data.rating!.players.map((player) => [
        player.userId,
        `https://assets.ppy.sh/profile-covers/${player.userId}.jpg`,
      ]),
    );
    const html = render(
      <MatchRatings
        details={data}
        teams={statisticsArchive.teams}
        slug="s7"
        playerCovers={playerCovers}
      />,
    );
    const sections = [
      ...html.matchAll(
        /<section[^>]*data-side="(home|away)"[^>]*>([\s\S]*?)<\/section>/g,
      ),
    ];
    expect(sections.map((section) => section[1])).toEqual(["home", "away"]);
    for (const [index, section] of sections.entries()) {
      const expected = data.rating!.players.filter(
        (player) => reviewedTeams.get(player.userId) === data.teamIds[index],
      );
      const playerIds = [
        ...section[2].matchAll(/href="\/players\/(\d+)\?edition=s7"/g),
      ].map((link) => Number(link[1]));
      expect(playerIds).toEqual(expected.map((player) => player.userId));
      const maxMra = Math.max(...expected.map((player) => player.mra));
      expect(
        [...section[2].matchAll(/--mra-banner-width:(\d+)%/g)].map((match) =>
          Number(match[1]),
        ),
      ).toEqual(
        expected.map((player) => Math.round((player.mra / maxMra) * 100)),
      );
      for (const player of expected)
        expect(section[2]).toContain(playerCovers[player.userId]);
      const body = section[2].match(/<tbody>([\s\S]*?)<\/tbody>/)![1];
      for (const [, row] of body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)) {
        expect(row).toMatch(
          /^<th scope="row"><span[^>]*aria-hidden="true"><\/span>/,
        );
        expect([...row.matchAll(/<(?:td|th)\b/g)]).toHaveLength(6);
      }
      expect(section[2]).not.toMatch(
        /<strong[^>]*>[^<]*<\/strong><span[^>]*aria-hidden="true"/,
      );
      expect(section[2]).not.toContain("<header");
      expect(section[2]).not.toContain("<h3>");
      expect(section[2]).not.toContain(">ERA</th>");
      expect(section[2]).not.toContain(">DRA</th>");
      expect(section[2]).not.toContain(">Player evaluation</th>");
      expect(section[2]).not.toContain(">Appearances</th>");
      expect(section[2]).not.toContain('data-metric="rws"');
      expect(
        [...section[2].matchAll(/<th[^>]*data-metric="([^"]+)"/g)].map(
          (cell) => cell[1],
        ),
      ).toEqual(["attendance", "score", "accuracy", "combo"]);
      expect(section[2]).toContain(">MRA</th></tr></thead>");
      for (const player of expected) {
        expect(section[2]).toContain(`>${fixedDecimal(player.mra)}</strong>`);
        expect(section[2]).toContain(
          ` (${fixedDecimal(player.rws * 100)})</span>`,
        );
        expect(section[2]).toMatch(new RegExp(`>${player.rank}</span>`));
      }
    }
  });

  it("uses a safe MRA denominator and keeps missing banners optional", () => {
    const players = details().rating!.players.slice(0, 1);
    players[0].mra = 0.25;
    for (const maxMra of [0, Number.NaN, Number.POSITIVE_INFINITY]) {
      const html = render(
        <PlayerRatingsTable
          players={players}
          slug="s7"
          maxMra={maxMra}
          performances={new Map()}
          compact
        />,
      );
      expect(html).toContain("--mra-banner-width:25%");
      expect(html).not.toContain("--player-banner:");
      const playerCell = html.match(
        /<tbody><tr[^>]*><th scope="row">([\s\S]*?)<\/th>/,
      )![1];
      expect(playerCell).toMatch(/^<span[^>]*aria-hidden="true"><\/span>/);
      expect([...html.matchAll(/_matchBanner_/g)]).toHaveLength(1);
    }
    players[0].mra = 0;
    expect(
      render(
        <PlayerRatingsTable
          players={players}
          slug="s7"
          maxMra={0}
          performances={new Map()}
          compact
        />,
      ),
    ).toContain("--mra-banner-width:0%");
  });

  it("uses the standout metrics and formatting for each remaining player's reviewed games", () => {
    const data = details();
    const score = data.games[0].scores[0];
    const player = data.rating!.players.find(
      (player) => player.userId === score.osuId,
    )!;
    player.username = "A_very_long_player_name_that_needs_to_be_truncated";
    score.statisticsTotal = 765432;
    score.accuracy = 0.975;
    score.combo = 2345;
    data.games[0].effectiveTotals = [900000, 800000];
    // This map is outside the rating evidence and must not affect the averages.
    data.games[1].scores[0].statisticsTotal = 1;
    data.games[1].scores[0].accuracy = 0;
    data.games[1].scores[0].combo = 1;
    const excludedIds = data
      .rating!.players.filter((player) => player.userId !== score.osuId)
      .map((player) => player.userId);
    const html = render(
      <MatchRatings
        details={data}
        teams={statisticsArchive.teams}
        slug="s7"
        excludedPlayerIds={excludedIds}
      />,
    );
    const row = html.match(/<tbody><tr[^>]*>([\s\S]*?)<\/tr>/)![1];
    const playerCell = row.match(/<th scope="row">([\s\S]*?)<\/th>/)![1];
    const wins = score.teamId === data.teamIds[0] ? 1 : 0;
    expect(playerCell).toContain(`>${player.username}</a>`);
    expect(playerCell).toContain(`title="${player.username}"`);
    expect(playerCell).toMatch(/<\/a><div[^>]*><button\b/);
    expect(playerCell).toMatch(/popoverTarget="/);
    expect(playerCell).toContain('popover="auto"');
    expect(playerCell).toContain('role="note"');
    expect(playerCell).toContain(
      `data-player-record="true">${wins}W-${1 - wins}L (${fixedDecimal(player.rws * 100)})</span>`,
    );
    expect(playerCell.indexOf(`>${player.username}</a>`)).toBeLessThan(
      playerCell.indexOf("<button"),
    );
    expect(playerCell.indexOf("<button")).toBeLessThan(
      playerCell.indexOf('data-player-record="true"'),
    );
    const values = Object.fromEntries(
      [
        ...row.matchAll(/<td[^>]*data-metric="([^"]+)"[^>]*>([^<]*)<\/td>/g),
      ].map((cell) => [cell[1], cell[2]]),
    );
    expect(values).toEqual({
      attendance: "100%",
      score: "765K",
      accuracy: "97.5%",
      combo: "2,345",
    });
    score.accuracy = null;
    score.combo = null;
    player.rws = Number.NaN;
    const unknown = render(
      <MatchRatings
        details={data}
        teams={statisticsArchive.teams}
        slug="s7"
        excludedPlayerIds={excludedIds}
      />,
    );
    expect(unknown).toMatch(/data-metric="accuracy"[^>]*>—<\/td>/);
    expect(unknown).toMatch(/data-metric="combo"[^>]*>—<\/td>/);
    // Without accuracy and combo, a Score play no longer qualifies for v4.
    expect(unknown).toContain('data-player-record="true">— (—)</span>');
  });

  it("counts neither a win nor a loss for tied maps and leaves unknown results unavailable", () => {
    const data = details();
    data.games[0].effectiveTotals = [100, 100];
    const tied = render(
      <MatchRatings details={data} teams={statisticsArchive.teams} slug="s7" />,
    );
    expect(
      [...tied.matchAll(/data-player-record="true">([^<]*)<\/span>/g)].map(
        (record) => record[1].replace(/ \([^)]+\)$/, ""),
      ),
    ).toEqual(data.rating!.players.map(() => "0W-0L"));
    data.games[0].effectiveTotals = [null, 100];
    const unknown = render(
      <MatchRatings details={data} teams={statisticsArchive.teams} slug="s7" />,
    );
    expect(
      [...unknown.matchAll(/data-player-record="true">([^<]*)<\/span>/g)].map(
        (record) => record[1].replace(/ \([^)]+\)$/, ""),
      ),
    ).toEqual(data.rating!.players.map(() => "—"));
  });

  it("omits the players shown in standout cards from both rating tables", () => {
    const data = details();
    const standoutIds = teamStandouts(data).flatMap((player) =>
      player ? [player.userId] : [],
    );
    expect(standoutIds).toHaveLength(2);
    const html = render(
      <MatchDetailsView
        details={data}
        teams={statisticsArchive.teams}
        slug="s7"
        timeZone="UTC"
        excludedPlayerIds={standoutIds}
      />,
    );
    const tables = html.match(/<table\b[\s\S]*?<\/table>/g)!.slice(0, 2);
    expect(tables).toHaveLength(2);
    const ratings = tables.join("");
    const remaining = data.rating!.players.filter(
      (player) => !standoutIds.includes(player.userId),
    );
    expect(remaining.length).toBeGreaterThan(0);
    for (const userId of standoutIds)
      expect(ratings).not.toContain(`/players/${userId}?edition=s7`);
    for (const player of remaining) {
      expect(ratings).toContain(`/players/${player.userId}?edition=s7`);
      expect(ratings).toMatch(new RegExp(`>${player.rank}</span>`));
    }
  });

  it("shows the review notice when a rated player has no reviewed team", () => {
    const data = details();
    const userId = data.rating!.players[0].userId;
    for (const game of data.games)
      for (const score of game.scores)
        if (score.osuId === userId) score.teamId = null;
    const html = render(
      <MatchRatings details={data} teams={statisticsArchive.teams} slug="s7" />,
    );
    expect(html).toContain(
      "Rating unavailable; approved score data needs review.",
    );
    expect(html).not.toContain("<table");
  });

  it("shows only applicable exceptions and preserves actual/zero/missing/excluded values", () => {
    const data = details();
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
      "Team mapping adjusted",
      "Player data incomplete",
      "Failed scores counted as 0",
      "Invalidated",
      "Not applicable",
    ])
      expect(html).toContain(text);
    expect(html).toContain("Original score");
    expect(html).toContain("Reviewed score");
    expect(html).toContain("123");
    expect(html.match(/aria-label="Not recorded"/g)).toHaveLength(4);
    game.scores[0].included = false;
    expect(match(data)).not.toContain("Failed scores counted as 0");
  });

  it("shows inferred MP totals alongside a referee result without reviewed wins", () => {
    const data = details();
    const game = data.games[0];
    data.games = [game];
    game.included = false;
    game.rawTotals = [17_654, 8_765];
    game.effectiveTotals = [null, null];
    const renderRecord = () =>
      render(
        <MatchDetailsView
          details={data}
          slug="s7"
          teams={statisticsArchive.teams}
          timeZone="UTC"
          mpRecordOnly
        />,
      );
    const html = renderRecord();
    expect(html).toContain("Player scores (MP recorded)");
    expect(html).toContain(data.games[0].scores[0].username);
    expect(html).not.toContain("Reviewed played-map wins");
    expect(html).not.toContain("Invalidated");
    expect(html).toContain('data-recorded="true"');
    expect(html).not.toContain("Reviewed score");
    expect(html).toContain("Inferred");
    expect(html).toContain("<dd>17,654</dd>");
    expect(html).toContain("<dd>8,765</dd>");
    expect(html).not.toContain("A score restored after it was lost");

    game.scores[0].supplemented = true;
    const supplemented = renderRecord();
    expect(supplemented).toMatch(
      /<button type="button" popovertarget="[^"]+" class="[^"]*scoreSupplementBadge[^"]*" aria-label="Supplemented score"[^>]*><span>Supplemented<\/span>/i,
    );
    expect(supplemented).not.toContain(
      'title="A score restored after it was lost due to a disconnect or another reason."',
    );
    expect(supplemented).toContain("scoreSupplementPanel");
    expect(supplemented).toContain("Supplemented score");
    expect(supplemented).toContain(
      "A score restored after it was lost due to a disconnect or another reason.",
    );
    expect(supplemented).toContain("<dd>17,654</dd>");
    expect(supplemented).toContain("<dd>8,765</dd>");
    expect(supplemented).not.toContain(">Winner</span>");
    expect(supplemented).not.toContain('data-loser="true"');
  });

  it("marks the referee map winner while showing inferred MP totals", () => {
    const data = details();
    const game = data.games[0];
    data.games = [game];
    game.included = false;
    game.rawTotals = [17_654, 8_765];
    game.effectiveTotals = [null, null];

    const html = render(
      <MatchDetailsView
        details={data}
        slug="s7"
        teams={statisticsArchive.teams}
        timeZone="UTC"
        mpRecordOnly
        refereeGames={[
          {
            beatmapId: game.beatmapId!,
            category: "NM",
            winnerTeamId: data.teamIds[0],
          },
        ]}
      />,
    );

    expect(html).toContain("Inferred");
    expect(html).toContain("<dd>17,654</dd>");
    expect(html).toContain("<dd>8,765</dd>");
    expect(html).toContain(">Winner</span>");
    expect(html).toContain('data-loser="true"');
    expect(html).toContain("Margin");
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
    expect(full).toContain(">Player evaluation</th>");
    expect(full).toContain(">Appearances</th>");
    expect(full).toContain(">RWS</th>");
    expect(full).not.toContain('data-player-record="true"');
    for (const text of [
      "MRA v4 combines",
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
    const html = match(data);
    expect(html).toContain('aria-label="Played maps timeline"');
    expect(html).toContain('data-mod="NM"');
    expect(html).toContain('id="section-match-rating"');
    expect(html).toContain("Margin +");
  });
});
