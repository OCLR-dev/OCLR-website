import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import {
  StaffAssignmentsWorkspace,
  type StaffAssignmentGroup,
  type StaffEditionOption,
  type StaffGrantRow,
} from "../../src/components/staff-assignments-workspace";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const editions: StaffEditionOption[] = [
  { slug: "s11", name: "OCLR S11 — Astral Bloom", published: true },
  { slug: "s12", name: "OCLR S12 Draft", published: false },
];

const groups: StaffAssignmentGroup[] = [
  {
    key: "1001:",
    userId: 1001,
    username: "Lapis",
    editionSlug: null,
    canManage: true,
    rows: [
      {
        id: "g-1",
        userId: 1001,
        username: "Lapis",
        role: "admin",
        editionSlug: null,
        aboutPublished: true,
        grantedBy: 999,
        grantedAt: "2026-11-01T10:00:00.000Z",
        revokedAt: null,
      },
      {
        id: "g-2",
        userId: 1001,
        username: "Lapis",
        role: "developer",
        editionSlug: null,
        aboutPublished: false,
        grantedBy: 999,
        grantedAt: "2026-11-01T10:00:00.000Z",
        revokedAt: null,
      },
    ],
  },
  {
    key: "2002:s11",
    userId: 2002,
    username: "Tensorera",
    editionSlug: "s11",
    canManage: true,
    rows: [
      {
        id: "g-3",
        userId: 2002,
        username: "Tensorera",
        role: "mappooler",
        editionSlug: "s11",
        aboutPublished: true,
        grantedBy: 1001,
        grantedAt: "2026-11-05T12:00:00.000Z",
        revokedAt: null,
      },
    ],
  },
];

const revokedRows: StaffGrantRow[] = [
  {
    id: "g-rev",
    userId: 3003,
    username: "Prophet",
    role: "streamer",
    editionSlug: "s11",
    aboutPublished: false,
    grantedBy: 1001,
    grantedAt: "2026-10-15T08:30:00.000Z",
    revokedAt: "2026-11-10T09:00:00.000Z",
  },
];

describe("StaffAssignmentsWorkspace redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders KPI summary, categorized grant form, filter bar, role badges, and collapsible revoked history", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <StaffAssignmentsWorkspace
          selectedEdition=""
          editions={editions}
          writeScopes={null}
          totalGrantCount={4}
          groups={groups}
          revokedRows={revokedRows}
        />
      </NextIntlClientProvider>,
    );

    // KPI summary strip
    expect(html).toContain("staff-kpi-strip");
    expect(html).toContain("Active assignments");
    expect(html).toContain("3 active roles");
    expect(html).toContain("Global staff");
    expect(html).toContain("Public on About");
    expect(html).toContain("1 private");
    expect(html).toContain("Revoked history");

    // Grant form keeps direct .staff-role-form.panel contract + categorized grids
    expect(html).toContain('class="staff-role-form panel"');
    expect(html).toContain("staff-role-grid");
    expect(html).toContain("staff-role-privileged-grid");
    expect(html).toContain("Review role grant");

    // Multi-dimensional filter bar
    expect(html).toContain('aria-label="Search username or osu! ID…"');
    expect(html).toContain('aria-label="Filter by scope"');
    expect(html).toContain('aria-label="Filter by role"');
    expect(html).toContain('aria-label="Filter by visibility"');

    // Color-coded role badges with visibility dots and preserved details drawers
    expect(html).toContain('class="staff-role-badge" data-role="admin"');
    expect(html).toContain('class="staff-role-badge" data-role="developer"');
    expect(html).toContain('data-public="true"');
    expect(html).toContain('data-public="false"');
    expect(html).toContain("staff-role-editor");
    expect(html).toContain("staff-role-publication");
    expect(html).toContain("About visibility and revocation");

    // Revoked assignments collapsed into dedicated archive section
    expect(html).toContain('class="staff-revoked-archive"');
    expect(html).toContain("Revoked assignments (1)");
    expect(html).toContain("Prophet");
  });
});
