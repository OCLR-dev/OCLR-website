import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PlayerEditionView } from "../../src/components/player-edition-view";
import type { ParticipatedTournamentEdition } from "../../src/lib/player-competition";
import {
  summarizePlayerCompetition,
  type PlayerCompetitionRecord,
} from "../../src/lib/player-competition-model";
import { buildPlayerTimelineViews } from "../../src/lib/player-timeline";

const query = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(query.value),
}));

vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () =>
    Object.assign((text: string) => text, { locale: "en" }),
}));

const edition: ParticipatedTournamentEdition = {
  editionSlug: "s11",
  editionName: "OCLR S11",
  defaultAppearance: null,
  season: "11",
  artwork: null,
};

function renderProfile(
  initial: string | null,
  editions: ParticipatedTournamentEdition[],
  competition: PlayerCompetitionRecord | null = null,
) {
  query.value = initial ? `edition=${initial}` : "";
  const timelineViews = buildPlayerTimelineViews({
    editions: competition?.editions ?? [],
    participatedEditions: editions,
    selectableSlugs: editions.map((edition) => edition.editionSlug),
    editionPool: editions.map(({ season, editionSlug, artwork }) => ({
      season,
      slug: editionSlug,
      artwork,
    })),
    now: new Date("2026-12-08T00:00:00.000Z"),
  });
  return renderToStaticMarkup(
    <PlayerEditionView
      osuId="91003"
      editions={editions}
      initial={initial}
      snapshot={null}
      heading={<h1>Synthetic player</h1>}
      bws={null}
      bwsByEdition={{}}
      competition={competition}
      mapPerformance={null}
      mapByEdition={{}}
      mra={null}
      timelineViews={timelineViews}
    />,
  );
}

describe("PlayerEditionView", () => {
  it("omits the Round YumuRating section and leaves no placeholder on single-season profiles", () => {
    const html = renderProfile("s11", [edition]);

    expect(html).toContain("Synthetic player");
    expect(html).toContain(">S11<");
    expect(html).toContain(
      "You’re viewing this player’s match data for a single season.",
    );
    expect(html).toMatch(
      /temporarily unavailable\.<\/p><section[^>]*aria-labelledby="player-timeline"/,
    );
    expect(html).not.toContain("Round YumuRating");
    expect(html).not.toContain("Rating coverage");
  });

  it("uses match dates from only the selected edition to infer time periods", () => {
    const editions = [80, 81].map((season) => ({
      ...edition,
      editionSlug: `s${season}`,
      editionName: `Synthetic S${season}`,
      season: String(season),
    }));
    const competition = summarizePlayerCompetition(
      editions.map((record, index) => ({
        ...record,
        team: null,
        coachedTeams: [],
        role: null,
        sourceRole: null,
        tier: null,
        captain: false,
        placing: null,
        groupRank: null,
        finish: null,
        champion: false,
        runnerUp: false,
        thirdPlace: false,
        matches: [
          {
            outcome: "win",
            stage: "group",
            mapsWon: 5,
            mapsLost: 3,
            forfeit: false,
            at: new Date(Date.UTC(2026, 9, 1 + index)).toISOString(),
          },
        ],
        unavailable: false,
      })),
    );
    const participants = [
      { ...editions[1], editionSlug: "s81-earlier" },
      ...editions,
    ];
    const all = renderProfile(null, participants, competition);
    expect(all).toContain('data-tl-key="season-80"');
    expect(all).toContain('data-tl-key="season-81"');
    expect(all).toContain('href="/tournaments/s81"');

    const selected = renderProfile("s81", participants, competition);
    expect(selected).toContain('data-tl-key="season-81"');
    expect(selected).toContain("Oct 2, 2026 – Oct 2, 2026");
    expect(selected).toContain("Inferred from recorded matches");
    expect(selected).toContain('href="/tournaments/s81-earlier"');
    expect(selected).not.toContain('data-tl-key="season-80"');
  });
});
