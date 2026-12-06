import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { DraftBoardView } from "../../src/components/draft-board";
import { DraftResultsExplorer } from "../../src/components/draft-results-explorer";
import type { BroadcastBoard } from "../../src/lib/draft-types";

vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () =>
    Object.assign((message: string) => message, { locale: "en" }),
}));

vi.mock("../../src/components/avatar", () => ({
  Avatar: ({ osuId }: { osuId: number }) => <span data-avatar={osuId} />,
}));

function sampleBoard(
  overrides: Partial<BroadcastBoard> = {},
): BroadcastBoard {
  const teamA = {
    id: "team-a",
    name: "Alpha Squad",
    captain: { osuId: 101, username: "CapAlpha" },
  };
  const teamB = {
    id: "team-b",
    name: "Beta Squad",
    captain: { osuId: 102, username: "CapBeta" },
  };
  return {
    sessionId: "sess-1",
    state: "finalized",
    turnIndex: 3,
    turnCount: 4,
    activeTeam: null,
    version: 5,
    recordingUrl: "https://example.test/recording",
    rosters: [
      {
        team: teamA,
        players: [
          { osuId: 201, username: "PickA1" },
          { osuId: 204, username: "PickA2" },
        ],
      },
      {
        team: teamB,
        players: [
          { osuId: 202, username: "PickB1" },
          { osuId: 203, username: "PickB2" },
        ],
      },
    ],
    picks: [
      {
        id: "p1",
        turnIndex: 0,
        roundPosition: { round: 1, position: 1 },
        player: { osuId: 201, username: "PickA1" },
        team: teamA,
        tier: 1,
      },
      {
        id: "p2",
        turnIndex: 1,
        roundPosition: { round: 1, position: 2 },
        player: { osuId: 202, username: "PickB1" },
        team: teamB,
        tier: 1,
      },
      {
        id: "p3",
        turnIndex: 2,
        roundPosition: { round: 2, position: 1 },
        player: { osuId: 203, username: "PickB2" },
        team: teamB,
        tier: 2,
      },
      {
        id: "p4",
        turnIndex: 3,
        roundPosition: { round: 2, position: 2 },
        player: { osuId: 204, username: "PickA2" },
        team: teamA,
        tier: 2,
      },
    ],
    pool: [{ osuId: 301, username: "PoolPlayer" }],
    ...overrides,
  };
}

describe("DraftResultsExplorer and DraftBoardView", () => {
  it("renders unified tabs, internal player/team links, snake direction, and keeps .archive-draft-picks mounted for finalized drafts", () => {
    const html = renderToStaticMarkup(
      <DraftBoardView
        board={sampleBoard()}
        slug="s11"
        connection="Connected · updates every 2s"
        connected
      />,
    );
    expect(html).toContain("Team rosters");
    expect(html).toContain("Pick order");
    expect(html).toContain("Remaining published pool");
    expect(html).toContain('href="/players/101?edition=s11"');
    expect(html).toContain('href="/tournaments/s11/teams/team-a"');
    expect(html).toContain("Watch draft recording");
    expect(html).toContain("Reverse snake order");
    expect(html).toContain("archive-draft-picks");
    expect(html).not.toContain('class="draft-turn panel"');
  });

  it("shows active turn progress banner during live drafts without linking unfinalized teams", () => {
    const board = sampleBoard({
      state: "live",
      turnIndex: 2,
      activeTeam: {
        id: "team-b",
        name: "Beta Squad",
        captain: { osuId: 102, username: "CapBeta" },
      },
    });
    const html = renderToStaticMarkup(
      <DraftBoardView
        board={board}
        slug="s11"
        connection="Connected · updates every 2s"
        connected
      />,
    );
    expect(html).toContain('aria-label="Current draft turn"');
    expect(html).toContain("Beta Squad");
    expect(html).toContain("Picking");
    expect(html).not.toContain('href="/tournaments/s11/teams/team-a"');
  });

  it("keeps presenter mode on isolated broadcast layout", () => {
    const html = renderToStaticMarkup(
      <DraftBoardView board={sampleBoard()} slug="s11" presenter />,
    );
    expect(html).toContain('class="draft-turn panel"');
    expect(html).not.toContain("Search player or team…");
  });

  it("renders historical final-tiers mode with both Tier allocations and Team rosters tabs", () => {
    const html = renderToStaticMarkup(
      <DraftResultsExplorer
        rosters={[
          {
            teamId: "t1",
            teamName: "Legacy Team",
            teamHref: "/tournaments/s3/teams/t1",
            members: [
              {
                osuId: 1,
                username: "OldCap",
                href: "/players/1?edition=s3",
                tier: 0,
              },
            ],
          },
        ]}
        tierGroups={[
          {
            key: "tier-1",
            title: "Tier 1",
            tier: 1,
            members: [
              {
                osuId: 2,
                username: "OldTier1",
                href: "/players/2?edition=s3",
                teamId: "t1",
                teamName: "Legacy Team",
                teamHref: "/tournaments/s3/teams/t1",
              },
            ],
          },
        ]}
        defaultTab="picks"
      />,
    );
    expect(html).toContain("Tier allocations");
    expect(html).toContain("Team rosters");
    expect(html).toContain("archive-draft-round");
    expect(html).toContain("OldTier1");
  });
});
