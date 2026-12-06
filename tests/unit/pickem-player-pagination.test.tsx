import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PickemPlayerPage } from "../../src/components/pickem-player-page";
import { publicMatchReferences } from "../../src/lib/public-url-aliases";

vi.mock("@/lib/auth/user", () => ({
  localBrowserUser: async () => ({ osuId: 1 }),
}));
vi.mock("@/lib/data-source", () => ({ remoteMode: () => false }));
vi.mock("@/i18n/server", () => ({
  getAppTranslations: async () =>
    Object.assign((message: string) => message, { locale: "en" }),
}));
vi.mock("../../src/components/pickem-match-card", () => ({
  PickemMatchCard: ({
    card,
  }: {
    card: { label: string; group?: { tone: number; name: string } | null };
  }) => <p data-group-tone={card.group?.tone}>{card.label}</p>,
}));
const pickemReadMock = vi.fn();
vi.mock("@/lib/pickem", () => ({
  pickemRead: async (...args: unknown[]) => ({
    matchReferences: publicMatchReferences([]),
    ...(await pickemReadMock(...args)),
  }),
}));

function defaultFixtureData() {
  const round = { id: "round", name: "Round A" };
  return {
    rounds: [round],
    selectedRound: round,
    groups: [],
    cards: Array.from({ length: 26 }, (_, i) => ({
      windowId: String(i),
      fixtureId: String(i),
      roundId: round.id,
      label: `Match ${i + 1}`,
      status: i === 25 ? "closed" : "open",
      closesAt: "2026-12-01T00:00:00Z",
      timeZone: "UTC",
      home: { name: "Home" },
      mine: i === 0 ? { outcomeKey: "home", score: null } : null,
    })),
    myScore: { points: 0 },
    seasonScore: { points: 0 },
    leaderboard: [],
    seasonLeaderboard: Array.from({ length: 51 }, (_, i) => ({
      username: `Player ${i + 1}`,
      position: i + 1,
      points: 0,
      exact: 0,
      settled: 1,
      correct: 0,
    })),
  };
}

beforeEach(() => {
  vi.stubEnv("DATABASE_URL", "unused-in-page-test");
  pickemReadMock.mockReset();
  pickemReadMock.mockImplementation(async () => defaultFixtureData());
});
afterEach(() => {
  vi.unstubAllEnvs();
});

async function render(
  view: "mine" | "matches" | "leaderboard",
  query: Record<string, string>,
) {
  return renderToStaticMarkup(
    await PickemPlayerPage({ slug: "cup", view, query }),
  );
}

it("shows the remaining open matches when the last match on page two closes", async () => {
  const html = await render("matches", { status: "open", cursor: "25" });
  expect(html).toContain(">Match 1<");
  expect(html).toContain(">Match 25<");
  expect(html).not.toContain(">Match 26<");
  expect(html).not.toContain('aria-label="Pagination"');
});

it("shows the player's saved prediction for an expired history offset", async () => {
  const html = await render("mine", { cursor: "25" });
  expect(html).toContain(">Match 1<");
  expect(html).not.toContain("You have not made a prediction yet.");
  expect(html).not.toContain('aria-label="Pagination"');
});

it("renders both teams with their own official score in prediction history", async () => {
  const data = defaultFixtureData();
  pickemReadMock.mockResolvedValue({
    ...data,
    cards: [
      {
        ...data.cards[0],
        status: "settled",
        away: { name: "Away club" },
        result: {
          outcomeKey: "away",
          score: null,
          officialScore: { homeWins: 2, awayWins: 5 },
          revision: 1,
        },
      },
    ],
  });
  const html = await render("mine", {});
  expect(html).toMatch(/data-side="home"><dt>Home<\/dt><dd>2<\/dd>/);
  expect(html).toMatch(
    /data-side="away" data-winner="true"><dt>Away club.*?<\/dt><dd>5<\/dd>/,
  );
});

it("names the leaderboard scope and the selected round", async () => {
  expect(await render("leaderboard", {})).toContain(">Season leaderboard<");
  const round = await render("leaderboard", { scope: "round" });
  expect(round).toContain(">Round leaderboard<");
  expect(round).toMatch(/>Round leaderboard<\/h2><span[^>]*>Round A</);
});

it("uses the actual last leaderboard page to build the previous link", async () => {
  const html = await render("leaderboard", { cursor: "100000" });
  expect(html).toContain(">Player 51<");
  expect(html).not.toContain(">Player 50<");
  expect(html).toContain('scope=season&amp;cursor=25">Previous</a>');
  expect(html).not.toContain(">Next</a>");
});

it("keeps both adjacent links for a valid middle page", async () => {
  const html = await render("leaderboard", { cursor: "25" });
  expect(html).toContain(">Player 26<");
  expect(html).toContain(">Player 50<");
  expect(html).toContain('cursor=0">Previous</a>');
  expect(html).toContain('cursor=50">Next</a>');
});

it("keeps the empty state without pagination when no matches qualify", async () => {
  const html = await render("matches", { status: "settled", cursor: "25" });
  expect(html).toContain("No matches match these filters.");
  expect(html).not.toContain('aria-label="Pagination"');
});

it("preserves an in-range offset between page boundaries", async () => {
  const html = await render("leaderboard", { cursor: "49" });
  expect(html).toContain(">Player 50<");
  expect(html).toContain(">Player 51<");
  expect(html).not.toContain(">Player 49<");
  expect(html).toContain('cursor=24">Previous</a>');
});

it("filters cards by group and counts the available statuses within that group", async () => {
  const round = { id: "gs", name: "Group Stage" };
  const groups = [
    { key: "group-a", name: "A", tone: 0 },
    { key: "group-b", name: "B", tone: 1 },
  ];
  pickemReadMock.mockResolvedValue({
    rounds: [round],
    selectedRound: round,
    groups,
    cards: [
      {
        windowId: "w1",
        fixtureId: "f1",
        roundId: round.id,
        label: "A · 1",
        group: groups[0],
        status: "open",
        closesAt: "2026-12-01T00:00:00Z",
        timeZone: "UTC",
        home: { name: "Alpha" },
        mine: null,
      },
      {
        windowId: "w2",
        fixtureId: "f2",
        roundId: round.id,
        label: "B · 2",
        group: groups[1],
        status: "pending",
        closesAt: "2026-12-01T00:00:00Z",
        timeZone: "UTC",
        home: { name: "Beta" },
        mine: { outcomeKey: "home", score: null },
      },
    ],
    myScore: { points: 0 },
    seasonScore: { points: 0 },
    leaderboard: [],
    seasonLeaderboard: [],
  });

  const allHtml = await render("matches", {});
  expect(allHtml).not.toContain('aria-label="Rounds"');
  expect(allHtml).toContain(">Group Stage<");
  expect(allHtml).toContain('aria-label="Groups"');
  expect(allHtml).toContain('data-group-tone="0"');
  expect(allHtml).toContain('data-group-tone="1"');
  expect(allHtml).toContain(">A · 1<");
  expect(allHtml).toContain(">B · 2<");
  expect(allHtml).toMatch(/<span>Open for picks<\/span><span[^>]*>1<\/span>/);

  const groupBHtml = await render("matches", { group: "group-b" });
  expect(groupBHtml).not.toContain(">A · 1<");
  expect(groupBHtml).toContain(">B · 2<");
  expect(groupBHtml).toMatch(
    /<span>Open for picks<\/span><span[^>]*>0<\/span>/,
  );

  const openInB = await render("matches", { group: "group-b", status: "open" });
  expect(openInB).toContain("No matches match these filters.");
  expect(openInB).toMatch(/<span>Picks closed<\/span><span[^>]*>1<\/span>/);

  const mineHtml = await render("mine", {});
  expect(mineHtml).toContain('<tr data-group-tone="1">');
});

it("shows the round switcher inline when multiple rounds exist", async () => {
  const r1 = { id: "r1", name: "Group Stage" };
  const r2 = { id: "r2", name: "Playoffs" };
  pickemReadMock.mockResolvedValue({
    rounds: [r1, r2],
    selectedRound: r1,
    groups: [],
    cards: [],
    myScore: { points: 0 },
    seasonScore: { points: 0 },
    leaderboard: [],
    seasonLeaderboard: [],
  });
  const html = await render("matches", {});
  expect(html).toContain('aria-label="Rounds"');
  expect(html).toContain(">Group Stage<");
  expect(html).toContain(">Playoffs<");
});

it("renders player avatars, standing summary without duplicating round badge, and pins out-of-top-5 rank in sidebar preview", async () => {
  const round = { id: "gs", name: "Group Stage" };
  const rows = Array.from({ length: 7 }, (_, i) => ({
    osuId: 1000 + i,
    username: i === 6 ? "ViewerPlayer" : `TopPlayer_${i + 1}`,
    position: i + 1,
    tied: false,
    mine: i === 6,
    points: 10 - i,
    correct: Math.max(0, 6 - i),
    exact: i < 2 ? 2 : 0,
    settled: 6,
  }));
  pickemReadMock.mockResolvedValue({
    rounds: [round],
    selectedRound: round,
    groups: [],
    cards: [
      {
        windowId: "w1",
        fixtureId: "f1",
        roundId: round.id,
        label: "M1",
        status: "settled",
        closesAt: "2026-12-01T00:00:00Z",
        timeZone: "UTC",
        home: { name: "Alpha" },
        mine: { outcomeKey: "home", score: null },
      },
    ],
    myScore: { points: 4 },
    seasonScore: { points: 4 },
    leaderboard: rows,
    seasonLeaderboard: rows,
  });

  const boardHtml = await render("leaderboard", { scope: "round" });
  expect(boardHtml.match(/>Group Stage</g)?.length).toBe(1);
  expect(boardHtml).toContain("Your round standing");
  expect(boardHtml).toContain("Find my rank");
  expect(boardHtml).toContain('src="/api/osu-images/avatar/1000"');
  expect(boardHtml).toContain('src="/api/osu-images/avatar/1006"');

  const matchesHtml = await render("matches", {});
  expect(matchesHtml).toContain("Your standing");
  expect(matchesHtml).toContain("ViewerPlayer");
  expect(matchesHtml).toContain('src="/api/osu-images/avatar/1006"');
});
