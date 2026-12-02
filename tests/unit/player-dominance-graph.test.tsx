import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PlayerDominanceGraph } from "../../src/components/player-dominance-graph";
import { dominanceGraph } from "../fixtures/player-dominance";
import { dominanceStandalonePlayers } from "../../src/lib/player-dominance-model";

vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () => Object.assign((text: string) => text, { locale: "en" }),
}));

const standaloneGraph = {
  ...dominanceGraph,
  nodes: [
    ...dominanceGraph.nodes,
    ...[103, 104, 105].map((id) => ({
      id,
      username: `Player ${id}`,
      factionId: id,
      root: false,
      cyclic: false,
    })),
  ],
  links: [
    ...dominanceGraph.links,
    { source: 103, target: 102, wins: 3, losses: 0, primary: false },
    { source: 102, target: 104, wins: 3, losses: 0, primary: false },
  ],
};

it("distinguishes incoming and outgoing hidden connections from truly isolated players", () => {
  expect(dominanceStandalonePlayers(standaloneGraph)).toEqual({
    isolated: new Set([105]),
    concealed: new Set([103, 104]),
  });
  expect(
    dominanceStandalonePlayers({
      ...standaloneGraph,
      links: [
        ...standaloneGraph.links,
        { source: 105, target: 105, wins: 3, losses: 0, primary: false },
        { source: 105, target: 999, wins: 3, losses: 0, primary: false },
        { source: 999, target: 105, wins: 3, losses: 0, primary: false },
      ],
    }),
  ).toEqual(dominanceStandalonePlayers(standaloneGraph));
  expect(
    dominanceStandalonePlayers({ nodes: [], links: [], factions: [] }),
  ).toEqual({
    isolated: new Set<number>(),
    concealed: new Set<number>(),
  });
});

it("uses concealed-player labels in nodes, selected details, counts and filter options", () => {
  const html = renderToStaticMarkup(
    <PlayerDominanceGraph
      data={standaloneGraph}
      edition={null}
      seasons={[]}
      viewerOsuId={null}
      initialOsuId={103}
    />,
  );
  expect(html).toContain("Isolated players: 1");
  expect(html).toContain("Concealed players: 2");
  expect(html).toContain('<option value="concealed">Concealed players</option>');
  expect(html).toContain("Player 103 · 103 · Concealed player · Concealed player");
  expect(html).toContain("Player 104 · 104 · Concealed player · Concealed player");
  expect(html).toContain("Player 105 · 105 · Isolated player · Isolated player");
  // Search results only mount after typing; static markup covers the selected
  // player's details instead. Scope these checks so SVG labels cannot satisfy them.
  const details = html.match(
    /<div[^>]*aria-live="polite"[^>]*>([\s\S]*?)<\/dl>/,
  )?.[1];
  expect(details).toMatch(/<h2>[\s\S]*?Player 103<\/h2>/);
  expect(details).toContain('<p>Concealed player</p>');
  expect(details).toContain('href="/players/103"');
});

it("renders graph placeholders without starting SVG avatar requests before hydration", () => {
  const html = renderToStaticMarkup(
    <PlayerDominanceGraph
      data={dominanceGraph}
      edition={null}
      seasons={[]}
      viewerOsuId={null}
    />,
  );
  expect(html).toContain("Alpha");
  expect(html).toContain("Beta");
  expect(html.match(/<image\b/g)).toHaveLength(2);
  expect(html).not.toMatch(/<image\b[^>]*\bhref=/);
  expect(html).not.toContain("/api/osu-images/");
});
