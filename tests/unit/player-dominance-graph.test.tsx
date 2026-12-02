import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { PlayerDominanceGraph } from "../../src/components/player-dominance-graph";
import { dominanceGraph } from "../fixtures/player-dominance";

vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () => Object.assign((text: string) => text, { locale: "en" }),
}));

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
