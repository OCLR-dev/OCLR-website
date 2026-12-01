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

  it("shows category totals in the Mod tabs and identifies each map by its slot", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor slug="s11" data={baseData} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("mappool-context-top");
    expect(html).toContain("mappool-context-divider");
    expect(html).toContain("mappool-pool-dot is-published");
    expect(html).toContain("mappool-pool-count");
    expect(html).toContain("mappool-pool-submeta");
    expect(html).toContain("NM 1 · HD 1");
    expect(html).toContain("mappool-resource-actions");
    expect(html).toContain("mappool-publish-actions");
    expect(html).toContain("mappool-tool-nav");
    expect(html).toContain("mappool-mod-bar");

    // Exact Mod tab labels preserved with empty markers for zero-count categories
    expect(html).toContain(">NM (1)</button>");
    expect(html).toContain(">HD (1)</button>");
    expect(html).toContain('data-empty="true"');
    expect(html).toContain(">HR (0)</button>");

    // Two-tier order rail structure and Mod-colored slot badges
    expect(html).toContain("mappool-order-primary");
    expect(html).toContain("mappool-order-stepper");
    expect(html).toContain(
      'class="mappool-slot-badge" data-category="NM">NM1<',
    );
    expect(html).toContain('data-category="NM"');

    // Scoped BeatmapDetails telemetry hooks retain exact base star rating copy
    expect(html).toContain("beatmap-stat-stars");
    expect(html).toContain("5.72</strong>  ★ base");
    expect(html).toContain("beatmap-bid");
    expect(html).toContain("mappool-studio-card");
    expect(html).toContain("mappool-batch-dock");
    expect(html).toContain("mappool-settings-card");
  });

  it("marks configured resource links and cached/replay states via styling hooks", () => {
    const withMedia: MappoolWorkspace = {
      ...baseData,
      pools: [
        {
          ...baseData.pools[0],
          showcaseVodUrl: "https://example.test/vod",
          mappackUrl: null,
        },
        baseData.pools[1],
      ],
      entries: [
        {
          ...baseData.entries[0],
          replayCount: 2,
          beatmapCached: true,
        },
        baseData.entries[1],
      ],
    };

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={withMedia}
          canPlayReplays
          canManageReplays
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("mappool-resource-btn is-configured");
    expect(html).toContain('data-has-replays="true"');
    expect(html).toContain('data-cached="true"');
  });
});
