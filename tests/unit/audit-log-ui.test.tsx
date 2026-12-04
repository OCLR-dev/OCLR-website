import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import {
  auditActionTone,
  AuditErrorView,
  AuditLogView,
} from "../../src/components/audit-log-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () => english,
}));

const sampleData = {
  total: 28,
  filters: {
    module: "tournament" as const,
    edition: "test-cup",
    actor: "60001",
    action: "tournament_general",
    from: "2026-01-02",
    to: "2026-01-02",
    page: 1,
  },
  rows: [
    {
      id: "ev-1",
      module: "tournament",
      timestamp: "2026-01-02T12:00:00Z",
      action: "tournament_general",
      entityType: "tournament",
      entityId: "test-cup",
      actorId: 60001,
      username: "AdminUser",
      edition: "test-cup",
      before: { name: "Old" },
      after: { name: "New 1" },
      details: { source: "settings" },
    },
    {
      id: "ev-2",
      module: "developer_api",
      timestamp: "2026-01-01T08:30:00Z",
      action: "developer_token_revoke",
      entityType: "developer_token",
      entityId: "tok_1",
      actorId: null,
      username: null,
      edition: null,
      before: null,
      after: null,
      details: { token: "[redacted]" },
    },
  ],
};

describe("admin audit log UI", () => {
  it("classifies semantic action tones", () => {
    expect(auditActionTone("developer_token_revoke")).toBe("danger");
    expect(auditActionTone("mappool_publish")).toBe("create");
    expect(auditActionTone("captain_appoint")).toBe("warn");
    expect(auditActionTone("tournament_general")).toBe("update");
  });

  it("renders audit summary, active filter chips, diff rows, raw JSON, and pagination contracts", () => {
    const html = renderToStaticMarkup(
      <AuditLogView
        data={sampleData}
        editions={[{ slug: "test-cup", name: "OCLR Test Cup" }]}
        tr={english}
      />,
    );
    expect(html).toContain("<h1>Audit log</h1>");
    expect(html).toContain('aria-label="Audit modules"');
    expect(html).toContain('aria-label="Audit events"');
    expect(html).toContain("28 events  · Page 1");
    expect(html).toContain("Tournament: OCLR Test Cup");
    expect(html).toContain("Actor ID: 60001");
    expect(html).toContain("Action: tournament_general");
    expect(html).toContain("UTC dates: 2026-01-02 → 2026-01-02");
    expect(html).toContain("More filters");
    expect(html).toContain("Reset filters");
    expect(html).toContain('class="audit-event');
    expect(html).toContain("1 change");
    expect(html).toContain("1 changed field");
    expect(html).toContain('class="detail-list');
    expect(html).toContain("Old</span> → <span");
    expect(html).toContain("New 1</span>");
    expect(html).toContain("Raw details (redacted)");
    expect(html).toContain('class="audit-json');
    expect(html).toContain("Global");
    expect(html).toContain("System / removed account");
    expect(html).toContain("No before/after changes recorded.");
    expect(html).toContain("Next →");
    expect(html).not.toContain("← Previous");
  });

  it("renders empty state and error recovery banner", () => {
    const emptyHtml = renderToStaticMarkup(
      <AuditLogView
        data={{
          total: 0,
          filters: {
            module: "",
            edition: "",
            actor: "",
            action: "",
            from: "",
            to: "",
            page: 1,
          },
          rows: [],
        }}
        editions={[]}
        tr={english}
      />,
    );
    expect(emptyHtml).toContain("No matching audit events.");
    expect(emptyHtml).toContain("No extra filters");
    expect(emptyHtml).not.toContain("Reset filters");

    const errorHtml = renderToStaticMarkup(
      <AuditErrorView message="Check the audit filters." tr={english} />,
    );
    expect(errorHtml).toContain('role="alert"');
    expect(errorHtml).toContain("Check the audit filters.");
    expect(errorHtml).toContain("Reset audit filters");
  });
});
