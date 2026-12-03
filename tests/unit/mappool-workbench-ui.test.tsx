import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { SelectionWorkbench } from "../../src/components/mappool-workbench";
import { CommentBodyWithBids } from "../../src/components/comment-bid-preview";
import { DeveloperReadOnlyNoticeContext } from "../../src/components/staff-read-only";
import {
  hasCommentBidRef,
  parseCommentBidRefs,
} from "../../src/lib/comment-bid-refs";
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

  it("omits the generic read-only notice when staff navigation already shows it", () => {
    const render = (developerNotice: boolean, archived = false) =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <DeveloperReadOnlyNoticeContext value={developerNotice}>
            <SelectionWorkbench
              slug="s11"
              initialData={{ ...populatedData, archived }}
              writable={false}
              viewerId={1001}
              officialPools={null}
            />
          </DeveloperReadOnlyNoticeContext>
        </NextIntlClientProvider>,
      );

    expect(render(false)).toContain("This workbench is read-only.");
    const developerView = render(true);
    expect(developerView).not.toContain("This workbench is read-only.");
    expect(developerView).not.toContain('id="candidate-import-panel"');
    expect(render(true, true)).toContain(
      "Historical archives are read-only in the selection workbench.",
    );
  });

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
    expect(html).toContain(">All mods (2)</button>");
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

  it("uses dense workbench rows with inline skillsets and a docked discussion drawer instead of public MapCardBand", () => {
    const richData: SelectionWorkspace = {
      ...populatedData,
      candidates: [
        {
          ...populatedData.candidates[0],
          skillsetTags: ["jump", "stream", "tech", "aim-consistency"],
        },
      ],
    };
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SelectionWorkbench
          slug="s11"
          initialData={richData}
          writable
          viewerId={1001}
          officialPools={null}
        />
      </NextIntlClientProvider>,
    );

    // No longer reuses public MapCardBand card style; row BeatmapActions stays compact icon-only
    expect(html).not.toContain("map-browse-card--band");
    expect(html).toContain("beatmap-actions-compact");

    // Dense stats + inline skillsets (+1 overflow for 4 tags)
    expect(html).toContain("6.04 ★");
    expect(html).toContain('aria-label="Beatmap stats"');
    expect(html).toContain("<td>4.2</td><td>9.4</td><td>8.8</td></tr>");
    expect(html).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-label="Expand skillset tags"[^>]*>\+1<\/button>/,
    );
    expect(html).toContain('aria-label="Edit tags"');

    // Docked discussion drawer with search, #BID filter, and composer hint
    expect(html).toContain("<aside");
    expect(html).toContain('aria-label="Search comments"');
    expect(html).toContain("#BID only");
    expect(html).toContain("Use #BID (e.g. #4512389)");
  });

  it("parses #bid comment references on clean boundaries and renders clickable preview triggers safely", () => {
    expect(
      parseCommentBidRefs(
        "Compare #4512389 with (#3982110)，還有 #4120885！忽略 https://osu.ppy.sh/beatmapsets/1#osu/222 與 foo#999 與 #0",
      ),
    ).toEqual([
      { type: "text", value: "Compare " },
      { type: "bid", raw: "#4512389", beatmapId: 4512389 },
      { type: "text", value: " with (" },
      { type: "bid", raw: "#3982110", beatmapId: 3982110 },
      { type: "text", value: ")，還有 " },
      { type: "bid", raw: "#4120885", beatmapId: 4120885 },
      {
        type: "text",
        value:
          "！忽略 https://osu.ppy.sh/beatmapsets/1#osu/222 與 foo#999 與 #0",
      },
    ]);
    expect(hasCommentBidRef("Check #4512389")).toBe(true);
    expect(hasCommentBidRef("No refs here #0 foo#123")).toBe(false);

    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <CommentBodyWithBids
          body="Compare #4512389 <script>alert(1)</script>"
          onSelectBid={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain(">#4512389</button>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain("<script>");
  });
});
