import {
  currentExChapter,
  seasonCommunity,
} from "../../src/lib/season-community";
import { describe, expect, it } from "vitest";
import { createTranslator } from "next-intl";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import { appTranslator } from "../../src/i18n/translate";
import { wikiArticles } from "../../src/lib/wiki-articles";
describe("localized Wiki navigation guidance", () => {
  it.each([
    ["en", en],
    ["zh-Hans", hans],
    ["zh-Hant", hant],
  ] as const)(
    "matches the header entry in %s without translating literal content",
    (locale, catalog) => {
      const native = createTranslator({
        locale,
        messages: catalog.ui,
        onError(error) {
          throw error;
        },
      });
      const tr = appTranslator(
        (key, values) => native(key as keyof typeof catalog.ui, values),
        locale,
      );
      const article = wikiArticles(tr, "s11")[0];
      const item = article.sections.find((section) => section.id === "journey")!
        .items![0];
      const community = article.sections.find(
        (section) => section.id === "community",
      )!.paragraphs!;
      const sentence = community[2] as string;
      expect(item).toContain(tr("Information page"));
      expect(sentence).toContain(tr("Information page"));
      expect(item + sentence).not.toContain("{informationPage}");
      if (locale !== "en")
        expect(item + sentence).not.toContain("Information page");
      expect(community[0]).toEqual([
        { label: "QQ群：926872640", href: seasonCommunity("s11").qq?.href },
      ]);
      expect((community[1] as unknown[])[1]).toEqual({
        label: "https://discord.gg/graS4RJHjM",
        href: "https://discord.gg/graS4RJHjM",
      });
      expect(article.title).toBe("认识 OCLR");
    },
  );
});

it("does not carry a previous QQ invitation into another season and matches the published EX chapter", () => {
  expect(seasonCommunity("s12").qq).toBeUndefined();
  expect(seasonCommunity("s11", { qq: null, discord: null })).toEqual({
    qq: undefined,
    discord: undefined,
  });
  const custom = {
    qq: { id: "123456", href: "https://qm.qq.com/q/abc" },
    discord: "https://discord.com/invite/season12",
  };
  expect(seasonCommunity("s12", custom)).toEqual(custom);
  expect(seasonCommunity("s11", {})).toEqual(seasonCommunity("s11"));
  const edition = {
    slug: "s12",
    name: "Synthetic",
    eligibility: "Minimum rank",
    rules: {
      version: "v1",
      sections: [
        { heading: "Extra", body: "..." },
        { heading: "EX 模式", body: "..." },
      ],
    },
  };
  expect(currentExChapter(edition)?.href).toBe("/tournaments/s12#rules-3");
  expect(currentExChapter({ ...edition, eligibility: null })?.href).toBe(
    "/tournaments/s12#rules-2",
  );
  expect(currentExChapter({ ...edition, rules: null })).toBeUndefined();
});
