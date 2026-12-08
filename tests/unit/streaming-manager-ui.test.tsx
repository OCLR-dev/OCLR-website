import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { StreamingManager } from "../../src/components/streaming-manager";
import type { StreamingWorkspace } from "../../src/lib/streaming-workspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));

const baseWorkspace: StreamingWorkspace = {
  actorId: 1001,
  operational: true,
  canManage: true,
  canSelect: true,
  canSelectCommentary: true,
  filters: { date: "", round: "", view: "all" },
  rounds: [
    { id: "r-ex", name: "Exhibition" },
    { id: "r-gs", name: "Group Stage" },
  ],
  candidates: [
    { osuId: 1001, username: "Lapis" },
    { osuId: 1002, username: "DragonZei" },
  ],
  commentaryCandidates: [
    { osuId: 2001, username: "-Mahiro" },
    { osuId: 2002, username: "Prophet" },
  ],
  history: [],
  fixtures: [
    {
      id: "fx-ex1",
      label: "Exhibition 1",
      roundId: "r-ex",
      roundName: "Exhibition",
      scheduledAt: "2026-11-08T12:00:00.000Z",
      timeZone: "Asia/Shanghai",
      status: "ended",
      completed: true,
      version: 1,
      streamRevision: 2,
      home: { name: "Red Team", source: null, outcome: null },
      away: { name: "Blue Team", source: null, outcome: null },
      assignment: {
        userId: 1001,
        username: "Lapis",
        source: "staff",
        assignedBy: 999,
        assignedByName: "Admin",
        assignedAt: "2026-11-01T00:00:00.000Z",
        eligible: true,
        needsConfirmation: false,
      },
      conflicts: [],
      commentators: [],
      sameStartBookings: [],
      vodUrl: "https://video.example.test/ex1",
      canEditVod: true,
    },
    {
      id: "fx-a5",
      label: "A · 5",
      roundId: "r-gs",
      roundName: "Group Stage",
      scheduledAt: "2026-12-12T13:00:00.000Z",
      timeZone: "Asia/Shanghai",
      status: "scheduled",
      completed: false,
      version: 2,
      streamRevision: 3,
      home: { name: "fuyukiS", source: null, outcome: null },
      away: { name: "Phalaenopsis", source: null, outcome: null },
      assignment: {
        userId: 1002,
        username: "DragonZei",
        source: "staff",
        assignedBy: 999,
        assignedByName: "Admin",
        assignedAt: "2026-12-01T00:00:00.000Z",
        eligible: true,
        needsConfirmation: true,
      },
      conflicts: [{ id: "fx-d8", label: "D · 8" }],
      commentators: [
        {
          userId: 2001,
          username: "-Mahiro",
          source: "staff",
          assignedBy: 999,
          assignedByName: "Admin",
          assignedAt: "2026-12-01T00:00:00.000Z",
          eligible: true,
          needsConfirmation: false,
          conflicts: [],
        },
      ],
      sameStartBookings: [],
      vodUrl: null,
      canEditVod: true,
    },
    {
      id: "fx-a1",
      label: "A · 1",
      roundId: "r-gs",
      roundName: "Group Stage",
      scheduledAt: "2026-12-06T12:30:00.000Z",
      timeZone: "Asia/Shanghai",
      status: "scheduled",
      completed: false,
      version: 1,
      streamRevision: 1,
      home: { name: "TeamA", source: null, outcome: null },
      away: { name: "TeamB", source: null, outcome: null },
      assignment: null,
      conflicts: [],
      commentators: [],
      sameStartBookings: [],
      vodUrl: null,
      canEditVod: true,
    },
  ],
};

describe("StreamingManager redesigned broadcast tasks UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders unified filter card, quick operational chips, active rounds first, semantic alert tones, and inline VOD", () => {
    const html = renderToStaticMarkup(
      <StreamingManager slug="s11" data={baseWorkspace} />,
    );

    expect(html).toContain("Apply filters");
    expect(html).toContain("Needs streamer");
    expect(html).toContain("Needs reconfirmation");
    expect(html).toContain("Time conflict");

    // Group Stage (active) appears before Exhibition (ended)
    expect(html.indexOf("A · 5")).toBeLessThan(html.indexOf("Exhibition 1"));

    // Semantic card tones
    expect(html).toContain('data-tone="alert"');
    expect(html).toContain('data-tone="missing"');
    expect(html).toContain('data-tone="ended"');

    // Inline VOD pill & edit button
    expect(html).toContain("Watch match recording");
    expect(html).toContain("Edit match recording");
    expect(html).toContain("Add match recording");

    // Reconfirm & cancel buttons preserved
    expect(html).toContain("Reconfirm booking");
    expect(html).toContain("Cancel streaming task");
    expect(html).toContain("Reassign Streamer");
    expect(html).toContain("Choose Commentators");
    expect(html).toContain('src="/api/osu-images/avatar/1002"');
    expect(html).toContain('src="/api/osu-images/avatar/2001"');
  });

  it("shows the existing assignment controls to managers for ended fixtures", () => {
    const [ended] = baseWorkspace.fixtures;
    const render = (data: Partial<StreamingWorkspace>) =>
      renderToStaticMarkup(
        <StreamingManager
          slug="s11"
          data={{ ...baseWorkspace, fixtures: [ended], ...data }}
        />,
      );
    const manager = render({});
    expect(manager).toContain("Choose Commentators");
    expect(manager).not.toContain("Assign Streamer");
    expect(manager).not.toContain("Commentate this match");
    expect(render({ canManage: false })).not.toContain("Choose Commentators");
    expect(render({ operational: false })).not.toContain("Choose Commentators");
    expect(
      render({ fixtures: [{ ...ended, status: "cancelled" }] }),
    ).not.toContain("Choose Commentators");
  });

  it("omits quick-filter chips for single-fixture views to keep detail/single-card surfaces clean", () => {
    const html = renderToStaticMarkup(
      <StreamingManager
        slug="s11"
        data={{ ...baseWorkspace, fixtures: [baseWorkspace.fixtures[0]] }}
      />,
    );

    expect(html).not.toContain("Search streaming tasks");
    expect(html).toContain("Exhibition 1");
    expect(html).toContain("Watch match recording");
  });
});
