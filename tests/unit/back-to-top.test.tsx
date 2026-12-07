import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { english } from "../../src/i18n/translate";

vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () => english,
}));

vi.mock("next/image", () => ({
  default: (
    props: React.ImgHTMLAttributes<HTMLImageElement> & {
      unoptimized?: boolean;
    },
  ) => {
    const rest = { ...props };
    delete rest.unoptimized;
    return React.createElement("img", { ...rest, alt: rest.alt ?? "" });
  },
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/tournaments/s11/mappools",
  useSearchParams: () => new URLSearchParams(),
}));

import {
  BACK_TO_TOP_THRESHOLD,
  scrollPageToTop,
  shouldShowBackToTop,
  SiteBackToTop,
} from "../../src/components/back-to-top";
import { SiteFrame } from "../../src/components/site-frame";

describe("SiteBackToTop", () => {
  beforeEach(() => {
    vi.stubGlobal("React", React);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("shows only once scroll position reaches the threshold", () => {
    expect(shouldShowBackToTop(-10)).toBe(false);
    expect(shouldShowBackToTop(0)).toBe(false);
    expect(shouldShowBackToTop(BACK_TO_TOP_THRESHOLD - 1)).toBe(false);
    expect(shouldShowBackToTop(BACK_TO_TOP_THRESHOLD)).toBe(true);
    expect(shouldShowBackToTop(960)).toBe(true);
    expect(shouldShowBackToTop(Number.NaN)).toBe(false);
  });

  it("scrolls smoothly by default and immediately when reduced motion is preferred", () => {
    const scrollTo = vi.fn();
    scrollPageToTop({
      scrollTo,
      matchMedia: () => ({ matches: false }) as MediaQueryList,
    });
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "smooth" });

    scrollTo.mockClear();
    scrollPageToTop({
      scrollTo,
      matchMedia: () => ({ matches: true }) as MediaQueryList,
    });
    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: "auto" });
  });

  it("renders on shared pages and hides on broadcast/presenter overlays", () => {
    const publicHtml = renderToStaticMarkup(
      <SiteBackToTop path="/tournaments/s11/mappools" query={null} />,
    );
    expect(publicHtml).toContain('aria-label="Back to top"');
    expect(publicHtml).toContain('data-back-to-top="hidden"');
    expect(publicHtml).toContain('aria-hidden="true"');
    expect(publicHtml).toContain('tabindex="-1"');

    const chatPageHtml = renderToStaticMarkup(
      <SiteBackToTop path="/tournaments/s11/chat" query={null} />,
    );
    expect(chatPageHtml).toContain('aria-label="Back to top"');

    const overlayHtml = renderToStaticMarkup(
      <SiteBackToTop path="/tournaments/s11/draft/overlay" query={null} />,
    );
    expect(overlayHtml).toBe("");

    const presenterHtml = renderToStaticMarkup(
      <SiteBackToTop
        path="/tournaments/s11/draft"
        query={new URLSearchParams("presenter=1")}
      />,
    );
    expect(presenterHtml).toBe("");
  });

  it("renders Ask Liru before Back to top inside SiteFrame", () => {
    const html = renderToStaticMarkup(
      <SiteFrame
        chatEditions={[
          { slug: "s11", name: "Season 11", season: "11", status: "live" },
        ]}
        chatViewer={null}
      >
        <main>Content</main>
      </SiteFrame>,
    );
    const liruIndex = html.indexOf('aria-label="Ask Liru"');
    const backToTopIndex = html.indexOf('aria-label="Back to top"');
    expect(liruIndex).toBeGreaterThan(-1);
    expect(backToTopIndex).toBeGreaterThan(liruIndex);
  });
});
