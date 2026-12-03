import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en";
import { MappoolView } from "../../src/components/mappool-view";
import { syntheticPublicPools } from "../fixtures/public-mappools";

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
        <MappoolView pool={pool} showCategoryLinks={false} />
      </NextIntlClientProvider>,
    );

    // Single unified mappool-sheet table with one thead and multiple mod tbody groups
    expect(html.match(/<table class="mappool-sheet">/g)).toHaveLength(1);
    expect(html.match(/<thead>/g)).toHaveLength(1);
    expect(html).toContain('data-category="NM"');
    expect(html).toContain('data-category="HD"');

    // Slim banner cover strip rendered per row
    expect(html).toContain("beatmap-cover");

    // Keep Max combo and HP out of both the table and its mobile details.
    expect(html).toContain(">CS</th>");
    expect(html).toContain(">AR</th>");
    expect(html).toContain(">OD</th>");
    expect(html).not.toContain(">Max combo<");
    expect(html).not.toContain("mappool-fm-note");
    expect(html).not.toContain(">HP</th>");
    expect(html).not.toContain("1482×");
  });
});
