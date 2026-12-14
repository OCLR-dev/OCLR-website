import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { describe, expect, it } from "vitest";
import en from "../../messages/en";
import { ChessCanvas } from "../../src/app/amusement/chess/workspace";

describe("OCL Chess floating HUD UI", () => {
  it("renders floating HUD controls, full-bleed canvas stage, and clean swatches", () => {
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <ChessCanvas />
      </NextIntlClientProvider>,
    );

    expect(html).toContain("chess-hud-bar");
    expect(html).toContain("chess-stage");
    expect(html).toContain("chess-viewport");
    expect(html).toContain('aria-label="Shared pixel canvas"');
    expect(html).toContain('aria-label="Zoom out"');
    expect(html).toContain('aria-label="Zoom in"');
    expect(html).toContain(">Grid</button>");
    expect(html).toContain("chess-selection-fill");
    expect(html).toContain('aria-label="Pixel color"');
    expect(html).toContain('aria-label="1: #FFFFFF"');
    expect(html).toContain('aria-label="16: #820080"');
    expect(html).not.toContain(">16</button>");
    expect(html).toContain("Confirm pixel");
    expect(html).toContain('role="status"');
    expect(html).toContain("Loading…");
  });
});
