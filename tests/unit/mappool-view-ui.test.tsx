import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en";
import { MappoolView } from "../../src/components/mappool-view";
import { MappoolBrowser } from "../../src/components/mappool-browser";
import { MappoolReviewTrigger } from "../../src/components/mappool-review-button";
import { ArchiveMappools } from "../../src/components/archive-mappools";
import { MapCardBand } from "../../src/components/map-card-band";
import { syntheticPublicPools } from "../fixtures/public-mappools";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

describe("MappoolView compact table", () => {
  it("renders a shared header, mod groups, artwork and the compact stat columns", () => {
    const basePool = syntheticPublicPools[0];
    const pool = {
      ...basePool,
      entries: basePool.entries.map((entry, idx) => ({
        ...entry,
        metadata: {
          ...entry.metadata,
          maxCombo: idx === 0 ? 1482 : null,
        },
      })),
    };

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolView pool={pool} />
      </NextIntlClientProvider>,
    );

    // Single unified mappool-sheet table with one thead and multiple mod tbody groups
    expect(html.match(/<table class="mappool-sheet">/g)).toHaveLength(1);
    expect(html.match(/<thead>/g)).toHaveLength(1);
    expect(html).toContain('data-category="NM"');
    expect(html).toContain('data-category="HD"');

    // Slim banner cover strip rendered per row
    expect(html).toContain("beatmap-cover");

    // Narrow layouts also place the thumbnail below each slot badge.
    const slotCells = [
      ...html.matchAll(/<th scope="row"[^>]*>([\s\S]*?)<\/th>/g),
    ];
    expect(slotCells).toHaveLength(pool.entries.length);
    for (const [, cell] of slotCells) {
      expect(cell).toMatch(/class="mappool-slot"[\s\S]*class="beatmap-cover"/);
    }
    expect(slotCells[0][1]).toContain('width="96"');
    expect(slotCells[0][1]).toContain('height="54"');

    // Mapper shares the title area, while BID keeps its own column.
    const header = html.match(/<thead>([\s\S]*?)<\/thead>/)![1];
    expect(header).toContain(">Mapper</span>");
    expect(header).not.toMatch(/<th[^>]*>Mapper<\/th>/);
    const columns = [...header.matchAll(/<th\b[^>]*>([\s\S]*?)<\/th>/g)];
    for (const label of ["BID", "CS", "AR", "OD"]) {
      expect(
        columns.some(([, content]) =>
          new RegExp(`<button\\b[^>]*><span>${label}</span>`).test(content),
        ),
      ).toBe(true);
    }
    expect(header).not.toContain("Suggester");
    const rows = [...html.matchAll(/<tr id="map-[^"]+">([\s\S]*?)<\/tr>/g)];
    const firstRow = rows[0][1];
    const cells = [...firstRow.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)];
    expect(cells).toHaveLength(10);
    const fullsize = `https://assets.ppy.sh/beatmaps/${pool.entries[0].metadata.setId}/covers/fullsize.jpg`;
    expect(cells[0][1]).toContain(`href="${fullsize}"`);
    expect(cells[0][1]).toContain('aria-haspopup="dialog"');
    expect(cells[0][1]).toContain(
      `src="/_next/image?url=${encodeURIComponent(fullsize)}`,
    );
    expect(cells[1][1]).toContain(
      `>${pool.entries[0].metadata.artist} - </span>`,
    );
    expect(cells[1][1]).toContain(pool.entries[0].metadata.mapper);
    expect(cells[2][1]).toContain(
      `aria-label="Copy beatmap ID: ${pool.entries[0].beatmapId}"`,
    );
    expect(cells[2][1]).toContain(`<button type="button"`);
    expect(cells[2][1]).not.toContain("https://osu.ppy.sh/");
    expect(cells[1][1]).toMatch(
      /<a class="map-open-button mappool-map-title"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/,
    );
    expect(cells[9][1]).toContain('aria-label="Map actions for NM1"');
    expect(cells[9][1]).toContain('aria-haspopup="menu"');
    expect(cells[9][1]).toContain('role="menu"');
    expect(cells[9][1]).not.toContain("https://osu.ppy.sh/");
    expect(rows[1][1]).not.toContain("Synthetic Suggester");
    expect(html).not.toContain("map-dialog");

    // Keep Max combo and HP out of both the table and its mobile details.
    expect(html).not.toContain(">Max combo<");
    expect(html).not.toContain("mappool-fm-note");
    expect(html).not.toContain(">HP</th>");
    expect(html).not.toContain("1482×");
  });
  it("keeps the first mod anchor and distinct group headings when sorting interleaves mods", () => {
    const pool = syntheticPublicPools[0];
    const entries = pool.entries.slice(0, 3).map((entry, i) => ({
      ...entry,
      metadata: { ...entry.metadata, stars: [6, 4, 5][i] },
    }));
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolView
          pool={{ ...pool, entries }}
          sort={{ key: "stars", dir: "desc" }}
        />
      </NextIntlClientProvider>,
    );
    const prefix = `pool-${pool.id}-maps-`;
    const groups = [`${prefix}NM`, `${prefix}HD`, `${prefix}NM-2`];
    expect([...html.matchAll(/<tbody id="([^"]+)"/g)].map((m) => m[1])).toEqual(
      groups,
    );
    expect([...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1])).toEqual(
      groups.map((id) => `${id}-title`),
    );
    expect(
      [...html.matchAll(/<tr id="map-([^"]+)"/g)].map((m) => m[1]),
    ).toEqual([entries[0].id, entries[2].id, entries[1].id]);
  });
  it("links card titles to the same original-map destination without a duplicate action", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MapCardBand
          id="map-archive"
          slot="NM1"
          dataCategory="NM"
          title="Archive map"
          beatmapId={123}
          originalBeatmapId={456}
          setId={789}
          preferOriginal
          openLabel="View NM1: Archive map"
        />
      </NextIntlClientProvider>,
    );
    expect(html).toMatch(
      /<a class="map-open-button" href="https:\/\/osu.ppy.sh\/beatmaps\/456" target="_blank" rel="noopener noreferrer"/,
    );
    expect(
      html.match(/href="https:\/\/osu.ppy.sh\/beatmaps\/456"/g),
    ).toHaveLength(1);
    expect(html).toContain('href="osu://b/456"');
    expect(html).toContain(
      'href="https://assets.ppy.sh/beatmaps/789/covers/fullsize.jpg"',
    );
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(
      `src="/_next/image?url=${encodeURIComponent("https://assets.ppy.sh/beatmaps/789/covers/fullsize.jpg")}`,
    );
    expect(html).not.toContain("map-dialog");
  });

  it("uses responsive artwork for recovered cards and keeps the original preview URL", () => {
    const cover = "/archive/beatmaps/2314568/cover.jpg";
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MapCardBand
          id="map-recovered"
          slot="NM3"
          dataCategory="NM"
          title="Recovered map"
          beatmapId={2314568}
          setId={789}
          coverPath={cover}
          openLabel="View NM3: Recovered map"
        />
      </NextIntlClientProvider>,
    );

    const images = html.match(/<img\b[^>]*>/g)!;
    expect(images).toHaveLength(2);
    for (const image of images) {
      expect(image).toContain(`src="${cover}"`);
      expect(image).toContain('srcSet="/branding/responsive-artwork/');
    }
    expect(html).toContain(`href="${cover}"`);
    expect(html).not.toContain(`background-image:url(&quot;${cover}&quot;)`);
    expect(html).not.toContain("covers/fullsize.jpg");
  });

  it("enables modded difficulty by default on current and historical public mappools (#2153)", () => {
    const currentHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolBrowser slug="s11" pool={syntheticPublicPools[0]} />
      </NextIntlClientProvider>,
    );
    expect(currentHtml).toMatch(
      /Enable modded difficulty[\s\S]*?<input[^>]*role="switch"[^>]*checked=""/,
    );
    expect(currentHtml).toContain("average modded SR");
    expect(currentHtml).toContain("map-card-suggester");
    expect(currentHtml).toContain("Synthetic Suggester");

    const renderArchive = (manageCacheFor?: string) =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <ArchiveMappools
            manageCacheFor={manageCacheFor}
            previews={{
              12345: { assetsUrl: "/synthetic", beatmapMd5: null },
            }}
            pool={{
              id: "s10-gf",
              name: "Grand Finals",
              source: "synthetic",
              maps: [
                {
                  slot: "HD1",
                  beatmapId: 12345,
                  preferOriginal: false,
                  beatmapSetId: 67890,
                  title: "Archive Map",
                  artist: "Artist",
                  difficulty: "Insane",
                  mapper: "Mapper",
                  stars: 5.5,
                  bpm: 180,
                  drainSeconds: 180,
                  ar: 9,
                  od: 8,
                  cs: 4,
                  hp: 6,
                  source: "synthetic",
                },
              ],
            }}
            artworkSetIds={{}}
            stages={[{ id: "s10-gf", name: "Grand Finals", artwork: [] }]}
          />
        </NextIntlClientProvider>,
      );
    const archiveHtml = renderArchive();
    expect(archiveHtml).not.toContain("Server beatmap cache");
    expect(renderArchive("s10")).toContain(
      'aria-label="Server beatmap cache · HD1"',
    );
    const play = archiveHtml.match(
      /<button[^>]*aria-label="Auto preview · HD1"[^>]*>/,
    )?.[0];
    expect(play).toBeDefined();
    expect(play).not.toContain("disabled");
    expect(archiveHtml).toMatch(
      /Enable modded difficulty[\s\S]*?<input[^>]*role="switch"[^>]*checked=""/,
    );
  });
});

describe("map card review rating", () => {
  it("renders dual-theme stars with fractional opacity and a corner comment count badge", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReviewTrigger
          slot="NM1"
          summary={{ average: 2.5, count: 4 }}
          expanded={false}
          controls="review-panel"
          triggerId="review-trigger"
          onToggle={() => {}}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain("--review-rating-light:");
    expect(html).toContain("--review-rating-dark:");
    expect(html).toContain("map-card-review-stars");
    expect(html.match(/opacity:1/g)).toHaveLength(2);
    expect(html).toContain("opacity:0.6");
    expect(html.match(/opacity:0.2/g)).toHaveLength(2);
    expect(html.match(/★<\/span>/g)).toHaveLength(5);
    expect(html).toContain('class="mappool-review-count-badge"');
    expect(html).toContain(">4</span>");

    const cappedHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReviewTrigger
          slot="NM2"
          summary={{ average: 4.5, count: 120 }}
          expanded={true}
          controls="review-panel-2"
          triggerId="review-trigger-2"
          onToggle={() => {}}
        />
      </NextIntlClientProvider>,
    );
    expect(cappedHtml).toContain(">99+</span>");

    const emptyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReviewTrigger
          slot="NM3"
          expanded={false}
          controls="review-panel-3"
          triggerId="review-trigger-3"
          onToggle={() => {}}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyHtml).not.toContain("mappool-review-count-badge");
  });
});
