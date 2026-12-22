import { expect, it } from "vitest";
import { editionMenu, featuredEdition } from "../../src/lib/featured-edition";
import { buildPlayerTimeline } from "../../src/lib/player-timeline";

const season = (n: number, status: string) => ({
  slug: "s" + n,
  season: String(n),
  name: "OCLR S" + n,
  status,
});

it("picks a live season before newer upcoming seasons and never promotes past seasons", () => {
  const live = season(12, "live"),
    upcoming = season(13, "upcoming"),
    past = season(11, "completed");
  expect(featuredEdition([past, upcoming, live])).toBe(live);
  expect(featuredEdition([past, upcoming])).toBe(upcoming);
  expect(featuredEdition([past])).toBeUndefined();
  expect(featuredEdition([])).toBeUndefined();
  expect(editionMenu([past, live], (s) => s)).toEqual([
    { href: "/tournaments/s12", label: "OCLR S12" },
    { href: "/tournaments/s11", label: "S11 · Nebula Bloom" },
  ]);
});
it("derives new season timeline artwork from published data", () => {
  const data = buildPlayerTimeline({
    editions: [],
    windows: [],
    editionPool: [
      {
        slug: "s12",
        season: "12",
        defaultAppearance: "nebula-bloom",
        registrationClose: "2025-01-01T00:00:00Z",
      },
    ],
    now: new Date("2026-01-01"),
  });
  expect(data.spans).toMatchObject([
    {
      season: 12,
      appearance: "nebula-bloom",
      point: true,
      participated: false,
    },
  ]);
});
