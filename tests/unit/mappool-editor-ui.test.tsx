import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import zhHant from "../../messages/zh-Hant";
import { EntryForm, MappoolEditor } from "../../src/components/mappool-editor";
import { CompactBeatmapPreviewCard } from "../../src/components/beatmap-preview";
import {
  DraftMappoolDiscussion,
  slotBackupDifficulty,
} from "../../src/components/draft-mappool-discussion";
import { BidPreviewPopover } from "../../src/components/comment-bid-preview";
import {
  buildCategorySlots,
  normalizePlannedSlotCounts,
  parseBackupBeatmapId,
  plannedSlotCount,
  slotDiscussionKey,
  totalPlannedSlotCount,
} from "../../src/lib/mappool-model";
import { MappoolBeatmapCache } from "../../src/components/mappool-beatmap-cache";
import {
  formatReplayMapLabel,
  MappoolReplayDialog,
} from "../../src/components/mappool-replay-dialog";
import { MappoolReplayPlayer } from "../../src/components/mappool-replay-player";
import { MappoolReplays } from "../../src/components/mappool-replays";
import {
  MappoolWorkbenchImport,
  buildPoolBackupSlots,
  buildWorkbenchBackupImportPlan,
  buildWorkbenchImportPlan,
  filterWorkbenchCandidates,
} from "../../src/components/mappool-workbench-import";
import { resolveMappoolEntrySkillsets } from "../../src/lib/mappool-entry-skillsets";
import type { MappoolWorkspace } from "../../src/lib/mappool-reads";
import type { SelectionWorkspace } from "../../src/lib/mappool-workbench-reads";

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
        maxCombo: 1275,
        attributes: {
          configuration: "NM",
          mods: [],
          ruleset: "osu",
          stars: 5.72,
          maxCombo: 1275,
          values: { aim_difficulty: 3.43, speed_difficulty: 2.549 },
          fetchedAt: now.toISOString(),
        },
      },
    },
    {
      id: "e-hd1",
      poolId: "p-gs-1",
      beatmapId: 4412390,
      category: "HD",
      position: 3,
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

  it("opens on all mods and identifies each map by its slot", () => {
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
    expect(html).not.toContain("Public changes appear on Save.");
    expect(html).toContain("mappool-resource-actions");
    expect(html).toContain("mappool-publish-actions");
    expect(html).toContain("mappool-tool-nav");
    expect(html).toContain("mappool-mod-bar");

    expect(html).toMatch(
      /<button[^>]*aria-selected="true"[^>]*>All mods \(2\)<\/button>/,
    );
    expect(html).toMatch(/<h4[^>]*data-category="NM">NM · 1<\/h4>/);
    expect(html).toMatch(/<h4[^>]*data-category="HD">HD · 1<\/h4>/);
    expect(html).toContain(">NM (1)</button>");
    expect(html).toContain(">HD (1)</button>");
    expect(html).toContain('data-empty="true"');
    expect(html).toContain(">HR (0)</button>");

    // Two-zone slot card with drag handle, solid Mod slot badge, and no legacy stepper
    expect(html).toContain("mappool-slot-main");

    expect(html).toContain("mappool-order-primary");
    expect(html).not.toContain("mappool-order-stepper");
    expect(html).not.toContain('aria-label="Position for ');
    expect(html).not.toContain('aria-label="Move NM1 up"');
    expect(html).not.toContain('aria-label="Move NM1 down"');
    expect(html).toContain(
      'class="mappool-slot-badge" data-category="NM">NM1<',
    );
    expect(html).toContain('data-category="NM"');

    // Uniform Mod-tinted stat tiles + timing pills + copyable BID pill
    expect(html).toContain('aria-label="Beatmap stats"');
    expect(html).toContain('data-stat-tone="NM"');
    expect(html).toContain(">5.72</span>");
    expect(html).toContain(">178</strong>");
    expect(html).toContain(">3:18</strong>");
    expect(html).toContain("1275×");
    expect(html).not.toContain("Official ruleset attributes");
    expect(html).not.toContain('class="mappool-calc-chip">NM<');
    expect(html).toContain("mappool-bid-pill");
    expect(html).toContain("mappool-studio-card");
    expect(html).toContain("mappool-batch-dock");
    expect(html).not.toContain(">Pool settings</button>");
    expect(html).not.toContain("mappool-settings-card");
  });

  it("renders FM cards without repeating the pool mode beside their covers", () => {
    const data: MappoolWorkspace = {
      ...baseData,
      entries: [{ ...baseData.entries[0], category: "FM" }],
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor slug="s11" data={data} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain(
      'class="mappool-slot-badge" data-category="FM">FM1<',
    );
    expect(html).not.toContain('class="mappool-calc-chip">Free Mod<');
  });

  it("renders separate Slot and Map comment sections in the right tray when staff have discussion access", () => {
    const draftData: MappoolWorkspace = {
      ...baseData,
      pools: [baseData.pools[1]],
      entries: [
        {
          ...baseData.entries[0],
          poolId: "p-gs-2",
        },
        {
          ...baseData.entries[0],
          id: "e-fm1",
          poolId: "p-gs-2",
          category: "FM",
          position: 1,
        },
      ],
    };
    const draftHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={draftData}
          slotDiscussion={{
            viewerId: 1001,
            writable: true,
            counts: {
              "p-gs-2:NM:1": 3,
              "p-gs-2:FM:1": 1,
            },
            recent: {
              "p-gs-2:NM:1": [
                {
                  id: "s-nm1",
                  authorId: 1003,
                  authorName: "PoolerA",
                  body: "NM1 should stay around 5.7 stars.",
                  createdAt: now,
                },
              ],
              "p-gs-2:FM:1": [
                {
                  id: "s-fm1",
                  authorId: 1004,
                  authorName: "PoolerB",
                  body: "FM1 needs comfortable HR readability.",
                  createdAt: now,
                },
              ],
            },
          }}
          draftDiscussion={{
            viewerId: 1001,
            writable: true,
            counts: { 4821034: 2 },
            recent: {
              4821034: [
                {
                  id: "c-1",
                  authorId: 1002,
                  authorName: "Sayuka",
                  body: "Great rhythm control pick for NM1.",
                  createdAt: now,
                },
              ],
            },
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(draftHtml).toContain('data-tray="discussion"');
    expect(draftHtml).toContain('data-dual-scope="true"');
    expect(draftHtml).toContain('data-comment-scope="slot"');
    expect(draftHtml).toContain('data-comment-scope="map"');
    expect(draftHtml).toContain("Slot comments (3)");
    expect(draftHtml).toContain("Slot comments (1)");
    expect(draftHtml).toContain("NM1 should stay around 5.7 stars.");
    expect(draftHtml).toContain("FM1 needs comfortable HR readability.");
    expect(draftHtml).toContain("Map comments (2)");
    expect(draftHtml).toContain("Sayuka");
    expect(draftHtml).toContain("Great rhythm control pick for NM1.");
    expect(draftHtml).toContain('aria-label="Add slot comment"');
    expect(draftHtml).toContain('aria-label="Add map comment"');

    const readOnlyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={draftData}
          slotDiscussion={{
            viewerId: 1001,
            writable: false,
            counts: { "p-gs-2:NM:1": 1 },
          }}
          draftDiscussion={{
            viewerId: 1001,
            writable: false,
            counts: { 4821034: 2 },
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(readOnlyHtml).toContain("Slot comments (1)");
    expect(readOnlyHtml).toContain("Map comments (2)");
    expect(readOnlyHtml).not.toContain('aria-label="Add slot comment"');
    expect(readOnlyHtml).not.toContain('aria-label="Add map comment"');
  });

  it("renders Slot and Map scope tabs and context notes inside the discussion drawer", () => {
    const slotTabHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <DraftMappoolDiscussion
          id="drawer-test"
          slug="s11"
          pool={baseData.pools[0]}
          entry={baseData.entries[0]}
          entries={baseData.entries}
          activeTab="slot"
          onTabChange={vi.fn()}
          slotAccess={{ viewerId: 1001, writable: true, counts: {} }}
          mapAccess={{ viewerId: 1001, writable: true, counts: {} }}
          slotDraft=""
          mapDraft=""
          slotCount={3}
          mapCount={2}
          onSlotDraftChange={vi.fn()}
          onMapDraftChange={vi.fn()}
          onSlotCommentsChange={vi.fn()}
          onMapCommentsChange={vi.fn()}
          onClose={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(slotTabHtml).toContain('role="tablist" aria-label="Comment scope"');
    expect(slotTabHtml).toContain(
      'role="tab" aria-selected="true" tabindex="0"',
    );
    expect(slotTabHtml).toContain("Slot comments");
    expect(slotTabHtml).toContain("Map comments");
    expect(slotTabHtml).toContain(
      "Scoped to Group Stage · NM1. Stays with this slot when the beatmap changes.",
    );

    const mapTabHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <DraftMappoolDiscussion
          id="drawer-test"
          slug="s11"
          pool={baseData.pools[0]}
          entry={baseData.entries[0]}
          entries={baseData.entries}
          activeTab="map"
          onTabChange={vi.fn()}
          slotAccess={{ viewerId: 1001, writable: true, counts: {} }}
          mapAccess={{ viewerId: 1001, writable: true, counts: {} }}
          slotDraft=""
          mapDraft=""
          slotCount={3}
          mapCount={2}
          onSlotDraftChange={vi.fn()}
          onMapDraftChange={vi.fn()}
          onSlotCommentsChange={vi.fn()}
          onMapCommentsChange={vi.fn()}
          onClose={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(mapTabHtml).toContain(
      "Scoped to BID 4821034 in this edition. Shared across slots and workbench.",
    );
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
    expect(html).not.toContain("mappool-slot-tray");
    expect(html).not.toContain("mappool-media-tray-card");
    expect(html).toContain(">From workbench</button>");
    expect(html).toContain("mappool-workbench-import");
  });

  it("renders redesigned EntryForm with flush attribute group and aligned footer actions", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <EntryForm
          change={{ url: "/api/admin/tournaments/s11/mappools" }}
          pool={baseData.pools[0]}
          category="NM"
          entry={baseData.entries[0]}
          entries={baseData.entries}
          onCancel={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("mappool-entry-advanced");
    expect(html).toContain('<details class="mappool-entry-advanced" open=""');
    expect(html).toContain("mappool-entry-checking");
    expect(html).not.toContain("mappool-preview-shell");
    expect(html).toContain("mappool-attr-field");
    expect(html).toContain("Official mod attributes");
    expect(html).toContain("Difficulty calculation mods");
    expect(html).toContain("Download mirror (optional)");
    expect(html).toContain("mappool-form-footer-actions");
    expect(html).toContain(">Cancel</button>");
    expect(html).toContain(">Save map slot</button>");

    const addHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <EntryForm
          change={{ url: "/api/admin/tournaments/s11/mappools" }}
          pool={baseData.pools[0]}
          category="NM"
          entries={baseData.entries}
          onCancel={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(addHtml).toContain('<details class="mappool-entry-advanced">');
    expect(addHtml).toContain("Advanced options");
    expect(addHtml).toContain("Calc mods");
    expect(addHtml).toContain("No mirror");
    expect(addHtml).toContain(">Add beatmap</button>");
  });

  it("renders CompactBeatmapPreviewCard with unified stats, corner refresh button, and no duplicate NM blocks", () => {
    const fetchedAt = "2026-12-14T04:51:38.000Z";
    const nmHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CompactBeatmapPreviewCard
          snapshot={{
            beatmapId: 6057477,
            fetchedAt,
            fingerprint: "f".repeat(64),
            metadata: {
              setId: 2670085,
              title: "Chururira Chururira Daddadda!",
              artist: "Kaga Sumire",
              difficulty: "DADADADA",
              mapper: "Uruha Migaki",
              stars: 6.35,
              bpm: 220,
              duration: 191,
              ar: 9.5,
              od: 9,
              cs: 4,
              hp: 5,
              attributes: {
                configuration: "NM",
                mods: [],
                ruleset: "osu",
                stars: 6.35,
                maxCombo: 0,
                values: {},
                fetchedAt,
              },
            },
          }}
          onRefresh={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(nmHtml).toContain('aria-label="Refresh preview"');
    expect(nmHtml).toContain("mappool-preview-refresh");
    expect(nmHtml).toContain("6.35");
    expect(nmHtml).toContain("official adjusted");
    expect(nmHtml).not.toContain("★ base");
    expect(nmHtml).not.toContain("max combo");
    expect(nmHtml).not.toContain("0x");
    expect(nmHtml).not.toContain("info-note");
    expect(nmHtml).toContain("Official osu! API");
    expect(nmHtml).toContain("2670085");
    expect(nmHtml).toContain(`dateTime="${fetchedAt}"`);

    const dtHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CompactBeatmapPreviewCard
          snapshot={{
            beatmapId: 123,
            fetchedAt,
            fingerprint: "d".repeat(64),
            metadata: {
              setId: 42,
              title: "Speed Test",
              artist: "Composer",
              difficulty: "Insane",
              mapper: "Mapper",
              stars: 5.1,
              bpm: 180,
              duration: 150,
              ar: 9,
              od: 8,
              cs: 4,
              hp: 5,
              attributes: {
                configuration: "DT",
                mods: ["DT"],
                ruleset: "osu",
                stars: 6.75,
                maxCombo: 1024,
                values: {},
                fetchedAt,
              },
            },
          }}
          onRefresh={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(dtHtml).toContain('data-mod="DT"');
    expect(dtHtml).toContain('data-boosted="true"');
    expect(dtHtml).toContain("6.75");
    expect(dtHtml).toContain("(5.1 ★)");
    expect(dtHtml).toContain("270");
    expect(dtHtml).toContain("1024x");
  });

  it("filters workbench candidates by Mod and Stage and plans sequential slot imports", () => {
    const candidates: SelectionWorkspace["candidates"] = [
      {
        id: "cand-existing",
        beatmapId: 4821034,
        category: "NM",
        roundIds: ["r-gs"],
        skillsetTags: ["jump"],
        skillsetVersion: 1,
        metadata: baseData.entries[0].metadata,
        metadataFetchedAt: now,
        authorId: 1001,
        authorName: "Admin",
        createdAt: now,
        commentCount: 2,
      },
      {
        id: "cand-nm",
        beatmapId: 5000001,
        category: "NM",
        roundIds: ["r-gs"],
        skillsetTags: ["stream"],
        skillsetVersion: 1,
        metadata: {
          ...baseData.entries[0].metadata,
          title: "Stream Marathon",
          difficulty: "Chronicle",
        },
        metadataFetchedAt: now,
        authorId: 1001,
        authorName: "Admin",
        createdAt: now,
        commentCount: 0,
      },
      {
        id: "cand-fm",
        beatmapId: 5000002,
        category: "FM",
        roundIds: ["r-gs", "r-sf"],
        skillsetTags: ["tech"],
        skillsetVersion: 1,
        metadata: {
          ...baseData.entries[0].metadata,
          title: "KARMANATIONS",
          difficulty: "ReBirth",
        },
        metadataFetchedAt: now,
        authorId: 1002,
        authorName: "Mappooler",
        createdAt: now,
        commentCount: 1,
      },
      {
        id: "cand-unassigned",
        beatmapId: 5000003,
        category: "unassigned",
        roundIds: [],
        skillsetTags: [],
        skillsetVersion: 1,
        metadata: {
          ...baseData.entries[0].metadata,
          title: "Unassigned Pick",
          difficulty: "Insane",
        },
        metadataFetchedAt: now,
        authorId: 1002,
        authorName: "Mappooler",
        createdAt: now,
        commentCount: 0,
      },
    ];
    const existingBeatmaps = new Map<number, string>([[4821034, "NM1"]]);

    const gsAll = filterWorkbenchCandidates(candidates, {
      mod: "all",
      stageFilter: "r-gs",
      search: "",
      hideExisting: true,
      existingBeatmaps,
    });
    expect(gsAll.visible.map((c) => c.id)).toEqual(["cand-nm", "cand-fm"]);
    expect(gsAll.counts.NM).toBe(1);
    expect(gsAll.counts.FM).toBe(1);

    const gsFm = filterWorkbenchCandidates(candidates, {
      mod: "FM",
      stageFilter: "r-gs",
      search: "karma",
      hideExisting: true,
      existingBeatmaps,
    });
    expect(gsFm.visible.map((c) => c.id)).toEqual(["cand-fm"]);

    const noStage = filterWorkbenchCandidates(candidates, {
      mod: "all",
      stageFilter: "none",
      search: "",
      hideExisting: true,
      existingBeatmaps,
    });
    expect(noStage.visible.map((c) => c.id)).toEqual(["cand-unassigned"]);

    const planWithFm = buildWorkbenchImportPlan(
      ["cand-nm", "cand-fm", "cand-unassigned"],
      candidates,
      baseData.entries,
      { "cand-unassigned": "HD" },
    );
    expect(planWithFm.text).toBe("NM2 5000001\nFM1 5000002\nHD4 5000003");
  });

  it("renders redesigned replay upload, replay player, and beatmap cache dialogs", () => {
    const replaysHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReplays
          slug="s11"
          pool={baseData.pools[0]}
          entry={baseData.entries[0]}
          canManage
          canPlay
          canManageCache
        />
      </NextIntlClientProvider>,
    );
    expect(replaysHtml).toContain("replay-dialog-title-wrap");
    expect(replaysHtml).toContain("replay-meta-pill");
    expect(replaysHtml).toContain("replay-upload-grid");
    expect(replaysHtml).toContain("mappool-cache-body");

    const previewHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReplays
          slug="s11"
          pool={baseData.pools[0]}
          entry={{ ...baseData.entries[0], beatmapCached: true }}
          canManage
          canPlay
          onOpenPlayback={vi.fn()}
        />
        <MappoolReplayPlayer
          previewSlot="FM2"
          assetsUrl="/api/replays/auto/playback"
          beatmapMd5={"a".repeat(32)}
          filename="Synthetic map"
        />
      </NextIntlClientProvider>,
    );
    expect(previewHtml).toMatch(/<button [^>]*title="Auto preview"[^>]*>/);
    expect(previewHtml).toContain('aria-label="Play preview"');
    expect(previewHtml).toContain("Auto preview · NM");
    expect(previewHtml).not.toContain("Replayer");

    const playerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReplayDialog
          id="replay-test"
          slot="NM1"
          map="Hoshizora no Ima · Luminous"
          onClose={vi.fn()}
        >
          <MappoolReplayPlayer
            replayUrl="/api/replays/1"
            beatmapMd5={"a".repeat(32)}
            filename="Player - Map [Diff].osr"
          />
        </MappoolReplayDialog>
      </NextIntlClientProvider>,
    );
    expect(playerHtml).toContain('data-category="NM"');
    expect(playerHtml).toContain("Replay player for NM1");
    expect(playerHtml).toContain("Player - Map [Diff].osr");
    expect(playerHtml).not.toContain("Replayer");
    expect(playerHtml).not.toContain(
      "Click stage or play button to load and play",
    );
    expect(playerHtml).toContain("50%");
    expect(playerHtml).toContain('aria-label="Back 5 seconds"');
    expect(playerHtml).toContain('aria-label="Forward 5 seconds"');
    expect(playerHtml).toContain('aria-label="Mute"');
    expect(playerHtml).toContain('aria-label="Playback speed"');
    expect(playerHtml).toContain('aria-label="Playback settings"');
    expect(playerHtml).toContain('aria-label="Enter fullscreen"');

    const historicalAutoHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReplayDialog
          id="replay-archive-dt"
          slot="DT1"
          map={formatReplayMapLabel(
            "Toyama Nao - Gunjou Infinity [dahkjdas' Extra]",
            "",
          )}
          autoPreview
          onClose={vi.fn()}
        >
          <MappoolReplayPlayer
            previewSlot="DT1"
            assetsUrl="/api/archive/1"
            beatmapMd5={"b".repeat(32)}
            filename="Toyama Nao - Gunjou Infinity [dahkjdas' Extra]"
          />
        </MappoolReplayDialog>
      </NextIntlClientProvider>,
    );
    expect(historicalAutoHtml).toContain("DT 1.5×");
    expect(historicalAutoHtml).not.toContain("Extra] ·");
    expect(formatReplayMapLabel("Title", "Diff")).toBe("Title · Diff");
    expect(formatReplayMapLabel("Title [Diff]", "")).toBe("Title [Diff]");

    const namedPlayerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReplayDialog
          id="replay-named"
          slot="NM2"
          map="Hoshizora no Ima · Luminous"
          replayer="  ReplayerNick  "
          onClose={vi.fn()}
        >
          <div>Stage</div>
        </MappoolReplayDialog>
      </NextIntlClientProvider>,
    );
    expect(namedPlayerHtml).toContain("Replayer");
    expect(namedPlayerHtml).toContain(">ReplayerNick<");

    const blankReplayerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolReplayDialog
          id="replay-blank"
          slot="NM2"
          map="Hoshizora no Ima · Luminous"
          replayer="   "
          onClose={vi.fn()}
        >
          <div>Stage</div>
        </MappoolReplayDialog>
      </NextIntlClientProvider>,
    );
    expect(blankReplayerHtml).not.toContain("Replayer");

    const cacheHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolBeatmapCache
          url="/api/cache/1"
          version={1}
          officialUrl="https://osu.ppy.sh/beatmaps/4821034"
          disabled={false}
          onSavingChange={vi.fn()}
          onStatus={vi.fn()}
          onChanged={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(cacheHtml).toContain("mappool-cache-status");
    expect(cacheHtml).toContain("Checking beatmap cache…");
    expect(cacheHtml).toContain("Publishing the pool makes the cached OSZ");

    const historicalCacheHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolBeatmapCache
          historical
          url="/api/cache/archive/1"
          version={0}
          officialUrl={null}
          disabled={false}
          onSavingChange={vi.fn()}
          onChanged={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(historicalCacheHtml).toContain("mappool-cache-status");
    expect(historicalCacheHtml).not.toContain(
      "Visitors can download the entire OSZ",
    );
    expect(historicalCacheHtml).not.toContain(
      "Publishing the pool makes the cached OSZ",
    );
  });

  it("normalizes planned slot counts, builds interleaved placeholder slots, and parses backup BIDs (#2163, #2164)", () => {
    expect(
      normalizePlannedSlotCounts({ NM: 6, HD: 0, TB: 1, HR: -2, DT: 150 }),
    ).toEqual({ NM: 6, DT: 99, TB: 1 });
    expect(plannedSlotCount({ NM: 6 }, "NM")).toBe(6);
    expect(plannedSlotCount({ NM: 6 }, "HD")).toBe(0);
    expect(totalPlannedSlotCount({ NM: 6, HD: 3, TB: 1 })).toBe(10);

    const slots = buildCategorySlots(
      [
        { id: "e1", category: "NM" as const, position: 1 },
        { id: "e4", category: "NM" as const, position: 4 },
      ],
      "NM",
      6,
    );
    expect(slots.map((s) => `${s.kind}:${s.category}${s.position}`)).toEqual([
      "filled:NM1",
      "placeholder:NM2",
      "placeholder:NM3",
      "filled:NM4",
      "placeholder:NM5",
      "placeholder:NM6",
    ]);

    expect(parseBackupBeatmapId("#4512389")).toBe(4512389);
    expect(parseBackupBeatmapId("4512389")).toBe(4512389);
    expect(
      parseBackupBeatmapId("https://osu.ppy.sh/beatmaps/4512389"),
    ).toBe(4512389);
    expect(parseBackupBeatmapId("not-a-bid")).toBeNull();
  });

  it("renders planned gray placeholder slots, empty-slot comments, and backup triggers (#2163, #2164)", () => {
    const plannedData: MappoolWorkspace = {
      ...baseData,
      pools: [
        {
          ...baseData.pools[0],
          publishedAt: null,
          plannedSlotCounts: { NM: 3, TB: 1 },
        },
        baseData.pools[1],
      ],
    };
    const nm1Key = slotDiscussionKey("p-gs-1", "NM", 1);
    const nm2Key = slotDiscussionKey("p-gs-1", "NM", 2);
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={plannedData}
          slotDiscussion={{
            viewerId: 1,
            writable: true,
            counts: { [nm2Key]: 2 },
            recent: {
              [nm2Key]: [
                {
                  id: "c-nm2",
                  authorId: 2,
                  authorName: "Liru",
                  body: "Try #4601120 for NM2",
                  createdAt: now,
                },
              ],
            },
          }}
          draftDiscussion={{
            viewerId: 1,
            writable: true,
            counts: {},
          }}
          slotBackups={{
            writable: true,
            beatmapIds: {
              [nm1Key]: [4512389],
              [nm2Key]: [4601120],
            },
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("Plan slot sizes");
    expect(html).toContain("All mods (2/4)");
    expect(html).toContain("NM (1/3)");
    expect(html).toContain("TB (0/1)");
    expect(html).toContain('data-placeholder-slot="NM2"');
    expect(html).toContain('data-placeholder-slot="NM3"');
    expect(html).toContain('data-placeholder-slot="TB"');
    expect(html).toContain("Pending beatmap");
    expect(html).toContain("Add beatmap to NM2");
    expect(html).toContain("Slot comments (2)");
    expect(html).toContain("Try #4601120 for NM2");
    expect(html).toContain("Map comments appear once a beatmap is added.");
    expect(html).toContain("Backups (1)");
    expect(html).toContain("mappool-backup-split");
    expect(html).not.toContain("mappool-backup-chip");
    expect(html).toContain('aria-label="Add backup BID to NM2"');
  });

  it("renders empty-slot discussion drawer with 3 tabs, direct backup BID adder, and #BID backup popover states (#2163, #2164)", () => {
    const emptyDrawerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <DraftMappoolDiscussion
          id="empty-slot-drawer"
          slug="s11"
          pool={{ ...baseData.pools[0], publishedAt: null }}
          entry={null}
          slot={{ category: "NM", position: 2 }}
          entries={baseData.entries}
          activeTab="backup"
          onTabChange={vi.fn()}
          slotAccess={{ viewerId: 1, writable: true, counts: {} }}
          mapAccess={{ viewerId: 1, writable: true, counts: {} }}
          backupAccess={{ writable: true, beatmapIds: {} }}
          slotDraft=""
          mapDraft=""
          slotCount={1}
          mapCount={0}
          onSlotDraftChange={vi.fn()}
          onMapDraftChange={vi.fn()}
          onSlotCommentsChange={vi.fn()}
          onMapCommentsChange={vi.fn()}
          onFillSlot={vi.fn()}
          onClose={vi.fn()}
        />
      </NextIntlClientProvider>,
    );

    expect(emptyDrawerHtml).toContain("Pending beatmap");
    expect(emptyDrawerHtml).toContain("No official beatmap selected yet.");
    expect(emptyDrawerHtml).toContain("drawerPendingSummary");
    expect(emptyDrawerHtml).toContain("drawerPendingInfo");
    expect(emptyDrawerHtml).toContain('aria-label="Fill NM2"');
    expect(emptyDrawerHtml).toContain(">＋</span><span>Fill</span>");
    expect(emptyDrawerHtml).toContain("Slot comments");
    expect(emptyDrawerHtml).toContain("Backups");
    expect(emptyDrawerHtml).toContain("Map comments");
    expect(emptyDrawerHtml).toContain("Add backup BID to NM2");
    expect(emptyDrawerHtml).toContain("Add to NM2 backups");
    expect(emptyDrawerHtml).toContain(
      "Scoped to Group Stage · NM2. Backups are stored separately from official maps.",
    );
    expect(emptyDrawerHtml).toContain(
      "Stored separately from the official map. Adding a backup will not replace or publish this slot.",
    );

    const zhHantEmptyDrawerHtml = renderToStaticMarkup(
      <NextIntlClientProvider
        locale="zh-Hant"
        messages={zhHant}
        timeZone="Asia/Taipei"
      >
        <DraftMappoolDiscussion
          id="empty-slot-drawer-zh-hant"
          slug="s11"
          pool={{ ...baseData.pools[0], publishedAt: null }}
          entry={null}
          slot={{ category: "NM", position: 6 }}
          entries={baseData.entries}
          activeTab="slot"
          onTabChange={vi.fn()}
          slotAccess={{ viewerId: 1, writable: true, counts: {} }}
          mapAccess={{ viewerId: 1, writable: true, counts: {} }}
          backupAccess={{ writable: true, beatmapIds: {} }}
          slotDraft=""
          mapDraft=""
          slotCount={0}
          mapCount={0}
          onSlotDraftChange={vi.fn()}
          onMapDraftChange={vi.fn()}
          onSlotCommentsChange={vi.fn()}
          onMapCommentsChange={vi.fn()}
          onFillSlot={vi.fn()}
          onClose={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(zhHantEmptyDrawerHtml).toContain('aria-label="填入 NM6"');
    expect(zhHantEmptyDrawerHtml).toContain(">＋</span><span>填入</span>");

    const readyPopoverHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BidPreviewPopover
          anchor={{} as HTMLElement}
          writable={false}
          onClose={vi.fn()}
          state={{
            status: "ready",
            data: {
              beatmapId: 4601120,
              metadata: baseData.entries[0].metadata,
              context: { kind: "external" },
            },
          }}
          slotBackupAction={{
            slotLabel: "NM2",
            isEmptySlot: true,
            writable: true,
            alreadyInBackup: false,
            busy: false,
            status: "idle",
            backupCount: 0,
            onAdd: vi.fn(),
            onViewBackups: vi.fn(),
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(readyPopoverHtml).toContain("Target slot: NM2 (pending)");
    expect(readyPopoverHtml).toContain("Add to NM2 backups");

    const dupPopoverHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <BidPreviewPopover
          anchor={{} as HTMLElement}
          writable={false}
          onClose={vi.fn()}
          state={{
            status: "ready",
            data: {
              beatmapId: 4601120,
              metadata: baseData.entries[0].metadata,
              context: { kind: "external" },
            },
          }}
          slotBackupAction={{
            slotLabel: "NM2",
            writable: true,
            alreadyInBackup: true,
            busy: false,
            status: "duplicate",
            backupCount: 2,
            onAdd: vi.fn(),
            onViewBackups: vi.fn(),
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(dupPopoverHtml).toContain("Already in NM2 backups");
    expect(dupPopoverHtml).toContain("BID #4601120 is already in NM2 backups.");
    expect(dupPopoverHtml).toContain("View NM2 backups (2)");
  });

  it("renders unified pool settings and slot planner cards with progress indicators", () => {
    const draftData: MappoolWorkspace = {
      ...baseData,
      pools: [
        {
          ...baseData.pools[1],
          plannedSlotCounts: { NM: 1, HD: 3 },
        },
      ],
      entries: [
        {
          ...baseData.entries[0],
          poolId: "p-gs-2",
          category: "NM",
          position: 1,
        },
      ],
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor slug="s11" data={draftData} />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('class="mappool-settings-head"');
    expect(html).toContain('class="mappool-sr-unit"');
    expect(html).toContain('class="mappool-capacity-progress"');
    expect(html).toContain('data-state="done">1/1 ✓<');
    expect(html).toContain('data-state="pending">Pending 3<');
    expect(html).toContain('data-state="idle">Not set<');
    expect(html).not.toContain("<h3>Pool settings</h3>");
  });

  it("renders a Danger zone for draft pools with removal summary and irreversible warning", () => {
    const draftData: MappoolWorkspace = {
      ...baseData,
      pools: [
        {
          ...baseData.pools[1],
          name: "Quarterfinals Draft",
          plannedSlotCounts: { NM: 4, HD: 2 },
        },
      ],
      entries: [
        {
          ...baseData.entries[0],
          poolId: "p-gs-2",
          category: "NM",
          position: 1,
        },
      ],
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={draftData}
          slotDiscussion={{
            viewerId: 1001,
            writable: true,
            counts: { "p-gs-2:NM:1": 3 },
            recent: {},
          }}
          slotBackups={{
            writable: true,
            beatmapIds: { "p-gs-2:NM:1": [4412390, 4821034] },
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('class="mappool-danger-card"');
    expect(html).toContain("Danger zone");
    expect(html).toContain("destructive-action mappool-danger-btn");
    expect(html).toContain('data-tone="danger"');
    expect(html).toContain("Delete draft mappool “Quarterfinals Draft”?");
    expect(html).toContain("This cannot be undone.");
    expect(html).toContain("1 maps in this draft mappool");
    expect(html).toContain(
      "Pool settings, planned slot counts (6), and saved mappack link",
    );
    expect(html).toContain("3 slot comments in this pool");
    expect(html).toContain("2 slot backup maps in this pool");
    expect(html).toContain(
      "Preserved: Round “Group Stage”, selection workbench candidates, and audit history.",
    );

    const emptyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={{ ...draftData, entries: [] }}
        />
      </NextIntlClientProvider>,
    );
    expect(emptyHtml).toContain("Empty draft mappool (0 maps)");

    const zhHantHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="zh-Hant" messages={zhHant} timeZone="UTC">
        <MappoolEditor slug="s11" data={draftData} />
      </NextIntlClientProvider>,
    );
    expect(zhHantHtml).toContain("危險操作區");
    expect(zhHantHtml).toContain("刪除草稿圖池");
    expect(zhHantHtml).toContain("刪除後無法復原");
  });

  it("hides the Danger zone for read-only, published, or locked pools and warns on replay attachments", () => {
    const draftData: MappoolWorkspace = {
      ...baseData,
      pools: [baseData.pools[1]],
      entries: [],
    };
    const readOnlyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor slug="s11" data={draftData} readOnlyMaps />
      </NextIntlClientProvider>,
    );
    expect(readOnlyHtml).not.toContain("mappool-danger-card");
    expect(readOnlyHtml).not.toContain("Delete draft mappool");

    const publishedHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={{ ...baseData, pools: [baseData.pools[0]] }}
        />
      </NextIntlClientProvider>,
    );
    expect(publishedHtml).not.toContain("mappool-danger-card");

    const lockedHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={{
            ...draftData,
            pools: [{ ...baseData.pools[1], selectionLockedAt: now }],
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(lockedHtml).not.toContain("mappool-danger-card");

    const replayBlockedHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={{
            ...draftData,
            entries: [
              {
                ...baseData.entries[0],
                poolId: "p-gs-2",
                replayCount: 2,
              },
            ],
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(replayBlockedHtml).toContain(
      "Remove replay attachments from this draft mappool before deleting it.",
    );
  });

  it("renders inline workbench skillset tags in the middle of beatmap cards without duplicate middle backup tags", () => {
    const nm1Key = slotDiscussionKey("p-gs-1", "NM", 1);
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={baseData}
          slotBackups={{
            writable: true,
            beatmapIds: { [nm1Key]: [4512389] },
          }}
          entrySkillsets={{
            writable: true,
            byEntry: {
              "e-nm1": {
                tags: [
                  "jump",
                  "stream",
                  "alternating",
                  "slider-aim",
                  "tech",
                  "high-ar",
                ],
                version: 2,
              },
              "e-hr1": {
                tags: [],
                version: 0,
              },
            },
          }}
        />
      </NextIntlClientProvider>,
    );

    expect(html).not.toContain("mappool-backup-chip");
    expect(html).toContain("mappool-backup-split");
    expect(html).toContain("Backups (1)");
    expect(html).toContain('aria-label="Skillset Tags"');
    expect(html).toContain("Jump");
    expect(html).toContain("Stream");
    expect(html).toContain("Alternating");
    expect(html).toContain("Slider Aim");
    expect(html).toContain("Tech");
    expect(html).toContain("+1");
    expect(html).toContain("Edit tags");

    const readOnlyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor
          slug="s11"
          data={baseData}
          readOnlyMaps
          entrySkillsets={{
            writable: false,
            byEntry: {
              "e-nm1": { tags: ["jump"], version: 1 },
              "e-hr1": { tags: [], version: 0 },
            },
          }}
          suggesters={{
            saved: [
              {
                entryId: "e-nm1",
                username: "Truth you left",
                osuId: 2001,
                candidateId: null,
              },
            ],
            mappoolers: [],
            candidates: [],
          }}
        />
      </NextIntlClientProvider>,
    );
    expect(readOnlyHtml).toContain("Jump");
    expect(readOnlyHtml).not.toContain("Edit tags");
    expect(readOnlyHtml).toContain('<p class="mappool-suggester-tag">');
    expect(readOnlyHtml).toContain("mappool-suggester-label");
    expect(readOnlyHtml).toContain("mappool-suggester-name");
    expect(readOnlyHtml).toContain("Truth you left");
    expect(readOnlyHtml).not.toContain("mappool-suggester-tag small");
  });

  it("resolves mappool entry skillsets with explicit overrides and workbench inheritance", () => {
    const resolved = resolveMappoolEntrySkillsets({
      entries: [
        { id: "e-explicit-empty", beatmapId: 1001, category: "NM" },
        { id: "e-explicit-tags", beatmapId: 1002, category: "HD" },
        { id: "e-linked-candidate", beatmapId: 1003, category: "HR" },
        { id: "e-same-cat", beatmapId: 1004, category: "DT" },
        { id: "e-unassigned-fallback", beatmapId: 1005, category: "FM" },
        { id: "e-none", beatmapId: 1006, category: "TB" },
      ],
      saved: [
        { entryId: "e-explicit-empty", skillsetTags: [], skillsetVersion: 3 },
        {
          entryId: "e-explicit-tags",
          skillsetTags: ["tech", "jump"],
          skillsetVersion: 2,
        },
      ],
      suggesters: [{ entryId: "e-linked-candidate", candidateId: "cand-linked" }],
      candidates: [
        {
          id: "cand-1001",
          beatmapId: 1001,
          category: "NM",
          skillsetTags: ["stream"],
        },
        {
          id: "cand-linked",
          beatmapId: 1003,
          category: "unassigned",
          skillsetTags: ["precision", "snap-aim"],
        },
        {
          id: "cand-1003-hr",
          beatmapId: 1003,
          category: "HR",
          skillsetTags: ["burst"],
        },
        {
          id: "cand-1004-unassigned",
          beatmapId: 1004,
          category: "unassigned",
          skillsetTags: ["low-ar"],
        },
        {
          id: "cand-1004-dt",
          beatmapId: 1004,
          category: "DT",
          skillsetTags: ["speed", "high-ar"],
        },
        {
          id: "cand-1005-unassigned",
          beatmapId: 1005,
          category: "unassigned",
          skillsetTags: ["hybrid"],
        },
      ],
    });

    expect(resolved["e-explicit-empty"]).toEqual({ tags: [], version: 3 });
    expect(resolved["e-explicit-tags"]).toEqual({
      tags: ["jump", "tech"],
      version: 2,
    });
    expect(resolved["e-linked-candidate"]).toEqual({
      tags: ["snap-aim", "precision"],
      version: 0,
    });
    expect(resolved["e-same-cat"]).toEqual({
      tags: ["speed", "high-ar"],
      version: 0,
    });
    expect(resolved["e-unassigned-fallback"]).toEqual({
      tags: ["hybrid"],
      version: 0,
    });
    expect(resolved["e-none"]).toEqual({ tags: [], version: 0 });
  });

  it("builds pool backup slot options and plans deduplicated workbench backup imports", () => {
    const poolEntries = baseData.entries.filter((e) => e.poolId === "p-gs-1");
    const slots = buildPoolBackupSlots(
      {
        id: "p-gs-1",
        plannedSlotCounts: { NM: 3, HD: 0, HR: 1, DT: 1, FM: 0, TB: 1 },
      },
      poolEntries,
    );
    expect(slots.map((slot) => slot.label)).toEqual([
      "NM1",
      "NM2",
      "NM3",
      "HD3",
      "HR1",
      "DT1",
      "TB",
    ]);
    expect(slots[0].beatmapId).toBe(4821034);
    expect(slots[1].beatmapId).toBeNull();
    expect(slots[1].title).toBeNull();

    const candidates: SelectionWorkspace["candidates"] = [
      {
        id: "c-official",
        beatmapId: 4821034,
        category: "NM",
        roundIds: ["r-gs"],
        skillsetTags: [],
        skillsetVersion: 1,
        metadata: baseData.entries[0].metadata,
        metadataFetchedAt: now,
        authorId: 1,
        authorName: "Staff",
        createdAt: now,
        commentCount: 0,
      },
      {
        id: "c-already-backup",
        beatmapId: 5000010,
        category: "NM",
        roundIds: ["r-gs"],
        skillsetTags: [],
        skillsetVersion: 1,
        metadata: baseData.entries[0].metadata,
        metadataFetchedAt: now,
        authorId: 1,
        authorName: "Staff",
        createdAt: now,
        commentCount: 0,
      },
      {
        id: "c-fresh-1",
        beatmapId: 5000011,
        category: "NM",
        roundIds: ["r-gs"],
        skillsetTags: [],
        skillsetVersion: 1,
        metadata: baseData.entries[0].metadata,
        metadataFetchedAt: now,
        authorId: 1,
        authorName: "Staff",
        createdAt: now,
        commentCount: 0,
      },
      {
        id: "c-fresh-dup",
        beatmapId: 5000011,
        category: "unassigned",
        roundIds: ["r-gs"],
        skillsetTags: [],
        skillsetVersion: 1,
        metadata: baseData.entries[0].metadata,
        metadataFetchedAt: now,
        authorId: 1,
        authorName: "Staff",
        createdAt: now,
        commentCount: 0,
      },
      {
        id: "c-fresh-2",
        beatmapId: 5000012,
        category: "DT",
        roundIds: ["r-gs"],
        skillsetTags: [],
        skillsetVersion: 1,
        metadata: baseData.entries[0].metadata,
        metadataFetchedAt: now,
        authorId: 1,
        authorName: "Staff",
        createdAt: now,
        commentCount: 0,
      },
    ];

    const filtered = filterWorkbenchCandidates(candidates, {
      mod: "all",
      stageFilter: "all",
      search: "",
      hideExisting: true,
      existingBeatmaps: new Map([[4821034, "NM1"]]),
      existingBackupIds: new Set([5000010]),
    });
    expect(filtered.visible.map((c) => c.id)).toEqual([
      "c-fresh-1",
      "c-fresh-dup",
      "c-fresh-2",
    ]);

    const backupPlan = buildWorkbenchBackupImportPlan(
      ["c-official", "c-already-backup", "c-fresh-1", "c-fresh-dup", "c-fresh-2"],
      candidates,
      slots[0],
      [5000010],
    );
    expect(backupPlan.beatmapIds).toEqual([5000011, 5000012]);
    expect(backupPlan.candidateIds).toEqual(["c-fresh-1", "c-fresh-2"]);
    expect(
      buildWorkbenchBackupImportPlan(["c-fresh-1"], candidates, null, [])
        .beatmapIds,
    ).toEqual([]);

    const writableHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolWorkbenchImport
          slug="s11"
          url="/api/admin/tournaments/s11/mappools"
          pool={baseData.pools[0]}
          roundName="Group Stage"
          entries={baseData.entries}
          active
          slotBackups={{ writable: true, beatmapIds: {} }}
          onFeedback={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(writableHtml).toContain('aria-label="Import destination"');
    expect(writableHtml).toContain("Import to pool");
    expect(writableHtml).toContain("Import to backups");

    const readOnlyHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolWorkbenchImport
          slug="s11"
          url="/api/admin/tournaments/s11/mappools"
          pool={baseData.pools[0]}
          roundName="Group Stage"
          entries={baseData.entries}
          active
          slotBackups={{ writable: false, beatmapIds: {} }}
          onFeedback={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(readOnlyHtml).not.toContain('aria-label="Import destination"');
    expect(readOnlyHtml).not.toContain("Import to backups");
  });

  it("computes mod-adjusted backup metadata for HD, HR, DT, FM, and ignores mismatched attributes", () => {
    const checksum = "a".repeat(32);
    const fetchedAt = "2026-12-08T07:27:00.000Z";
    const baseMeta = {
      setId: 2245542,
      title: "BAKENOHANA",
      artist: "25-ji, Nightcord de. x KAITO",
      difficulty: "Seolv's Painful Twilight Extra",
      mapper: "Seolv",
      stars: 5.92,
      bpm: 180,
      duration: 115,
      cs: 4,
      ar: 9.3,
      od: 8.5,
      hp: 6,
      mode: "osu" as const,
      checksum,
    };

    const nm = slotBackupDifficulty(4830253, "NM", baseMeta);
    expect(nm.primary.status).toBe("base");
    expect(nm.primary.values).toMatchObject({
      stars: 5.92,
      cs: 4,
      ar: 9.3,
      od: 8.5,
      bpm: 180,
      duration: 115,
    });
    expect(nm.freeModVariants).toBeNull();

    // Without official mod attributes yet, DT still adjusts AR/OD/BPM/duration and marks SR missing
    const dtMissing = slotBackupDifficulty(4830253, "DT", baseMeta);
    expect(dtMissing.primary.status).toBe("missing");
    expect(dtMissing.primary.configuration).toBe("DT");
    expect(dtMissing.primary.values.stars).toBeNull();
    expect(dtMissing.primary.values.bpm).toBe(270);
    expect(dtMissing.primary.values.duration).toBeCloseTo(115 / 1.5, 4);
    expect(dtMissing.primary.values.ar).toBeGreaterThan(10.5);
    expect(dtMissing.primary.values.od).toBeGreaterThan(10);

    // With official HR attributes stored on metadata, HR uses adjusted SR and HR-scaled CS/AR/OD
    const hrMeta = {
      ...baseMeta,
      attributes: {
        configuration: "HR" as const,
        mods: ["HR"],
        ruleset: "osu" as const,
        stars: 6.45,
        maxCombo: 980,
        values: {},
        fetchedAt,
      },
    };
    const hr = slotBackupDifficulty(4830253, "HR", hrMeta);
    expect(hr.primary.status).toBe("adjusted");
    expect(hr.primary.configuration).toBe("HR");
    expect(hr.primary.values.stars).toBe(6.45);
    expect(hr.primary.values.cs).toBeCloseTo(5.2, 4);
    expect(hr.primary.values.ar).toBe(10);
    expect(hr.primary.values.od).toBe(10);

    // Mismatched HR attributes must not leak into a DT or TB slot backup
    const dtFromHrMeta = slotBackupDifficulty(4830253, "DT", hrMeta);
    expect(dtFromHrMeta.primary.configuration).toBe("DT");
    expect(dtFromHrMeta.primary.status).toBe("missing");
    expect(dtFromHrMeta.primary.values.bpm).toBe(270);
    const tbFromHrMeta = slotBackupDifficulty(4830253, "TB", hrMeta);
    expect(tbFromHrMeta.primary.status).toBe("base");
    expect(tbFromHrMeta.primary.values.stars).toBe(5.92);

    // FM exposes base primary plus HD and HR mod variants from difficultySnapshot
    const fmMeta = {
      ...baseMeta,
      difficultySnapshot: {
        beatmapId: 4830253,
        ruleset: "osu" as const,
        checksum,
        fetchedAt,
        base: {
          stars: 5.92,
          bpm: 180,
          duration: 115,
          cs: 4,
          ar: 9.3,
          od: 8.5,
          hp: 6,
        },
        variants: {
          HD: {
            configuration: "HD" as const,
            mods: ["HD"],
            ruleset: "osu" as const,
            stars: 6.18,
            maxCombo: 980,
            values: {},
            fetchedAt,
          },
          HR: hrMeta.attributes,
        },
      },
    };
    const fm = slotBackupDifficulty(4830253, "FM", fmMeta);
    expect(fm.primary.status).toBe("base");
    expect(fm.primary.values.stars).toBe(5.92);
    expect(fm.freeModVariants?.map((v) => [v.configuration, v.values.stars])).toEqual([
      ["HD", 6.18],
      ["HR", 6.45],
    ]);
  });

  it("renders Showcase access popover inside header resource actions with accessible controls", () => {
    const lockedData: MappoolWorkspace = {
      ...baseData,
      pools: [
        {
          ...baseData.pools[0],
          publishedAt: null,
          selectionLockedAt: now,
          showcaseGrants: [{ osuId: 2001, username: "Lapis" }],
        },
      ],
      showcaseStreamers: [
        { osuId: 2001, username: "Lapis" },
        { osuId: 2002, username: "DragonZei" },
      ],
    };

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <MappoolEditor slug="s11" data={lockedData} canConfigureShowcase />
      </NextIntlClientProvider>,
    );

    const resourceIdx = html.indexOf("mappool-resource-actions");
    const showcaseIdx = html.indexOf("Showcase access");
    const mappackIdx = html.indexOf("Mappack download settings");
    expect(resourceIdx).toBeGreaterThan(-1);
    expect(showcaseIdx).toBeGreaterThan(resourceIdx);
    expect(showcaseIdx).toBeLessThan(mappackIdx);
    expect(html).not.toContain("mappool-pool-banner");
    expect(html).toContain("Lapis");
    expect(html).toContain("DragonZei");
    expect(html).toContain('aria-label="Withdraw Showcase access"');
    expect(html).toContain('aria-label="Allow Showcase access"');
    expect(html).toContain(">Streamer</label>");
  });
});
