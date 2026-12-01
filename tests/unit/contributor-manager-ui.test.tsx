import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/admin/contributors",
}));

import { ContributorManager } from "../../src/components/contributor-manager";
import type { ExplicitReadData } from "../../src/lib/explicit-read-contracts";

type Directory = ExplicitReadData<"contributorsForAdmin">;

function sampleDirectory(): Directory {
  return {
    id: 1,
    revision: 4,
    entries: [
      {
        id: "35900000-0000-4000-8000-000000000001",
        name: "Public Contributor",
        osuId: 359001,
        published: true,
        description: "contribution_description_code",
        countryCode: "CN",
      },
      {
        id: "35900000-0000-4000-8000-000000000002",
        name: "Hidden Contributor",
        osuId: 359002,
        published: false,
        countryCode: "TW",
      },
    ],
  };
}

function render(directory: Directory) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <ContributorManager initial={directory} />
    </NextIntlClientProvider>,
  );
}

describe("ContributorManager redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("renders KPI summary strip, filter controls, structured contributor cards, and preserved E2E contracts", () => {
    const html = render(sampleDirectory());

    // KPI summary & About link
    expect(html).toContain("View About page");
    expect(html).toContain("/about#contributors");
    expect(html).toContain("2 / 100");
    expect(html).toContain("Shown on About");
    expect(html).toContain("Hidden entries");
    expect(html).toContain("#4");
    expect(html).toContain("1 with description");

    // Search & visibility filter bar (selected uses primary style; unselected uses secondary)
    expect(html).toContain('aria-label="Search contributors"');
    expect(html).toContain('aria-label="Filter contributor visibility"');
    expect(html).toMatch(
      /<button[^>]*aria-pressed="true"[^>]*><span>All<\/span>/,
    );
    expect(html).not.toMatch(
      /<button[^>]*class="[^"]*secondary[^"]*"[^>]*aria-pressed="true"/,
    );
    expect(html).toMatch(
      /<button[^>]*class="[^"]*secondary[^"]*"[^>]*aria-pressed="false"[^>]*><span>Public<\/span>/,
    );

    // Structured cards & preserved E2E selectors/labels
    expect(html).toContain("contributor-manager");
    expect(html).toContain("contributor-row");
    expect(html).toContain("contributor-public");
    expect(html).toContain('data-published="true"');
    expect(html).toContain("Public Contributor");
    expect(html).toContain("Hidden Contributor");
    expect(html).toContain("https://osu.ppy.sh/users/359001");
    expect(html).toContain("Move contributor 1 up");
    expect(html).toContain("Move contributor 2 down");
    expect(html).toContain("Add contributor");
    expect(html).toContain("Save contributors");
  });

  it("highlights duplicate osu! IDs and renders empty state when directory has no entries", () => {
    const duplicate = sampleDirectory();
    duplicate.entries[1].osuId = 359001;
    const dupHtml = render(duplicate);
    expect(dupHtml).toContain('data-duplicate="true"');
    expect(dupHtml).toContain("Duplicate osu! ID");
    expect(dupHtml).toContain("1 duplicate osu! IDs");

    const emptyHtml = render({ id: 1, revision: 0, entries: [] });
    expect(emptyHtml).toContain("No contributors");
    expect(emptyHtml).not.toContain('aria-label="Search contributors"');
  });
});
