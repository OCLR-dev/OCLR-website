import React from "react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import { RefereePanel } from "../../src/components/referee-panel";
import { RoundKeyRulesEditor } from "../../src/components/round-key-rules-editor";
import { createDefaultRefereeKeyRulesTemplate } from "../../src/lib/referee-key-rules-model";
import { changedWorkspace } from "../components/referee-panel-data";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

describe("referee key rules UI views", () => {
  it("renders the bottom-left key rules launcher with the saved rule count in RefereePanel", () => {
    vi.stubGlobal("React", React);
    try {
      const data = changedWorkspace(false);
      data.keyRules = createDefaultRefereeKeyRulesTemplate();
      data.keyRulesRevision = 2;
      const html = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <RefereePanel data={data} slug="test-cup" />
        </NextIntlClientProvider>,
      );
      expect(html).toContain("Key rules");
      expect(html).toContain(">7<");
      expect(html).toContain('aria-expanded="false"');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("renders the RoundKeyRulesEditor draft notice when unsaved and saved items in exact order", () => {
    vi.stubGlobal("React", React);
    try {
      const emptyHtml = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <RoundKeyRulesEditor
            slug="test-cup"
            initial={{ roundId: "round-1", revision: 0, items: [] }}
          />
        </NextIntlClientProvider>,
      );
      expect(emptyHtml).toContain("No key rules are saved for this round yet.");
      expect(emptyHtml).toContain("Load organizer template");
      expect(emptyHtml).not.toContain("Update organizer template");

      const ordered = [
        { id: "second", title: "FM", content: "At least 1 HD and 1 HR." },
        { id: "first", title: "Timer", content: "Ban 60s / Pick 90s." },
      ];
      const savedHtml = renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <RoundKeyRulesEditor
            slug="test-cup"
            initial={{ roundId: "round-1", revision: 3, items: ordered }}
            template={{ revision: 0, items: createDefaultRefereeKeyRulesTemplate() }}
          />
        </NextIntlClientProvider>,
      );
      expect(savedHtml).toContain("Saved (2 items · v3)");
      expect(savedHtml).toContain("Update organizer template");
      expect(savedHtml.indexOf('value="FM"')).toBeLessThan(
        savedHtml.indexOf('value="Timer"'),
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
