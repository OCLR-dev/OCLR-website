import { NextIntlClientProvider } from "next-intl";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import { MappoolView } from "../../src/components/mappool-view";
import {
  categoryNames,
  fmModeNames,
  slotLabel,
} from "../../src/lib/mappool-model";
import { syntheticPublicPools } from "../fixtures/public-mappools";

describe("non-translatable osu! mod terminology", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps approved names and slot labels literal without changing Chinese pool terminology", () => {
    expect(categoryNames).toEqual({
      NM: "No Mod",
      HD: "Hidden",
      DT: "Double Time",
      HR: "Hard Rock",
      FM: "FM",
      TB: "Tie Breaker",
    });
    expect(fmModeNames).toEqual({
      free_mod: "Free Mod",
      force_mod: "Force Mod",
    });
    for (const [locale, catalog] of [
      ["zh-Hans", hans],
      ["zh-Hant", hant],
    ] as const) {
      for (const [key, source] of Object.entries(en.ui)) {
        const translated = catalog.ui[key as keyof typeof catalog.ui];
        if (/Free Mod|Force Mod/.test(source)) {
          expect(translated).not.toMatch(/自由模[组組]|[强強]制模[组組]/);
          for (const name of ["Free Mod", "Force Mod"])
            if (source.includes(name)) expect(translated).toContain(name);
        }
        if (source === "Mappools")
          expect(translated).toBe(locale === "zh-Hans" ? "图池" : "圖池");
      }
    }
    expect(slotLabel("TB", 1)).toBe("TB");
    expect(slotLabel("NM", 2)).toBe("NM2");
  });

  it("renders Hidden literally in the Chinese mappool heading and caption", () => {
    vi.stubGlobal("React", React);
    const pool = syntheticPublicPools[0];
    const html = renderToStaticMarkup(
      <NextIntlClientProvider locale="zh-Hans" messages={hans} timeZone="UTC">
        <MappoolView pool={pool} />
      </NextIntlClientProvider>,
    );
    expect(html).toMatch(/<h2[^>]*>HD Hidden<\/h2>/);
    expect(html).toContain(`${pool.name}: HD / Hidden`);
  });
});
