import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import {
  TournamentsDirectory,
  type TournamentDirectoryRow,
} from "../../src/components/tournaments-directory";

const sampleRows: TournamentDirectoryRow[] = [
  {
    slug: "s11",
    name: "OCLR Season 11",
    season: "11",
    status: "active",
    published: true,
    registrationState: "closed",
    registrationLabel: "Closed",
    registrationWindow: "Oct 1, 2026 — Oct 20, 2026",
    updatedLabel: "Dec 1, 2026",
    links: [
      {
        href: "/admin/tournaments/s11",
        label: "Overview",
        group: "Overview",
        exact: true,
      },
      {
        href: "/admin/tournaments/s11/matches",
        label: "Fixtures & results",
        group: "Competition",
        exact: false,
      },
      {
        href: "/admin/tournaments/s11/mappools",
        label: "Mappools",
        group: "Competition",
        exact: false,
      },
      {
        href: "/admin/tournaments/s11/settings",
        label: "Settings",
        group: "Overview",
        exact: false,
      },
    ],
  },
  {
    slug: "s12-draft",
    name: "OCLR Season 12 Draft",
    season: "12",
    status: "upcoming",
    published: false,
    registrationState: "not_configured",
    registrationLabel: "Not configured",
    registrationWindow: "Not configured",
    updatedLabel: "Dec 2, 2026",
    links: [
      {
        href: "/admin/tournaments/s12-draft",
        label: "Overview",
        group: "Overview",
        exact: true,
      },
      {
        href: "/admin/tournaments/s12-draft/settings",
        label: "Settings",
        group: "Overview",
        exact: false,
      },
    ],
  },
  {
    slug: "s10",
    name: "OCLR Season 10",
    season: "10",
    status: "completed",
    published: true,
    registrationState: "closed",
    registrationLabel: "Closed",
    registrationWindow: "Not configured",
    updatedLabel: "Aug 15, 2026",
    links: [
      {
        href: "/admin/tournaments/s10",
        label: "Overview",
        group: "Overview",
        exact: true,
      },
      {
        href: "/admin/tournaments/s10/archive",
        label: "Historical archive",
        group: "Overview",
        exact: false,
      },
      {
        href: "/admin/tournaments/s10/statistics",
        label: "Historical statistics",
        group: "Overview",
        exact: false,
      },
    ],
  },
];

describe("TournamentsDirectory redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("separates active/draft editions from completed archive editions and renders authorized quick shortcuts", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <TournamentsDirectory rows={sampleRows} canCreate />
      </NextIntlClientProvider>,
    );

    // KPI summary strip
    expect(html).toContain("tournaments-kpi-strip");
    expect(html).toContain("Assigned editions");
    expect(html).toContain("Active &amp; upcoming");
    expect(html).toContain("Private drafts");
    expect(html).toContain("Completed editions");

    // Command bar & preserved E2E contracts
    expect(html).toContain('aria-label="Search tournaments"');
    expect(html).toContain('href="/admin/tournaments/new"');
    expect(html).toContain("Create tournament");

    // Featured section contains active S11 + draft S12 with quick shortcuts
    expect(html).toContain("Active &amp; upcoming tournaments");
    expect(html).toContain("<h2>OCLR Season 11</h2>");
    expect(html).toContain('data-accent="active"');
    expect(html).toContain('data-accent="draft"');
    expect(html).toContain('href="/admin/tournaments/s11/matches"');
    expect(html).toContain('href="/admin/tournaments/s11/mappools"');
    expect(html).toContain("Open tournament");

    // Completed section contains S10 archive card + archive shortcuts
    expect(html).toContain("tournaments-archive-grid");
    expect(html).toContain("<h2>OCLR Season 10</h2>");
    expect(html).toContain('href="/admin/tournaments/s10/archive"');
    expect(html).toContain('href="/admin/tournaments/s10/statistics"');
  });

  it("renders empty state when filters match no tournaments", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SearchParamsContext.Provider
          value={new URLSearchParams({ q: "nonexistent" })}
        >
          <TournamentsDirectory rows={sampleRows} canCreate={false} />
        </SearchParamsContext.Provider>
      </NextIntlClientProvider>,
    );

    expect(html).toContain("No matching tournaments");
    expect(html).toContain("Clear filters");
  });

  it("renders a completed-edition bookmark and ignores ambiguous or unknown filters", () => {
    const params = new URLSearchParams(
      "q=one&q=two&visibility=unknown&status=completed",
    );
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <SearchParamsContext.Provider value={params}>
          <TournamentsDirectory rows={sampleRows} canCreate={false} />
        </SearchParamsContext.Provider>
      </NextIntlClientProvider>,
    );
    expect(html).toContain("<h2>OCLR Season 10</h2>");
    expect(html).not.toContain("<h2>OCLR Season 11</h2>");
    expect(html).not.toContain("<h2>OCLR Season 12 Draft</h2>");
  });
});
