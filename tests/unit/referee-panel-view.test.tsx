import React from "react";
import { NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import en from "../../messages/en";
import { RefereePanel } from "../../src/components/referee-panel";
import { changedWorkspace } from "../components/referee-panel-data";

it("reserves the dependency withdrawal prompt for fixtures without approved results", () => {
  vi.stubGlobal("React", React);
  try {
    const data = changedWorkspace(true);
    const render = () =>
      renderToStaticMarkup(
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <RefereePanel data={data} slug="test-cup" />
        </NextIntlClientProvider>,
      );
    expect(render()).toContain(
      "Withdraw recorded steps before confirming changed dependencies.",
    );

    data.fixture.hasApprovedResult = true;
    const approved = render();
    expect(approved).toContain("Approved result");
    expect(approved).toContain("Referee records");
    expect(approved).not.toContain('id="referee-dependencies"');
  } finally {
    vi.unstubAllGlobals();
  }
});
