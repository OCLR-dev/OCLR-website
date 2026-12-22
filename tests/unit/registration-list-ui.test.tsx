import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import en from "../../messages/en";
import { RegistrationExport } from "../../src/components/registration-export";
import { RegistrationList } from "../../src/components/registration-list";

vi.mock("@/i18n/server", async () => {
  const { createTranslator } = await import("next-intl");
  const { appTranslator } = await import("../../src/i18n/translate");
  const translator = appTranslator(
    createTranslator({ locale: "en", messages: en, namespace: "ui" }),
    "en",
  );
  return {
    getAppTranslations: async () => translator,
  };
});

vi.mock("@/lib/auth/page", () => ({
  authorizedPage: <T,>(fn: () => Promise<T>) => fn(),
}));

vi.mock("@/lib/auth/staff", () => ({
  staffAccess: async () => [{ role: "admin", editionSlug: "s11" }],
  canRead: () => true,
  permits: () => true,
}));

vi.mock("@/lib/content", () => ({
  getEdition: async () => ({ slug: "s11" }),
  getEditionChoices: async () => [{ slug: "s11", name: "OCLR S11" }],
}));

vi.mock("@/lib/staff-registration-reads", () => ({
  listApplications: async () => ({
    total: 32,
    filters: { q: "Kira", edition: "s11", status: "pending", page: 1 },
    rows: [
      {
        id: "reg-1",
        userId: 4504101,
        username: "Kira_S11",
        editionSlug: "s11",
        status: "pending",
        createdAt: new Date("2026-11-28T14:22:00Z"),
        updatedAt: new Date("2026-11-28T14:22:00Z"),
      },
      {
        id: "reg-2",
        userId: 7812390,
        username: "MochiWave",
        editionSlug: "s11",
        status: "accepted",
        createdAt: new Date("2026-11-27T09:10:00Z"),
        updatedAt: new Date("2026-11-27T09:10:00Z"),
      },
    ],
  }),
}));

vi.mock("../../src/components/manual-registration", () => ({
  ManualRegistration: () => <button type="button">Add registrant</button>,
}));

vi.mock("../../src/components/bulk-manual-registration", () => ({
  BulkManualRegistration: () => (
    <button type="button">Batch add registrants</button>
  ),
}));

vi.mock("../../src/components/player-rating-import", () => ({
  PlayerRatingImport: () => <button type="button">Import ETX ratings</button>,
}));

describe("RegistrationList UI", () => {
  it("renders command action bar, 1-click status tabs, search toolbar with clear link, export hint, compact table, and pagination", async () => {
    const element = await RegistrationList({
      actor: {
        osuId: 1,
        username: "Organizer",
      },
      editionSlug: "s11",
      filtersInput: { q: "Kira", status: "pending" },
    });
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        {element}
      </NextIntlClientProvider>,
    );

    // Command bar & actions contract
    expect(html).toContain("32 matching applications");
    expect(html).toContain("registration-review-actions");
    expect(html).toContain("Add registrant");
    expect(html).toContain("Batch add registrants");
    expect(html).toContain("Exports 32 matching applications");
    expect(html).toContain("Export CSV");

    // 1-click status tabs preserving query q=Kira
    expect(html).toContain('aria-label="Filter by status"');
    expect(html).toContain('aria-current="page"');
    expect(html).toContain(
      "/admin/tournaments/s11/registrations?q=Kira&amp;status=withdrawn",
    );

    // Search form keeps hidden status, Filter submit, Clear link, and range readout
    expect(html).toContain('name="status" value="pending"');
    expect(html).toContain(">Filter</button>");
    expect(html).toContain(">Clear</a>");
    expect(html).toContain("Showing 1–2 of 32");

    // Dense table preserves exact cells, status badges, and accessible Review links
    expect(html).toContain("Kira_S11");
    expect(html).toContain("4504101");
    expect(html).toContain("badge status-pending");
    expect(html).toContain("badge status-accepted");
    expect(html).toContain("/admin/tournaments/s11/registrations/reg-1");

    // Structured pagination footer
    expect(html).toContain("Page 1 of 2");
    expect(html).toContain("Next →");
  });

  it("renders RegistrationExport summary hint when provided", () => {
    const html = renderToStaticMarkup(
      <RegistrationExport
        label="Export registrations"
        summaryHint="Exports 12 matching applications"
        links={[
          { label: "Export CSV", href: "/api/admin/registrations/export" },
        ]}
      />,
    );
    expect(html).toContain("registration-export-hint");
    expect(html).toContain("Exports 12 matching applications");
    expect(html).toContain("Export CSV");
  });
});
