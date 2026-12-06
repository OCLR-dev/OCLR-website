import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PlayerClassBadge } from "../../src/components/player-class-badge";
import { PLAYER_CLASS_POLICY } from "../../src/lib/player-class";
import en from "../../messages/en";
import zhHans from "../../messages/zh-Hans";
import zhHant from "../../messages/zh-Hant";

beforeEach(() => vi.stubGlobal("React", React));
afterEach(() => vi.unstubAllGlobals());

function badge(locale: string, messages: typeof en, showNotes = true) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="UTC">
      <PlayerClassBadge
        classification={{
          category: "WR",
          code: "WCW",
          policy: PLAYER_CLASS_POLICY,
        }}
        showNotes={showNotes}
      />
    </NextIntlClientProvider>,
  );
}

it.each([true, false])(
  "uses the English abbreviation with the full name available (showNotes=%s)",
  (showNotes) => {
    const html = badge("en", en, showNotes);
    expect(html).toContain("<span>WCW</span>");
    expect(html).not.toContain(`<span>${en.ui.player_class_WCW}</span>`);
    if (showNotes) {
      expect(html).not.toContain(`title="${en.ui.player_class_WCW}"`);
      expect(html).toContain(
        `${en.ui.player_class_WCW} (${en.ui.player_class_WR}) · WCW</p>`,
      );
    } else {
      expect(html).toContain(`title="${en.ui.player_class_WCW}"`);
    }
  },
);

it.each([
  ["zh-Hans", zhHans],
  ["zh-Hant", zhHant],
] as const)("preserves the localized badge name in %s", (locale, messages) => {
  const html = badge(locale, messages);
  expect(html).toContain(`<span>${messages.ui.player_class_WCW}</span>`);
  expect(html).not.toContain("<span>WCW</span>");
});
