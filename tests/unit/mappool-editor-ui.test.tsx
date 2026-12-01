import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { MappoolEditor } from "../../src/components/mappool-editor";
import type { MappoolWorkspace } from "../../src/lib/mappool-reads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const now = new Date("2026-11-20T00:00:00Z");

const baseData: MappoolWorkspace = {
  rounds: [
    {
      id: "r-gs",
      stage: "group",
      name: "Group Stage",
      position: 1,
      version: 1,
    },
  ],
  pools: [
    {
      id: "p-gs-1",
      roundId: "r-gs",
      name: "Group Stage",
      fmMode: "free_mod",
      fmRestrictions: "",
      version: 3,
      publishedAt: now,
      lockedAt: null,
      selectionLockedAt: null,
      showcaseAt: null,
      showcaseVodUrl: null,
      mappackUrl: null,
      updatedAt: now,
    },
    {
      id: "p-gs-2",
      roundId: "r-gs",
      name: "Group Stage B",
      fmMode: null,
      fmRestrictions: "",
      version: 1,
      publishedAt: null,
      lockedAt: null,
      selectionLockedAt: null,
      showcaseAt: null,
      showcaseVodUrl: null,
      mappackUrl: null,
      updatedAt: now,
    },
  ],
  entries: [
    {
      id: "e-nm1",
      poolId: "p-gs-1",
      beatmapId: 4821034,
      category: "NM",
      position: 1,
      replayCount: 0,
      beatmapCached: false,
      source: null,
      downloadMirror: null,
      metadataFetchedAt: now,
      metadata: {
        title: "Hoshizora no Ima",
        artist: "M2U",
        difficulty: "Luminous",
        mapper: "Sotarks",
        setId: 1001,
        mode: "osu",
        checksum: "a".repeat(32),
        stars: 5.72,
        bpm: 178,
        duration: 198,
        cs: 4,
        ar: 9.3,
        od: 8.5,
        hp: 6,
      },
    },
    {
      id: "e-hd1",
      poolId: "p-gs-1",
      beatmapId: 4412390,
      category: "HD",
      position: 1,
      replayCount: 0,
      beatmapCached: false,
      source: null,
      downloadMirror: null,
      metadataFetchedAt: now,
      metadata: {
        title: "Moonlight Nocturne",
        artist: "Feryquitous",
        difficulty: "Phantom",
        mapper: "Mir",
        setId: 1002,
        mode: "osu",
        checksum: "b".repeat(32),
        stars: 5.58,
        bpm: 152,
        duration: 209,
        cs: 4.2,
        ar: 9,
        od: 8.4,
        hp: 5.8,
      },
    },
  ],
};

describe("MappoolEditor redesigned admin mappools UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders unified context card, segmented stage & tool tabs, color-coded Mod pills, mod summary, and single-row slot badges", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor slug="s11" data={baseData} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("mappool-context-top");
    expect(html).toContain("mappool-pool-dot is-published");
    expect(html).toContain("mappool-tool-nav");
    expect(html).toContain("mappool-mod-bar");
    expect(html).toContain("NM 1 · HD 1");

    // Exact Mod tab labels preserved with empty markers for zero-count categories
    expect(html).toContain(">NM (1)</button>");
    expect(html).toContain(">HD (1)</button>");
    expect(html).toContain('data-empty="true"');
    expect(html).toContain(">HR (0)</button>");

    // Order toolbar & Mod-colored slot badges
    expect(html).toContain('data-dirty="false"');
    expect(html).toContain('class="mappool-slot-badge" data-category="NM">NM1<');
    expect(html).toContain('data-category="NM"');
    expect(html).toContain("Save order");
    expect(html).toContain("Reset order");
  });
});
