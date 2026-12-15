import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";
import { SiteAppearanceForm } from "../../src/components/site-appearance-form";
import { SiteChatPromptForm } from "../../src/components/site-chat-prompt-form";
import { OsuImageSettings } from "../../src/components/osu-image-settings";
import { StaffReadOnlyContext } from "../../src/components/staff-read-only";
import {
  publicAppearances,
  seasonAppearances,
} from "../../src/lib/preferences";
import { chatPromptLimit } from "../../src/lib/chat-prompt-contract";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () => english,
}));

describe("admin site settings UI", () => {
  it("renders public appearance swatches synced with the Design select and excludes season themes", () => {
    const html = renderToStaticMarkup(
      <SiteAppearanceForm initialAppearance="cute-pastel" revision={4} />,
    );
    expect(html).toContain('aria-label="Design"');
    expect(html).toContain("Active: Cute pastel");
    expect(html).toMatch(/<button type="submit"[^>]*disabled=""[^>]*>Save</);
    expect(html.match(/<option /g)).toHaveLength(publicAppearances.length);
    expect(html.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(html.match(/aria-pressed="(true|false)"/g)).toHaveLength(
      publicAppearances.length,
    );
    for (const season of seasonAppearances) {
      expect(html).not.toContain(`value="${season}"`);
    }
  });

  it("enables Save and flags unsaved changes when a legacy season default falls back to Original design", () => {
    const html = renderToStaticMarkup(
      <SiteAppearanceForm initialAppearance="prism-overture" revision={7} />,
    );
    expect(html).toContain("Unsaved changes");
    expect(html).toMatch(/<option value="default" selected="">/);
    expect(html).not.toMatch(
      /<button type="submit"[^>]*disabled=""[^>]*>Save</,
    );
  });

  it("disables appearance controls in read-only staff mode", () => {
    const html = renderToStaticMarkup(
      <StaffReadOnlyContext.Provider value={true}>
        <SiteAppearanceForm initialAppearance="default" revision={1} />
      </StaffReadOnlyContext.Provider>,
    );
    expect(html).toContain('class="staff-readonly-fields" disabled=""');
  });

  it("renders Liru chat settings with live counter, reset action, and token presets", () => {
    const customHtml = renderToStaticMarkup(
      <SiteChatPromptForm
        initial={{
          prompt: "Stay concise and helpful.",
          maxOutputTokens: 4096,
          revision: 2,
        }}
      />,
    );
    expect(customHtml).toContain("Liru chat settings");
    expect(customHtml).toMatch(
      /<button type="button"[^>]*>Sync the latest website information<\/button>/,
    );
    expect(customHtml).toContain("Custom prompt");
    expect(customHtml).toContain("Reset to blank");
    expect(customHtml).toContain(`25 / ${chatPromptLimit.toLocaleString()}`);
    expect(customHtml).toContain("2048 (default)");
    expect(customHtml).toMatch(/aria-pressed="true">4096<\/button>/);

    const defaultHtml = renderToStaticMarkup(
      <SiteChatPromptForm
        initialIndex={{
          status: "running",
          updated: 12,
          removed: 0,
          failed: 0,
          pending: 0,
          artwork: {
            retryOnly: false,
            skipped: 1,
            issues: [
              { edition: "s1", image: "988", stage: "download",
                reason: "missing_image", skipped: true, upstreamStatus: 404 },
            ],
          },
          startedAt: "2026-01-01T00:00:00.000Z",
          finishedAt: null,
        }}
        initial={{
          prompt: "",
          maxOutputTokens: 2048,
          revision: 1,
        }}
      />,
    );
    expect(defaultHtml).toContain("Built-in default");
    expect(defaultHtml).toMatch(
      /<button type="button"[^>]*disabled=""[^>]*>In progress<\/button>/,
    );
    expect(defaultHtml).toContain("Unavailable <b>1</b>");
    expect(defaultHtml).toContain("download · missing_image · 404");
    expect(defaultHtml).toMatch(/disabled="">Retry · Beatmap backgrounds/);
    expect(defaultHtml).not.toContain("Reset to blank");
    expect(defaultHtml).toMatch(
      /aria-pressed="true">2048 \(default\)<\/button>/,
    );
  });

  it("renders avatar and beatmap background cache policy cards", () => {
    const avatarHtml = renderToStaticMarkup(
      <OsuImageSettings
        initial={{
          kind: "avatar",
          ttlHours: 168,
          capacityMiB: 256,
          revision: 3,
        }}
      />,
    );
    expect(avatarHtml).toContain("osu! avatars");
    expect(avatarHtml).toMatch(/<input[^>]*min="1" max="8760"[^>]*value="168"/);
    expect(avatarHtml).toMatch(/<input[^>]*min="8" max="2048"[^>]*value="256"/);
    expect(avatarHtml).toContain("Refresh all avatars");
    expect(avatarHtml).toContain("Cache lifetime (hours)");
    expect(avatarHtml).toContain("Capacity limit (MiB)");
    expect(avatarHtml).toMatch(
      /<button type="submit"[^>]*disabled=""[^>]*>Save settings</,
    );

    const backgroundHtml = renderToStaticMarkup(
      <OsuImageSettings
        initial={{
          kind: "background",
          ttlHours: 72,
          capacityMiB: 512,
          revision: 5,
        }}
      />,
    );
    expect(backgroundHtml).toContain("Beatmap backgrounds");
    expect(backgroundHtml).toMatch(/<input[^>]*min="1" max="8760"[^>]*value="72"/);
    expect(backgroundHtml).toMatch(/<input[^>]*min="8" max="2048"[^>]*value="512"/);
    expect(backgroundHtml).toContain("Refresh all backgrounds");
  });
});
