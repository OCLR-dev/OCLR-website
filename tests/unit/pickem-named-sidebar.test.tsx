import React from "react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { PickemMatchCard } from "../../src/components/pickem-match-card";
import { PickemMatchesWorkspace } from "../../src/components/pickem-matches-workspace";
import { PickemNamedPredictionsPanel } from "../../src/components/pickem-named-predictions";
import type { PickemFixture, PickemNamedPage } from "../../src/lib/pickem-types";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

function makeCard(overrides: Partial<PickemFixture> = {}): PickemFixture {
  return {
    fixtureId: "fix-b2",
    windowId: "win-b2",
    label: "B · 2",
    roundId: "round-gs",
    roundName: "Group Stage",
    group: { key: "group-b", name: "B", tone: 1 },
    scheduledAt: "2026-12-05T12:00:00Z",
    closesAt: "2026-12-05T12:00:00Z",
    timeZone: "Asia/Taipei",
    home: { id: "team-h", name: "BV1QC3G6DEKX", avatarKey: null },
    away: { id: "team-a", name: "Kawaii Desu", avatarKey: null },
    status: "settled",
    voidReason: null,
    outcomes: ["home", "away"],
    scoreRules: {
      series: { type: "first_to", wins: 6 },
      tiedMapPolicy: "require_replay",
    },
    mine: {
      outcomeKey: "home",
      score: { homeWins: 6, awayWins: 4 },
      version: 1,
      updatedAt: "2026-12-05T11:00:00Z",
    },
    predictionCount: 14,
    distribution: [
      { outcomeKey: "home", count: 9 },
      { outcomeKey: "away", count: 5 },
    ],
    result: {
      outcomeKey: "home",
      officialScore: { homeWins: 6, awayWins: 5 },
      score: null,
      revision: 1,
    },
    points: { outcomePoints: 1, scorePoints: 0, points: 1 },
    ...overrides,
  };
}

describe("Pick'em right-sidebar named predictions UI (#2136)", () => {
  it("renders match context, user avatars, team filters, and hit/exact indicators in PickemNamedPredictionsPanel", () => {
    vi.stubGlobal("React", React);
    try {
      const card = makeCard();
      const cache = new Map<string, PickemNamedPage>([
        [
          card.windowId,
          {
            rows: [
              {
                osuId: 1176704,
                username: "Lapis",
                outcomeKey: "home",
                score: { homeWins: 6, awayWins: 5 },
              },
              {
                username: "LegacyUser",
                outcomeKey: "away",
                score: null,
              },
            ],
            nextCursor: 25,
          },
        ],
      ]);

      const html = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <PickemNamedPredictionsPanel
            slug="s11"
            card={card}
            mode="sidebar"
            panelId="named-panel"
            cache={cache}
            onClose={() => {}}
            onJumpToCard={() => {}}
          />
        </NextIntlClientProvider>,
      );

      // Context header with active match label, round, and official score
      expect(html).toContain("B · 2");
      expect(html).toContain("Group Stage");
      expect(html).toContain("BV1QC3G6DEKX");
      expect(html).toContain("Kawaii Desu");
      expect(html).toContain("6 : 5");
      expect(html).toContain("Locate match");
      expect(html).toContain("Back to overview");

      // Team filter pills
      expect(html).toContain("All (2)");
      expect(html).toContain("(1)");

      // User avatar image for osuId and graceful initials fallback when omitted
      expect(html).toContain('src="/api/osu-images/avatar/1176704"');
      expect(html).toContain("Lapis");
      expect(html).toContain("LegacyUser");
      expect(html).toContain(">Le<");

      // Hit and exact-score indicators + pagination + visually hidden score-order caption
      expect(html).toContain('data-hit="true"');
      expect(html).toContain("Exact score");
      expect(html).toContain("Load more");
      expect(html).toMatch(/<caption class="[^"]*sr[^"]*">Scores list/);

      // Uncached initial state renders full-height skeleton rows instead of collapsing
      const loadingHtml = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <PickemNamedPredictionsPanel
            slug="s11"
            card={card}
            mode="sidebar"
            panelId="named-panel-loading"
            cache={new Map()}
            onClose={() => {}}
            onJumpToCard={() => {}}
          />
        </NextIntlClientProvider>,
      );
      expect(loadingHtml).toContain('aria-busy="true"');
      expect(loadingHtml).toContain("Loading…");
      expect(loadingHtml).toContain("skeletonRow");
      expect(loadingHtml).toContain("skeletonAvatar");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("switches card trigger to inspector button in workspace mode and preserves publication boundary", () => {
    vi.stubGlobal("React", React);
    try {
      const revealed = makeCard();
      const hidden = makeCard({
        windowId: "win-d4",
        fixtureId: "fix-d4",
        label: "D · 4",
        status: "closed",
        distribution: undefined,
        result: null,
        points: null,
      });

      const activeHtml = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <PickemMatchCard
            card={revealed}
            slug="s11"
            userId={1176704}
            signedIn
            serverNow="2026-12-06T00:00:00Z"
            inspecting
            inspectPanelId="named-panel"
            onInspectNamed={() => {}}
          />
        </NextIntlClientProvider>,
      );
      expect(activeHtml).toContain('data-inspecting="true"');
      expect(activeHtml).toContain('aria-pressed="true"');
      expect(activeHtml).toContain("Viewing named predictions");
      expect(activeHtml).not.toContain("<details");

      const hiddenHtml = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <PickemMatchCard
            card={hidden}
            slug="s11"
            userId={1176704}
            signedIn
            serverNow="2026-12-06T00:00:00Z"
            onInspectNamed={() => {}}
          />
        </NextIntlClientProvider>,
      );
      expect(hiddenHtml).not.toContain("View named predictions");
      expect(hiddenHtml).toContain("Predictions are revealed after the match ends.");

      const workspaceHtml = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <PickemMatchesWorkspace
            slug="s11"
            mainAriaLabel="Round matches"
            groups={[
              {
                title: "Scored and void",
                cards: [{ card: revealed, matchHref: "/tournaments/s11/matches/fix-b2" }],
              },
            ]}
            userId={1176704}
            signedIn
            serverNow="2026-12-06T00:00:00Z"
            sidebarDefault={<section>Default Sidebar Overview</section>}
          />
        </NextIntlClientProvider>,
      );
      expect(workspaceHtml).toContain("Default Sidebar Overview");
      expect(workspaceHtml).toContain("View named predictions");
      expect(workspaceHtml).not.toContain("<details");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
