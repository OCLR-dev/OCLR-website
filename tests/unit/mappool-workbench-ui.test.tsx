import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { SelectionWorkbench } from "../../src/components/mappool-workbench";
import { DiscussionDrawer } from "../../src/components/mappool-discussion-panel";
import { CommentBodyWithBids } from "../../src/components/comment-bid-preview";
import { DeveloperReadOnlyNoticeContext } from "../../src/components/staff-read-only";
import { parseCommentBidRefs } from "../../src/lib/comment-bid-refs";
import {
  abbreviateWorkbenchRound,
  candidateLimit,
} from "../../src/lib/mappool-workbench-model";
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
      recentComments: [
        {
          id: "comment-1",
          authorId: 1002,
          authorName: "Tensorera",
          body: "Strong late-round rhythm pick.",
          createdAt: now,
        },
      ],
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
    expect(developerView).toContain('id="candidate-input"');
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

  it("shows the shared importer and history controls alongside the filters", () => {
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

    expect(html).toContain("Internal workspace");
    expect(html).toContain(`2 / ${candidateLimit} maps`);
    expect(html).toContain('id="candidate-import-panel"');
    expect(html).toContain(">Check history</button>");
    expect(html).not.toContain("+ Add candidate maps");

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

  it("shows the importer and filters when there are no candidates", () => {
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

    expect(html).toContain('id="candidate-import-panel"');
    expect(html).toContain('aria-label="Filter and sort"');
  });

  it("abbreviates standard stage names concisely for workbench round badges", () => {
    expect(abbreviateWorkbenchRound("Qualifiers")).toBe("Q");
    expect(abbreviateWorkbenchRound("Group Stage")).toBe("GS");
    expect(abbreviateWorkbenchRound("Round of 16")).toBe("RO16");
    expect(abbreviateWorkbenchRound("Quarterfinals")).toBe("QF");
    expect(abbreviateWorkbenchRound("Semifinals")).toBe("SF");
    expect(abbreviateWorkbenchRound("Finals")).toBe("F");
    expect(abbreviateWorkbenchRound("Grand Final")).toBe("GF");
    expect(abbreviateWorkbenchRound("小组赛")).toBe("GS");
    expect(abbreviateWorkbenchRound("八强赛")).toBe("QF");
    expect(abbreviateWorkbenchRound("总决赛")).toBe("GF");
    expect(abbreviateWorkbenchRound("Custom Showmatch")).toBe(
      "Custom Showmatch",
    );
  });

  it("uses two-zone workbench cards with abbreviated rounds, uniform stat tiles, per-card comment trays, and a slide-over drawer without search", () => {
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

    // Abbreviated stage badge with full title tooltip
    expect(html).toContain('title="Group Stage"');
    expect(html).toContain(">GS</span>");

    // Uniform Mod-tinted stat tiles + timing pills + inline skillsets (+1 overflow for 4 tags)
    expect(html).toContain('aria-label="Beatmap stats"');
    expect(html).toContain('data-stat-tone="unassigned"');
    expect(html).toContain(">6.04</span>");
    expect(html).toContain(">4.2</span>");
    expect(html).toContain(">9.4</span>");
    expect(html).toContain(">8.8</span>");
    expect(html).toContain(">195</strong>");
    expect(html).toContain(">2:46</strong>");
    expect(html).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-label="Expand skillset tags"[^>]*>\+1<\/button>/,
    );
    expect(html).toContain('aria-label="Edit tags"');

    // Per-card right comment tray displays recent comments directly; slide-over drawer starts closed
    expect(html).toContain("Tensorera");
    expect(html).toContain("Strong late-round rhythm pick.");
    expect(html).toContain("Comments (2)");
    expect(html).toContain('aria-label="Add comment"');
    expect(html).not.toContain("<aside");

    // Slide-over discussion drawer omits the comment search bar, renders Mod-tinted map card & unified composer shell
    const drawerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <DiscussionDrawer
          id="candidate-discussion"
          map={richData.candidates[0]}
          badge={{ label: "FM1", category: "FM" }}
          readUrl="/api/admin/tournaments/s11/mappool-workbench/c-1/comments"
          writeUrl="/api/admin/tournaments/s11/mappool-workbench"
          candidateId="c-1"
          writable
          viewerId={1001}
          draft="Test #4512389"
          slideOver
          onDraftChange={vi.fn()}
          onClose={vi.fn()}
          onSelectBid={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(drawerHtml).toContain("<aside");
    expect(drawerHtml).toContain('aria-label="Comments (2)"');
    expect(drawerHtml).toContain('data-category="FM"');
    expect(drawerHtml).toContain(">FM1</span>");
    expect(drawerHtml).toContain('data-stat-tone="FM"');
    expect(drawerHtml).toContain('title="Base SR"');
    expect(drawerHtml).toContain("BID 5722291");
    expect(drawerHtml).not.toContain('aria-label="Search comments"');
    expect(drawerHtml).not.toContain("#BID only");
    expect(drawerHtml).toContain("Use #BID (e.g. #4512389)");
    expect(drawerHtml).toContain("13 / 2000");

    const readonlyDrawerHtml = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <DiscussionDrawer
          id="candidate-discussion-readonly"
          map={richData.candidates[0]}
          badge={{ label: "NM1", category: "NM" }}
          readUrl="/api/admin/tournaments/s11/mappool-workbench/c-1/comments"
          writeUrl="/api/admin/tournaments/s11/mappool-workbench"
          candidateId="c-1"
          writable={false}
          viewerId={1001}
          draft=""
          slideOver
          onDraftChange={vi.fn()}
          onClose={vi.fn()}
          onSelectBid={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    expect(readonlyDrawerHtml).toContain(
      "Read-only mode. Comments cannot be posted or edited.",
    );
    expect(readonlyDrawerHtml).not.toContain("<textarea");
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
    expect(parseCommentBidRefs("Check #4512389")).toEqual([
      { type: "text", value: "Check " },
      { type: "bid", raw: "#4512389", beatmapId: 4512389 },
    ]);
    const noRefs = "No refs here #0 foo#123";
    expect(parseCommentBidRefs(noRefs)).toEqual([
      { type: "text", value: noRefs },
    ]);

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
