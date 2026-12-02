import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { LiruGacha } from "../../src/components/liru-gacha";
import { LiruGalleryCatalog } from "../../src/components/liru-gallery-catalog";
import { WikiGallery } from "../../src/components/wiki-gallery";
import type { WikiGalleryFigure } from "../../src/lib/wiki-articles";

function makeFigures(count: number): WikiGalleryFigure[] {
  const rarities: WikiGalleryFigure["rarity"][] = ["UR", "SSR", "SR", "R"];
  return Array.from({ length: count }, (_, index) => ({
    src: `/mascot/liru/gallery/sample-${index + 1}.webp`,
    previewSrc: `/mascot/liru/gallery/sample-${index + 1}-640.webp`,
    width: 1024,
    height: 1536,
    rarity: rarities[index % rarities.length],
    caption: `Sample Outfit ${index + 1}`,
    alt: `Liru wears sample outfit ${index + 1}.`,
  }));
}

function render(node: React.ReactNode) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );
}

describe("Liru Gallery redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders LiruGacha with 3-step ritual progress and gold pity class", () => {
    const html = render(<LiruGacha figures={makeFigures(4)} />);
    expect(html).toContain('id="liru-daily-draw"');
    expect(html).toContain('class="liru-gacha-pity"');
    expect(html).toContain('aria-label="Daily draw progress"');
    expect(html).toContain("Daily check-in");
    expect(html).toContain("Draw 10 cards");
    expect(html).toContain("Saved to gallery");
    expect(html).toContain("Sign in with osu!");
  });

  it("renders WikiGallery header metadata while keeping a single preview trigger and shuffle button", () => {
    const html = render(
      <WikiGallery
        id="liru-card-showcase"
        title="Liru Card Showcase"
        figures={makeFigures(4)}
        initialIndex={1}
        showAnotherLabel="Show another look"
      />,
    );
    expect(html).toContain('id="liru-card-showcase"');
    expect(html).toContain("wiki-gallery-meta");
    expect(html).toContain("Sample Outfit 2");
    expect(html).toContain("#2 / 4");
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(1);
    expect(html).toContain("wiki-gallery-shuffle");
  });

  it("renders LiruGalleryCatalog with rarity filters, search input, and pagination", () => {
    const html = render(<LiruGalleryCatalog figures={makeFigures(20)} />);
    expect(html).toContain('id="liru-card-catalog"');
    expect(html).toContain("Full card catalog");
    expect(html).toContain("Showing 20 of 20 cards");
    expect(html).toContain('aria-label="Filter catalog by rarity"');
    expect(html).toContain('aria-label="Search Liru cards"');
    expect(html).toContain("All");
    expect(html).toContain("(20)");
    expect(html).toContain("Page 1 of 2");
    // Only 18 cards rendered on page 1
    expect(html.match(/aria-haspopup="dialog"/g)).toHaveLength(18);
  });
});
