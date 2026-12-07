import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { PlayerEditionView } from "../../src/components/player-edition-view";
import type { ParticipatedTournamentEdition } from "../../src/lib/player-competition";
import type { PlayerTimeline } from "../../src/lib/player-timeline";

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams("edition=s11"),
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

const emptyTimeline: PlayerTimeline = {
  start: "2007-07-01T00:00:00.000Z",
  end: "2026-12-08T00:00:00.000Z",
  marks: [],
  spans: [],
};

describe("PlayerEditionView", () => {
  it("omits the Round YumuRating section and leaves no placeholder on single-season profiles", () => {
    const html = renderToStaticMarkup(
      <PlayerEditionView
        osuId="14494010"
        editions={[edition]}
        initial="s11"
        snapshot={null}
        heading={<h1>MogenNotFound</h1>}
        bws={null}
        bwsByEdition={{ s11: null }}
        competition={null}
        mapPerformance={null}
        mapByEdition={{}}
        mra={null}
        timelines={{ s11: emptyTimeline }}
        allTimeline={emptyTimeline}
      />,
    );

    expect(html).toContain("MogenNotFound");
    expect(html).toContain(">S11<");
    expect(html).toContain(
      "You’re viewing this player’s match data for a single season.",
    );
    expect(html).toContain(
      '</p><section class="spaced" aria-labelledby="participated-tournaments">',
    );
    expect(html).not.toContain("Round YumuRating");
    expect(html).not.toContain("Rating coverage");
  });
});
