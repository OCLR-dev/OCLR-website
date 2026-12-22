import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { TournamentEditor } from "../../src/components/tournament-editor";
import { edition } from "../fixtures/edition";

let currentSection: string | null = null;

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
  useSearchParams: () => ({
    get: (key: string) => (key === "section" ? currentSection : null),
  }),
}));

type Workspace = Parameters<typeof TournamentEditor>[0]["data"];

function sampleWorkspace(): Workspace {
  return {
    edition: {
      ...edition,
      slug: "s11",
      name: "OCLR Season 11",
      season: "S11",
      status: "live",
      published: true,
      defaultAppearance: "skyline-pop",
      rosterCapacity: 6,
      coachesEnabled: true,
      ezScoreMultiplier: 1.75,
      branding: {
        logo: "/oclr-s11-square-logo.webp",
        background: "/oclr-s11-website-background.webp",
        keyVisual: "/oclr-s11-key-visual.webp",
      },
      rules: {
        version: "s11-rules-v2",
        sections: [{ heading: "Eligibility", body: "Verified players only." }],
      },
      registration: {
        enabled: true,
        opensAt: "2026-10-01T04:00:00.000Z",
        closesAt: "2026-10-20T15:59:00.000Z",
        withdrawUntil: null,
        questions: [
          {
            id: "q_intro",
            label: "Self introduction",
            required: true,
            type: "text",
            maxLength: 500,
          },
        ],
        publicIntroductionQuestionId: "q_intro",
      },
      schedule: [
        {
          kind: "draft",
          label: "draft",
          at: "2026-10-25T12:00:00.000Z",
        },
      ],
    },
    revision: 18,
    applications: 32,
    registrationPaused: false,
    readiness: [
      { label: "Tournament identity", ready: true },
      { label: "Privacy configuration", ready: true },
      { label: "Rules release", ready: false },
    ],
  };
}

function renderEditor(
  data: Workspace,
  options?: {
    section?: string;
    canDeleteDraft?: boolean;
    discord?: Parameters<typeof TournamentEditor>[0]["discord"];
  },
) {
  currentSection = options?.section ?? null;
  return renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <TournamentEditor
        data={data}
        canDeleteDraft={options?.canDeleteDraft}
        discord={options?.discord}
      />
    </NextIntlClientProvider>,
  );
}

describe("TournamentEditor redesigned UI", () => {
  beforeEach(() => vi.stubGlobal("React", React));
  afterEach(() => vi.unstubAllGlobals());

  it("reviews the copied text question before public use in the new season", () => {
    const data = sampleWorkspace();
    data.edition.registration = {
      ...data.edition.registration!,
      enabled: false,
      publicIntroductionQuestionId: null,
    };
    data.edition.introductionTemplateId = "q_intro";
    const html = renderEditor(data, { section: "registration" });
    expect(html).toContain('value="q_intro" selected=""');
    expect(html).toContain("I confirm that accepted players");
  });

  it("opens settings with section tabs and consolidated general cards", () => {
    const html = renderEditor(sampleWorkspace());

    expect(html).not.toContain('aria-label="Settings overview"');
    expect(html).toContain('role="tablist" aria-label="Tournament settings"');
    expect(html).toContain("general-settings");
    expect(html).toContain("settings-artwork-grid");
    expect(html).toContain("settings-save");
    expect(html).toContain("Saved settings");
    expect(html).toContain("Save general settings");
    expect(html).toContain("Enable coaches for this tournament");

    // Default appearance is inside Artwork & branding (before Teams)
    const artworkIdx = html.indexOf("Artwork &amp; branding");
    const appearanceIdx = html.indexOf(
      "Default tournament appearance",
      artworkIdx,
    );
    const teamsIdx = html.indexOf(">Teams<");
    expect(artworkIdx).toBeGreaterThan(-1);
    expect(appearanceIdx).toBeGreaterThan(artworkIdx);
    expect(teamsIdx).toBeGreaterThan(appearanceIdx);
  });

  it("renders readiness checklist and draft deletion danger zone on publication section", () => {
    const draft = sampleWorkspace();
    draft.edition = {
      ...edition,
      slug: "s12-draft",
      name: "S12 Draft",
      summary: "",
      season: null,
      published: false,
      status: "upcoming",
      branding: { logo: null, background: null, keyVisual: null },
      rules: null,
      eligibility: null,
      registration: null,
      schedule: [],
    };
    const html = renderEditor(draft, {
      section: "publication",
      canDeleteDraft: true,
    });

    expect(html).toContain("Private draft");
    expect(html).toContain("Readiness checklist");
    expect(html).toContain("Needs setup");
    expect(html).toContain("Delete unused draft");
    expect(html).toContain("Publish tournament");
  });

  it("renders flattened Discord channel cards and structured recent deliveries", () => {
    const html = renderEditor(sampleWorkspace(), {
      section: "discord",
      discord: {
        available: true,
        configured: true,
        enabled: true,
        proposalConfigured: false,
        proposalsEnabled: false,
        locale: "zh-Hant",
        revision: 4,
        attentionCount: 0,
        recent: [
          {
            kind: "result",
            fixtureId: "fix-1",
            fixtureLabel: "RO16 Match #1",
            status: "sent",
            failure: null,
          },
        ],
      },
    });

    expect(html).toContain("Discord notifications");
    expect(html).toContain("Match result channel");
    expect(html).toContain("Captains’ channel");
    expect(html).toContain("Not configured");
    expect(html).toContain("Recent Discord deliveries");
    expect(html).toContain("RO16 Match #1");
  });
});
