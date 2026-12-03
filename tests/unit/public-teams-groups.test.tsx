import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { PublicTeams } from "../../src/components/public-teams";

vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));

const teams = [
  {
    id: "t-a",
    name: "Phalaenopsis",
    avatarKey: null,
    captainId: 101,
    captainName: "Phalaenopsis",
    finalized: true,
    members: [],
    coaches: [],
  },
  {
    id: "t-b",
    name: "Meow",
    avatarKey: null,
    captainId: 102,
    captainName: "PSC",
    finalized: true,
    members: [],
    coaches: [],
  },
  {
    id: "t-c",
    name: "Stick_Fish",
    avatarKey: null,
    captainId: 103,
    captainName: "Stick_Fish",
    finalized: true,
    members: [],
    coaches: [],
  },
  {
    id: "t-d",
    name: "gxytc",
    avatarKey: null,
    captainId: 104,
    captainName: "gxytc",
    finalized: true,
    members: [],
    coaches: [],
  },
] satisfies React.ComponentProps<typeof PublicTeams>["teams"];

describe("public teams group tones", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("matches schedule group tones across group filter buttons and team headings", () => {
    const html = renderToStaticMarkup(
      <PublicTeams
        slug="s11"
        teams={teams}
        tiers={{}}
        groups={[
          { key: "a", name: "A", teamIds: ["t-a"] },
          { key: "b", name: "B", teamIds: ["t-b"] },
          { key: "c", name: "C", teamIds: ["t-c"] },
          { key: "d", name: "D", teamIds: ["t-d"] },
        ]}
      />,
    );

    expect(html).toContain(
      'data-group-tone="0" aria-pressed="false"><span class="group-swatch" aria-hidden="true"></span>A<span class="team-group-count"',
    );
    expect(html).toContain(
      'data-group-tone="1" aria-pressed="false"><span class="group-swatch" aria-hidden="true"></span>B<span class="team-group-count"',
    );
    expect(html).toContain(
      'data-group-tone="2" aria-pressed="false"><span class="group-swatch" aria-hidden="true"></span>C<span class="team-group-count"',
    );
    expect(html).toContain(
      'data-group-tone="3" aria-pressed="false"><span class="group-swatch" aria-hidden="true"></span>D<span class="team-group-count"',
    );
    expect(html).toContain(
      '<span class="team-directory-group" data-group-tone="0"><span class="group-swatch" aria-hidden="true"></span>A</span>',
    );
    expect(html).toContain(
      '<span class="team-directory-group" data-group-tone="1"><span class="group-swatch" aria-hidden="true"></span>B</span>',
    );
    expect(html).toContain(
      '<span class="team-directory-group" data-group-tone="2"><span class="group-swatch" aria-hidden="true"></span>C</span>',
    );
    expect(html).toContain(
      '<span class="team-directory-group" data-group-tone="3"><span class="group-swatch" aria-hidden="true"></span>D</span>',
    );
  });

  it("omits group tones when fewer than two groups exist", () => {
    const html = renderToStaticMarkup(
      <PublicTeams
        slug="s11"
        teams={teams.slice(0, 1)}
        tiers={{}}
        groups={[{ key: "a", name: "A", teamIds: ["t-a"] }]}
      />,
    );

    expect(html).not.toContain("data-group-tone");
    expect(html).toContain('<span class="team-directory-group">A</span>');
  });

  it("places the country flag with the name and renders the saved rank and PP below it", () => {
    const html = renderToStaticMarkup(
      <PublicTeams
        slug="s11"
        teams={teams.slice(0, 1)}
        tiers={{}}
        groups={[]}
        profiles={{
          101: { countryCode: "JP", globalRank: 21480, pp: 8361.75 },
        }}
      />,
    );
    expect(html).toMatch(
      /class="archive-player-name-label">.*aria-label="Japan flag".*>Phalaenopsis<\/a><\/span>/,
    );
    expect(html).toContain("<dt>Global rank</dt><dd>#21,480</dd>");
    expect(html).toContain("<dt>PP</dt><dd>8,361.75</dd>");
    expect(html).toContain('href="/players/101?edition=s11"');
  });
});
