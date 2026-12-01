import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { SelectionWorkbench } from "../../src/components/mappool-workbench";
import { candidateLimit } from "../../src/lib/mappool-workbench-model";
import type { SelectionWorkspace } from "../../src/lib/mappool-workbench-reads";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const now = new Date("2026-11-28T12:00:00Z");

const populatedData: SelectionWorkspace = {
  archived: false,
  asOf: now,
  rounds: [
    { id: "r-gs", stage: "group", name: "Group Stage", position: 1 },
    { id: "r-qf", stage: "knockout", name: "Quarterfinals", position: 2 },
  ],
  candidates: [
    {
      id: "c-1",
      beatmapId: 5722291,
      category: "unassigned",
      authorId: 1001,
      authorName: "Lapis",
      roundIds: ["r-gs"],
      skillsetTags: ["jump", "aim-consistency"],
      skillsetVersion: 1,
      commentCount: 2,
      createdAt: now,
      metadataFetchedAt: now,
      metadata: {
        title: "Aetherial Horizon",
        artist: "xi",
        difficulty: "Extra",
        mapper: "browiec",
        setId: 12345,
        mode: "osu",
        checksum: "a".repeat(32),
        stars: 6.04,
        bpm: 195,
        duration: 166,
        cs: 4.2,
        ar: 9.4,
        od: 8.8,
        hp: 5.8,
      },
    },
    {
      id: "c-2",
      beatmapId: 4821034,
      category: "NM",
      authorId: 1002,
      authorName: "Tensorera",
      roundIds: ["r-qf"],
      skillsetTags: ["stream"],
      skillsetVersion: 1,
      commentCount: 0,
      createdAt: now,
      metadataFetchedAt: now,
      metadata: {
        title: "Hoshizora no Ima",
        artist: "M2U",
        difficulty: "Luminous",
        mapper: "Sotarks",
        setId: 54321,
        mode: "osu",
        checksum: "b".repeat(32),
        stars: 5.72,
        bpm: 178,
        duration: 198,
        cs: 4.0,
        ar: 9.3,
        od: 8.5,
        hp: 6.0,
      },
    },
  ],
};

describe("SelectionWorkbench redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders newer candidates first when the workspace opens", () => {
    const [earlier, later] = populatedData.candidates;
    const data = {
      ...populatedData,
      candidates: [
        { ...earlier, createdAt: new Date("2026-11-27T12:00:00Z") },
        { ...later, category: earlier.category },
      ],
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SelectionWorkbench
          slug="s11"
          initialData={data}
          writable
          viewerId={1001}
          officialPools={null}
        />
      </NextIntlClientProvider>,
    );
    expect(
      [...html.matchAll(/<article[^>]*aria-label="BID (\d+)"/g)].map((match) =>
        Number(match[1]),
      ),
    ).toEqual([later.beatmapId, earlier.beatmapId]);
  });

  it("collapses importer by default when candidates exist and renders all filter controls", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SelectionWorkbench
          slug="s11"
          initialData={populatedData}
          writable
          viewerId={1001}
          officialPools={null}
        />
      </NextIntlClientProvider>,
    );

    // Command bar + capacity meter + compact history lookup
    expect(html).toContain("Internal workspace");
    expect(html).toContain(`2 / ${candidateLimit} maps`);
    expect(html).toContain('role="search"');
    expect(html).toContain('aria-label="Historical mappool usage"');

    // Importer defaults to collapsed when the active category has candidates
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain('id="candidate-import-panel"');
    expect(html).toContain("hidden");

    // Mod tabs with exact labels and empty flags
    expect(html).toContain(">Unassigned (1)</button>");
    expect(html).toContain(">NM (1)</button>");
    expect(html).toContain(">HD (0)</button>");
    expect(html).toContain('data-empty="true"');

    // Instant multi-dimensional filter & sort controls (keyword, round, skillset, contributor, sort)
    expect(html).toContain('aria-label="Search title, artist, mapper, BID…"');
    expect(html).toContain('aria-label="Filter by round"');
    expect(html).toContain('aria-label="Filter by skillset"');
    expect(html).toContain('aria-label="Filter by contributor"');
    expect(html).toContain("Lapis (1)");
    expect(html).toContain("Jump (1)");
    expect(html).toContain('aria-label="Sort candidates"');
  });

  it("opens importer by default when the active category has no candidates yet", () => {
    const emptyData: SelectionWorkspace = {
      ...populatedData,
      candidates: [],
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SelectionWorkbench
          slug="s11"
          initialData={emptyData}
          writable
          viewerId={1001}
          officialPools={null}
        />
      </NextIntlClientProvider>,
    );

    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain("Hide importer");
    expect(html).not.toContain('aria-label="Filter and sort"');
  });
});
