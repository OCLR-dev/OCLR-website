import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { createTranslator } from "next-intl";
import { appTranslator } from "../../src/i18n/translate";

vi.mock("@/i18n/server", () => ({
  getAppTranslations: async () =>
    appTranslator(
      createTranslator({ locale: "en", messages: en, namespace: "ui" }),
      "en",
    ),
}));

import { AdminOverviewTournaments } from "../../src/components/admin-overview-tournaments";
import type { tournamentList } from "../../src/lib/tournament-reads";

type Row = Awaited<ReturnType<typeof tournamentList>>["rows"][number];

const sampleRows: Row[] = [
  {
    slug: "s11",
    name: "OCLR Season 11",
    season: "11",
    status: "live",
    published: true,
    timeZone: "Asia/Shanghai",
    registrationState: "closed",
    registration: null,
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    links: [
      {
        href: "/admin/tournaments/s11",
        label: "Dashboard",
        group: "Tournament",
        exact: true,
      },
      {
        href: "/admin/tournaments/s11/matches",
        label: "Fixtures & results",
        group: "Competition",
        exact: false,
      },
    ],
  },
  {
    slug: "s12-draft",
    name: "OCLR Season 12",
    season: "12",
    status: "upcoming",
    published: false,
    timeZone: "Asia/Shanghai",
    registrationState: "not_configured",
    registration: null,
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
    links: [],
  },
  {
    slug: "s10",
    name: "OCLR Season 10",
    season: "10",
    status: "completed",
    published: true,
    timeZone: "Asia/Shanghai",
    registrationState: "closed",
    registration: null,
    updatedAt: new Date("2025-12-01T00:00:00.000Z"),
    links: [],
  },
];

describe("AdminOverviewTournaments redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders tournament status badges with exactly one link per article and preserves count and filter contracts", async () => {
    const element = await AdminOverviewTournaments({
      rows: sampleRows,
      params: {},
      isAdmin: true,
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain('id="accessible-tournaments"');
    expect(html).toContain("Accessible tournaments");
    expect(html).toContain("3 tournaments");
    expect(html).toContain('data-status="live">live</span>');
    expect(html).toContain('data-status="upcoming">upcoming</span>');
    expect(html).toContain('data-status="completed">completed</span>');
    expect(html).toContain('data-published="true">Published</span>');
    expect(html).toContain('data-published="false">Unpublished</span>');
    expect(html).toContain(
      "--season-accent-light:#70409c;--season-accent-dark:#d5b4f5",
    );

    // Exactly 3 articles, and exactly 1 <a> link per article pointing to /admin/tournaments/<slug>
    const articles = html.match(/<article\b[\s\S]*?<\/article>/g) ?? [];
    expect(articles).toHaveLength(3);
    for (const article of articles) {
      const links = article.match(/<a\b[^>]*href="([^"]+)"/g) ?? [];
      expect(links).toHaveLength(1);
    }

    // Tab order: search input appears before status select
    expect(html.indexOf('name="tournamentQuery"')).toBeLessThan(
      html.indexOf('name="tournamentStatus"'),
    );
  });

  it("omits pagination navigation and shows empty message when filters match no tournaments", async () => {
    const element = await AdminOverviewTournaments({
      rows: sampleRows,
      params: { tournamentQuery: "NonExistent" },
      isAdmin: false,
    });
    const html = renderToStaticMarkup(element);

    expect(html).toContain("Your tournaments");
    expect(html).toContain("0 tournaments");
    expect(html).toContain("No matching tournaments");
    expect(html).not.toContain("<nav");
  });
});
