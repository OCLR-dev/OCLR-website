import React from "react";
import { renderToReadableStream } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { edition } from "../fixtures/edition";
import Schedule from "../../src/app/tournaments/[edition]/schedule/page";
import {
  publicCompetition,
  type PublicFixture,
} from "../../src/lib/public-competition";
import { calculateStandings } from "../../src/lib/standings";
import type { StandingsRules } from "../../src/lib/competition-model";
vi.mock("../../src/i18n/server", () => ({
  getAppTranslations: async () => english,
}));
vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));
vi.mock("../../src/lib/content", () => ({
  getPublicEdition: async () => edition,
}));
vi.mock("../../src/components/historical-archive", () => ({
  historicalPage: async () => null,
}));
vi.mock("../../src/components/refresh-at", () => ({
  RefreshAt: ({ time }: { time: number }) => (
    <span hidden data-refresh-at={time} />
  ),
}));
vi.mock("../../src/components/schedule-live-refresh", () => ({
  ScheduleLiveRefresh: ({ edition }: { edition: string }) => (
    <span hidden data-schedule-live-refresh={edition} />
  ),
}));
vi.mock("../../src/lib/public-competition", () => ({
  publicCompetition: vi.fn(),
}));
vi.mock("../../src/lib/mappool-reads", () => ({
  publicMappools: async () => [],
}));
const teams = [
  { id: "red", name: "Red" },
  { id: "blue", name: "Blue" },
  { id: "green", name: "Green" },
];
function fixture(
  home = teams[0],
  away = teams[1],
  score: [number, number] = [2, 1],
): PublicFixture {
  return {
    id: `${home.id}-${away.id}`,
    label: "Synthetic Fixture",
    pool: null,
    publishedAt: "2026-01-01T00:00:00Z",
    roundId: "round",
    roundName: "Round 1",
    roundPosition: 1,
    stageId: "stage",
    stage: "group",
    position: 1,
    home: { team: home, label: home.name, sourceId: null, outcome: null },
    away: { team: away, label: away.name, sourceId: null, outcome: null },
    confirmed: true,
    scheduledAt: "2026-12-01T12:00:00Z",
    timeZone: "UTC",
    status: "scheduled",
    result: {
      revision: 1,
      homeWins: score[0],
      awayWins: score[1],
      tiedMaps: 0,
      winnerTeamId:
        score[0] === score[1] ? null : score[0] > score[1] ? home.id : away.id,
      draw: score[0] === score[1],
      games: [],
      mpId: 123,
      mpUrl: "https://osu.ppy.sh/community/matches/123",
      publicNote: "",
      updatedAt: "2026-01-01T00:00:00Z",
    },
    updatedAt: "2026-01-01T00:00:00Z",
  };
}
const policy: StandingsRules = {
  version: "test",
  winPoints: 3,
  lossPoints: 0,
  drawPoints: 1,
  tiebreakers: ["points", "map_difference"],
};
function competition(fixtures: PublicFixture[], rules: StandingsRules | null) {
  return {
    fixtures,
    groups: [
      {
        key: "A",
        name: "Group A",
        version: "test",
        ...calculateStandings(teams, fixtures, new Map([["round", rules]])),
      },
    ],
    databaseAuthority: true,
  };
}
async function render(status?: string) {
  const element = await Schedule({
    params: Promise.resolve({ edition: edition.slug }),
    searchParams: Promise.resolve({ status }),
  });
  return new Response(await renderToReadableStream(element)).text();
}
describe("published schedule semantics", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });
  it("uses the shared themed page heading for the live schedule", async () => {
    vi.mocked(publicCompetition).mockResolvedValue(competition([], policy));
    const html = await render();
    expect(html).toContain('<header class="page-heading"><h1>Schedule</h1>');
  });
  it("refreshes at the next kickoff and labels a started fixture in the table", async () => {
    const live = { ...fixture(), status: "in_progress" as const, result: null };
    const next = {
      ...fixture(teams[1], teams[2]),
      scheduledAt: "2030-02-01T12:00:00Z",
      result: null,
    };
    vi.mocked(publicCompetition).mockResolvedValue(
      competition([live, next], policy),
    );
    const html = await render();
    expect(html).toContain(`data-refresh-at="${Date.parse(next.scheduledAt)}"`);
    expect(html).toContain(
      '<small class="schedule-status-badge" data-tone="live">In progress</small>',
    );
  });
  it("lists a published group result while the bracket is showing a live knockout match", async () => {
    const group = fixture();
    const knockout = {
      ...fixture(teams[1], teams[2]),
      stage: "knockout" as const,
      status: "in_progress" as const,
      result: null,
    };
    vi.mocked(publicCompetition).mockResolvedValue(
      competition([group, knockout], policy),
    );
    const html = await render("recorded");
    expect(html).toContain(`data-match-id="${knockout.id}"`);
    expect(html).toContain(`id="row-${group.id}"`);
    expect(html).not.toContain(`id="row-${knockout.id}"`);
  });
  it("renders independent pick and ban sides, ordered map slots and fixture staff in the recorded results table", async () => {
    const match = fixture();
    match.result = {
      ...match.result!,
      firstPickTeamId: teams[1].id,
      firstBanTeamId: teams[0].id,
      bans: [
        { teamId: teams[0].id, beatmapId: 3, category: "HD", slot: "HD2", order: 3 },
        { teamId: teams[0].id, beatmapId: 1, category: "NM", slot: "NM4", order: 1 },
        { teamId: teams[1].id, beatmapId: 2, category: "DT", order: 2 },
      ],
    };
    match.referees = ["Aki", "Rin"];
    match.streamer = "Haru";
    vi.mocked(publicCompetition).mockResolvedValue(competition([match], policy));

    const html = await render("recorded");
    expect(html).toContain('<th scope="col">Ban / Pick</th>');
    expect(html).toContain('<th scope="col">Staff</th>');
    expect(html).toContain("<dt>First pick</dt><dd>Blue</dd>");
    expect(html).toContain("<dt>First ban</dt><dd>Red</dd>");
    expect(html).toContain(
      '<dt>Red bans</dt><dd><span class="schedule-ban-chips"><span class="schedule-ban-chip" style="background-color:#5E6470;color:#ffffff">NM4</span><span class="schedule-ban-chip" style="background-color:#936900;color:#ffffff">HD2</span></span></dd>',
    );
    expect(html).toContain(
      '<dt>Blue bans</dt><dd><span class="schedule-ban-chips"><span class="schedule-ban-chip" style="background-color:#5935A8;color:#ffffff">DT #2</span></span></dd>',
    );
    expect(html).toContain('data-winner="true"');
    expect(html).toContain('data-loser="true"');
    expect(html).toContain("<dt>Referee</dt><dd>Aki · Rin</dd>");
    expect(html).toContain("<dt>Streamer</dt><dd>Haru</dd>");
  });
  it.each([
    ["in_progress", "GROUP STAGE"],
    ["ended", "Knockout"],
  ] as const)(
    "selects the live or next published stage when the group match is %s",
    async (status, selectedStage) => {
      vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-05T12:00:00Z"));
      const group = { ...fixture(), status, result: null };
      const knockout = {
        ...fixture(teams[1], teams[2]),
        stage: "knockout" as const,
        roundId: "knockout",
        roundName: "Semifinals",
        scheduledAt: "2026-12-12T12:00:00Z",
        result: null,
      };
      const cancelledExhibition = {
        ...fixture(teams[2], teams[0]),
        stage: "exhibition" as const,
        status: "cancelled" as const,
        scheduledAt: "2026-12-06T12:00:00Z",
        result: null,
      };
      vi.mocked(publicCompetition).mockResolvedValue(
        competition([group, knockout, cancelledExhibition], policy),
      );

      expect(await render()).toMatch(
        new RegExp(
          `aria-pressed="true">(?:(?!</button>).)*${selectedStage}</span></button>`,
        ),
      );
    },
  );
  it.each([
    ["cancelled", "Cancelled"],
    ["ended", "Ended"],
  ] as const)(
    "labels a %s fixture in both the chart and match table",
    async (status, label) => {
      const match = { ...fixture(), status, result: null };
      vi.mocked(publicCompetition).mockResolvedValue(
        competition([match], policy),
      );
      const html = await render();
      expect(html).toContain(
        `data-status-tone="${status === "ended" ? "completed" : "cancelled"}">${label}</`,
      );
      expect(html).toContain(
        `<small class="schedule-status-badge" data-tone="${status === "ended" ? "ended" : "cancelled"}">${label}</small>`,
      );
      expect(html).toContain(`data-status="${status}"`);
      expect(html).toContain(
        `/tournaments/${edition.slug}/matches/${match.id}`,
      );
    },
  );
  it("shows each confirmed fixture's local time and offset in its card and table row", async () => {
    const kathmandu = {
      ...fixture(),
      timeZone: "Asia/Kathmandu",
    };
    const newYork = {
      ...fixture(teams[1], teams[2]),
      scheduledAt: "2026-11-01T05:30:00Z",
      timeZone: "America/New_York",
    };
    const afterClockChange = {
      ...newYork,
      id: "after-clock-change",
      scheduledAt: "2026-11-01T06:30:00Z",
    };
    const unconfirmed = {
      ...fixture(teams[2], teams[0]),
      confirmed: false,
      timeZone: "Asia/Tokyo",
    };
    vi.mocked(publicCompetition).mockResolvedValue(
      competition([kathmandu, newYork, afterClockChange, unconfirmed], policy),
    );

    const html = await render();
    for (const [id, localTime] of [
      [kathmandu.id, "17:45 (UTC+5:45)"],
      [newYork.id, "01:30 (UTC-4)"],
      [afterClockChange.id, "01:30 (UTC-5)"],
    ]) {
      const card = html.match(
        new RegExp(`<article data-match-id="${id}".*?</article>`, "s"),
      );
      const row = html.match(new RegExp(`<tr id="row-${id}".*?</tr>`, "s"));
      expect(card?.[0]).toContain(localTime);
      expect(row?.[0]).toContain(localTime);
      const { scheduledAt } = [kathmandu, newYork, afterClockChange].find(
        (match) => match.id === id,
      )!;
      expect(row?.[0]).toContain(`<time dateTime="${scheduledAt}">`);
    }
    expect(
      html.match(
        new RegExp(`<tr id="row-${unconfirmed.id}".*?</tr>`, "s"),
      )?.[0],
    ).toContain("<time>—</time>");
    expect(html).not.toContain("UTC+8");
  });
  it("keeps complete characters in team avatar initials", async () => {
    const match = fixture(
      { id: "red", name: "a🎵 crew" },
      { id: "blue", name: "👩‍🚀b club" },
    );
    vi.mocked(publicCompetition).mockResolvedValue(
      competition([match], policy),
    );
    const html = await render();
    expect(html).toContain(
      '<span class="team-monogram" aria-hidden="true">A🎵</span>',
    );
    expect(html).toContain(
      '<span class="team-monogram" aria-hidden="true">👩‍🚀B</span>',
    );
  });
  it("links a published recording in the match information table", async () => {
    const match = fixture();
    const vod = "https://video.example.test/recording";
    match.result!.vodUrl = vod;
    vi.mocked(publicCompetition).mockResolvedValue(
      competition([match], policy),
    );

    const html = await render();
    expect(html).toContain(
      `<a class="schedule-link-pill" data-kind="vod" href="${vod}" target="_blank" rel="noreferrer">`,
    );
    expect(html).toContain("<span>Recording<!-- --> ↗</span>");
  });
  it("retains pending ranks instead of inferring ranks from wins", async () => {
    vi.mocked(publicCompetition).mockResolvedValue(
      competition([fixture()], null),
    );
    const html = await render();
    expect(html).toContain("Ranking pending:");
    expect(html).not.toMatch(/<td>\d+<\/td><th scope="row">/);
  });
  it("preserves published points, map-difference ordering, and edition-scoped team links", async () => {
    vi.mocked(publicCompetition).mockResolvedValue(
      competition(
        [
          fixture(teams[0], teams[2], [2, 1]),
          fixture(teams[1], teams[2], [5, 0]),
        ],
        policy,
      ),
    );
    const html = await render();
    const standings =
      html.match(/<table><caption[^>]*>Group A<\/caption>.*?<\/table>/s)?.[0] ??
      "";
    expect(
      Array.from(standings.matchAll(/href="([^"]+)"/g), ([, url]) => url),
    ).toEqual(
      ["blue", "red", "green"].map(
        (team) => `/tournaments/${edition.slug}/teams/${team}`,
      ),
    );
    expect(html.match(/>Ranking order<\/h3>/g)).toHaveLength(1);
    expect(html.indexOf("Ranking order")).toBeLessThan(html.indexOf(standings));
    expect(html).not.toContain("Ranking pending:");
  });
  it("keeps equal authoritative ranks tied", async () => {
    vi.mocked(publicCompetition).mockResolvedValue(
      competition([fixture(teams[0], teams[1], [1, 1])], policy),
    );
    const html = await render();
    expect(html.match(/<td>1<\/td><th scope="row">/g)).toHaveLength(2);
  });
  it("does not invent rankings when groups have not been published", async () => {
    vi.mocked(publicCompetition).mockResolvedValue({
      fixtures: [fixture()],
      groups: [],
      databaseAuthority: true,
    });
    expect(await render()).toContain(
      "Groups and ranking rules await publication. No ranking is assumed.",
    );
  });
  it("color-tones multi-group stage cards, standings, and table rows without redundant lane wrappers", async () => {
    const groupATeams = [
      { id: "a1", name: "Alpha 1" },
      { id: "a2", name: "Alpha 2" },
    ];
    const groupBTeams = [
      { id: "b1", name: "Beta 1" },
      { id: "b2", name: "Beta 2" },
    ];
    const groupCTeams = [
      { id: "c1", name: "Gamma 1" },
      { id: "c2", name: "Gamma 2" },
    ];
    const matchB1 = {
      ...fixture(groupBTeams[0], groupBTeams[1]),
      id: "m-b1",
      label: "B · 1",
      roundName: "Group Stage",
    };
    const matchA1 = {
      ...fixture(groupATeams[0], groupATeams[1]),
      id: "m-a1",
      label: "A · 2",
      roundName: "Group Stage",
    };
    const matchC1 = {
      ...fixture(groupCTeams[0], groupCTeams[1]),
      id: "m-c1",
      label: "Match 3",
      roundName: "Group Stage",
    };
    const matchA2 = {
      ...fixture(groupATeams[1], groupATeams[0]),
      id: "m-a2",
      label: "A · 4",
      roundName: "Group Stage",
    };
    const allFixtures = [matchB1, matchA1, matchC1, matchA2];
    const rules = new Map([["round", policy]]);
    vi.mocked(publicCompetition).mockResolvedValue({
      fixtures: allFixtures,
      groups: [
        {
          key: "a",
          name: "A",
          version: "test",
          ...calculateStandings(groupATeams, [matchA1, matchA2], rules),
        },
        {
          key: "b",
          name: "B",
          version: "test",
          ...calculateStandings(groupBTeams, [matchB1], rules),
        },
        {
          key: "c",
          name: "Group C",
          version: "test",
          ...calculateStandings(groupCTeams, [matchC1], rules),
        },
      ],
      databaseAuthority: true,
    });

    const html = await render();
    expect(html).toContain('class="schedule-group-filter"');
    expect(html).toContain("All groups");
    expect(html).toContain("Group A");
    expect(html).toContain("Group B");
    expect(html).toContain("Group C");
    expect(html).not.toContain("Group Group C");
    expect(html).not.toContain("bracket-group-lane");

    const cardA1 = html.match(/<article data-match-id="m-a1".*?<\/article>/s);
    const cardB1 = html.match(/<article data-match-id="m-b1".*?<\/article>/s);
    const cardC1 = html.match(/<article data-match-id="m-c1".*?<\/article>/s);
    expect(cardA1?.[0]).toContain('data-group-tone="0"');
    expect(cardA1?.[0]).not.toContain('class="match-group-tag"');
    expect(cardB1?.[0]).toContain('data-group-tone="1"');
    expect(cardC1?.[0]).toContain('data-group-tone="2"');
    expect(cardC1?.[0]).toContain(
      '<span class="match-group-tag">Group C</span>',
    );

    expect(html).toMatch(/id="row-m-a1"[^>]*data-group-tone="0"/);
    expect(html).toMatch(/id="row-m-b1"[^>]*data-group-tone="1"/);
    expect(html).toMatch(/id="row-m-c1"[^>]*data-group-tone="2"/);
    expect(html).toMatch(/data-group-tone="0"[^>]*><h3>.*?>A<\/span><\/h3>/s);
    expect(html).toMatch(/data-group-tone="1"[^>]*><h3>.*?>B<\/span><\/h3>/s);
    expect(html).toMatch(
      /data-group-tone="2"[^>]*><h3>.*?>Group C<\/span><\/h3>/s,
    );
  });
});
