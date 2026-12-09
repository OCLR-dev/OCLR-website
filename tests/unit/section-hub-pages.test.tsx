import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";

const mockAnnouncements = [
  {
    slug: "s11-group-stage-mappool",
    title: "S11 Group Stage Mappool Released",
    summary: "Group Stage mappool is now open for practice.",
    date: "2026-12-06",
    at: "2026-12-06T12:00:00.000Z",
    kind: "mappool" as const,
    future: false,
    editionSlug: "s11",
    url: "/tournaments/s11/mappools",
  },
];

vi.mock("../../src/i18n/server", () => ({
  getAppTranslations: vi.fn(async () => english),
}));

vi.mock("../../src/lib/public-news", () => ({
  publicNews: vi.fn(async () => mockAnnouncements),
}));

vi.mock("../../src/lib/remote-page", () => ({
  remotePage: async <T,>(render: () => Promise<T>) => render(),
}));

import ResourcesPage from "../../src/app/docs/page";
import EntertainmentPage from "../../src/app/amusement/page";

describe("section hub pages (/docs and /amusement)", () => {
  it("links each announcement and article separately from the section links", async () => {
    const html = renderToStaticMarkup(await ResourcesPage());
    expect(html).toContain("Resources");
    expect(html).toContain('href="/docs/news"');
    expect(html).toContain('href="/docs/news/s11-group-stage-mappool"');
    expect(html).toContain("S11 Group Stage Mappool Released");
    expect(html).toContain('href="/docs/article"');
    expect(html).toContain('href="/docs/article/ex"');
    expect(html).toContain('href="/docs/article/latency"');
    expect(html).toContain("EX mode and back-row players");
    expect(html).toContain('href="/docs/about"');
    expect(html.match(/<a /g)).toHaveLength(7);
  });

  it("renders /amusement Bento hub with three whole-card links, Liru artwork, and pixel grid", async () => {
    const html = renderToStaticMarkup(await EntertainmentPage());
    expect(html).toContain("Entertainment");
    expect(html).toContain('href="/amusement/gallery"');
    expect(html).toContain("Liru Gallery");
    expect(html).toContain('data-rarity="UR"');
    expect(html).toContain('data-rarity="SSR"');
    expect(html).toContain('href="/amusement/liru"');
    expect(html).toContain('href="/amusement/chess"');
    expect(html.indexOf('href="/amusement/gallery"')).toBeLessThan(
      html.indexOf('href="/amusement/chess"'),
    );
    expect(html.indexOf('href="/amusement/chess"')).toBeLessThan(
      html.indexOf('href="/amusement/liru"'),
    );
    expect(html.match(/128 × 128/g)).toHaveLength(1);
    expect(html).not.toMatch(/\b\d+ cards\b/);
    expect(html).not.toContain("paletteStrip");
    expect(html.match(/<a /g)).toHaveLength(3);
  });
});
