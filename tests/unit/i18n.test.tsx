import { describe, expect, it } from "vitest";
import { createTranslator, NextIntlClientProvider } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import ts from "typescript";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import { readCatalog } from "../../scripts/i18n";
import { messageModule } from "../../scripts/i18n-modules";
import { defaultLocale, locales, readLocale } from "../../src/i18n/config";
import { contributionDescriptionOptions } from "../../src/i18n/contributor-descriptions";
import { matchReviewMessage } from "../../src/i18n/match-review";
import { useAppTranslations } from "../../src/i18n/shared";
import { appTranslator } from "../../src/i18n/translate";
import { readThemePreference } from "../../src/lib/preferences";
import { formatDate } from "../../src/lib/editions";
import { historicalOverviewSummary } from "../../src/lib/historical-archive";
import { dominanceTierDescription } from "../../src/lib/player-dominance-label";

describe("localized interface catalogs", () => {
  it("reuses bundled English messages when the provider omits them", () => {
    function Labels() {
      const tr = useAppTranslations();
      return (
        <p>
          {[
            tr.locale,
            tr("Skip to content"),
            tr("Pick committed to Synthetic."),
            tr("Authored text"),
          ].join(" / ")}
        </p>
      );
    }
    const render = (locale: "en" | "zh-Hant", messages: typeof en) =>
      renderToStaticMarkup(
        <NextIntlClientProvider
          locale={locale}
          timeZone="UTC"
          messages={messages}
        >
          <Labels />
        </NextIntlClientProvider>,
      );
    const english = render("en", en);
    expect(english).toContain(
      "en / Skip to content / Pick committed to Synthetic. / Authored text",
    );
    expect(render("en", { ui: {} })).toBe(english);
    const traditional = render("zh-Hant", hant);
    expect(traditional).toContain(
      "zh-Hant / 跳至主要內容 / 已為 Synthetic 確認選人。 / Authored text",
    );
  });
  it("separates dominance faction, layer and literal branch codes in each language", () => {
    for (const [locale, catalog, expected] of [
      [
        "en",
        en,
        [
          "Faction A · Layer 7 · Branch LBADB",
          "Faction AA · Layer 12 · Branch a[AA]",
          "Faction a · Layer 1",
          "Faction A · Layer 1 · Cycle member α",
          "Isolated player",
          "Concealed player",
        ],
      ],
      [
        "zh-Hans",
        hans,
        [
          "第A派系·第7层·分支LBADB",
          "第AA派系·第12层·分支a[AA]",
          "第a派系·第1层",
          "第A派系·第1层·环内α",
          "孤点",
          "隐点",
        ],
      ],
      [
        "zh-Hant",
        hant,
        [
          "第A派系·第7層·分支LBADB",
          "第AA派系·第12層·分支a[AA]",
          "第a派系·第1層",
          "第A派系·第1層·環內α",
          "孤點",
          "隱點",
        ],
      ],
    ] as const) {
      const native = createTranslator({ locale, messages: catalog.ui });
      const tr = appTranslator(
        (key, values) => native(key as keyof typeof en.ui, values),
        locale,
      );
      expect(
        [
          { factionCode: "A", level: 7, branch: "LBADB" },
          { factionCode: "AA", level: 12, branch: "a[AA]" },
          { factionCode: "a", level: 1, branch: "" },
          { factionCode: "A", level: 1, branch: "", cycleLabel: "α" },
          { factionCode: "", level: null, branch: "" },
          { factionCode: "", level: null, branch: "", concealed: true },
        ].map((node) => dominanceTierDescription(node, tr)),
      ).toEqual(expected);
    }
  });
  it("looks up saved contributor descriptions in each language", () => {
    const savedDescriptions = [
      "Contribute to OCLR historical data discovery",
      "Contribute code to the OCLR website",
      "Contribute testing to the OCLR website",
      "Contribute design to the OCLR website",
      "Provide SIP API for the OCLR website",
    ];
    for (const [locale, catalog, expected] of [
      ["en", en, savedDescriptions],
      [
        "zh-Hans",
        hans,
        [
          "历史资料发掘",
          "网站代码贡献",
          "网站测试贡献",
          "网站设计贡献",
          "提供网站 SIP API",
        ],
      ],
      [
        "zh-Hant",
        hant,
        [
          "歷史資料發掘",
          "網站程式碼貢獻",
          "網站測試貢獻",
          "網站設計貢獻",
          "提供網站 SIP API",
        ],
      ],
    ] as const) {
      const native = createTranslator({ locale, messages: catalog.ui });
      const tr = appTranslator(
        (key, values) => native(key as keyof typeof en.ui, values),
        locale,
      );
      const options = contributionDescriptionOptions(tr);
      expect(
        savedDescriptions.map((description) => options.get(description)),
      ).toEqual(expected);
      expect(options.has("Helped review the original records.")).toBe(false);
    }
  });
  it("localizes the standard archive caption across seasons and preserves authored summaries", () => {
    const native = createTranslator({ locale: "zh-Hans", messages: hans.ui });
    const tr = appTranslator(
      (key, values) => native(key as keyof typeof hans.ui, values),
      "zh-Hans",
    );
    for (const [index, years] of [
      "2018",
      "2019",
      "2019",
      "2020",
      "2020–2021",
      "2021",
      "2021–2022",
      "2023",
      "2023",
      "2025",
    ].entries()) {
      const season = index + 1;
      const prefix = `osu! Chinese League Rookie — Season ${season}${season === 5 ? " (OCLR β)" : ""}.`;
      const summary = `${prefix} ${years} 年歷史賽事歸檔。`;
      expect(historicalOverviewSummary(summary, tr)).toBe(
        `${prefix} ${years} 年历史赛事归档。`,
      );
      expect(historicalOverviewSummary(`${summary} 主辦附註。`, tr)).toBe(
        `${summary} 主辦附註。`,
      );
    }
  });
  it("uses the organizer-approved Simplified Chinese default with strict cookie allowlists", () => {
    expect(defaultLocale).toBe("zh-Hans");
    for (const locale of locales) expect(readLocale(locale)).toBe(locale);
    for (const invalid of [undefined, "../../private", "zh", "<script>"])
      expect(readLocale(invalid)).toBe("zh-Hans");
    expect(readThemePreference(undefined)).toBe("system");
    expect(readThemePreference("dark")).toBe("dark");
    expect(readThemePreference("invalid")).toBe("system");
  });
  it("uses the feature within nested routes to place new translations", () => {
    expect(
      messageModule("app/tournaments/[edition]/player/practice/page.tsx"),
    ).toBe("practice");
    expect(
      messageModule(
        "app/admin/tournaments/[edition]/matches/[fixtureId]/referee/page.tsx",
      ),
    ).toBe("referee");
    expect(messageModule("components/mappool-workbench.tsx")).toBe("mappool");
    expect(messageModule("components/player-relationships.tsx")).toBe(
      "players",
    );
    expect(messageModule("components/time-zone-picker.tsx")).toBe("shared");
  });
  it("has identical keys and valid ICU parameters in every language", () => {
    const english = readCatalog("en");
    const parameters = (text: string) =>
      [
        ...new Set([...text.matchAll(/\{(\w+)(?:,|\})/g)].map((m) => m[1])),
      ].sort();
    for (const [locale, catalog] of [
      ["en", en],
      ["zh-Hans", hans],
      ["zh-Hant", hant],
    ] as const) {
      const files = readCatalog(locale);
      expect(catalog.ui).toEqual(files.ui);
      expect(files.locations).toEqual(english.locations);
      const tr = createTranslator({
        locale,
        messages: catalog.ui,
        onError(error) {
          throw error;
        },
      });
      for (const [key, source] of Object.entries(en.ui)) {
        const message = catalog.ui[key as keyof typeof catalog.ui];
        expect(message.trim(), `${locale} ${source}`).not.toBe("");
        expect(parameters(message), `${locale} ${source}`).toEqual(
          parameters(source),
        );
        const values = Object.fromEntries(
          parameters(source).map((name) => [
            name,
            /count|Wins/.test(name) ? 2 : "Sample",
          ]),
        );
        expect(
          () => tr(key as keyof typeof catalog.ui, values),
          `${locale} ${source}`,
        ).not.toThrow();
      }
    }
  });
  it("registers every literal translation call instead of silently falling back", () => {
    const known = new Set<string>([
      ...Object.values(en.ui),
      ...Object.keys(en.ui),
    ]);
    const missing: string[] = [];
    const hardcoded: string[] = [];
    for (const name of readdirSync(resolve("src"), {
      recursive: true,
    }) as string[]) {
      if (!/\.tsx?$/.test(name)) continue;
      const source = ts.createSourceFile(
        name,
        readFileSync(resolve("src", name), "utf8"),
        ts.ScriptTarget.Latest,
        true,
        name.endsWith("tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
      );
      const walk = (node: ts.Node) => {
        if (ts.isJsxText(node)) {
          const text = node.text.trim().replace(/\s+/g, " ");
          if (
            /[a-zA-Z]{3}/.test(text) &&
            ![
              "UTC",
              "OCLR",
              "osu!", // Game branding on the compact sign-in control stays literal.
              "osu! Chinese League Rookie",
              "Muziyami", // Contributor identity, kept literal in every locale.
              "/tournaments/",
            ].includes(text) &&
            // Organizer-approved fixed English labels in the compact mappool.
            !(
              name.replaceAll("\\", "/") === "components/mappool-view.tsx" &&
              ["Time", "Mapper"].includes(text)
            )
          )
            hardcoded.push(`${name}: ${text}`);
        }
        if (
          ts.isCallExpression(node) &&
          node.expression.getText(source) === "tr" &&
          node.arguments[0] &&
          ts.isStringLiteral(node.arguments[0]) &&
          !known.has(node.arguments[0].text)
        )
          missing.push(`${name}: ${node.arguments[0].text}`);
        ts.forEachChild(node, walk);
      };
      walk(source);
    }
    expect(missing).toEqual([]);
    expect(hardcoded).toEqual([]);
  });
  it("localizes known UI errors and preserves arbitrary organizer/player content literally", () => {
    for (const [locale, catalog] of [
      ["zh-Hans", hans],
      ["zh-Hant", hant],
    ] as const) {
      const native = createTranslator({ locale, messages: catalog.ui });
      const tr = appTranslator(
        (key, values) => native(key as keyof typeof catalog.ui, values),
        locale,
      );
      expect(tr("navigation_home")).not.toBe(tr("Home"));
      expect(tr("draft_module")).not.toBe(tr("Draft"));
      expect(tr("draft_members", { count: 2 })).toContain("2");
      expect(tr("Pick committed to Home · 原文.")).toBe(
        native("draft_pick_committed", { team: "Home · 原文" }),
      );
      expect(tr("Selection cancelled.")).not.toBe("Selection cancelled.");
      expect(tr("Sign in with osu! to continue.")).not.toBe(
        "Sign in with osu! to continue.",
      );
      expect(
        matchReviewMessage(tr, "Include at least one completed game."),
      ).toBe(
        locale === "zh-Hans"
          ? "请至少纳入一局已完成的比赛。"
          : "請至少納入一局已完成的比賽。",
      );
      expect(
        matchReviewMessage(
          tr,
          "Game 42: Player 123 has no verified fixture-team attribution. No player score records are available.",
        ),
      ).toBe(
        locale === "zh-Hans"
          ? "小局 42：尚未确认选手 123 在本场对局的队伍归属。 没有可用的选手分数记录。"
          : "小局 42：尚未確認選手 123 在本場對局的隊伍歸屬。 沒有可用的選手分數記錄。",
      );
      expect(
        tr("Approved organizer wording that has no translated variant."),
      ).toBe("Approved organizer wording that has no translated variant.");
      expect(tr("Username <script>literal</script>")).toBe(
        "Username <script>literal</script>",
      );
      expect(
        tr("{count, plural, one {# changed field} other {# changed fields}}", {
          count: 3,
        }),
      ).toContain("3");
    }
    expect(
      formatDate("2026-01-01T00:00:00Z", "Asia/Taipei", "zh-Hans"),
    ).toContain("08:00");
    expect(formatDate("2026-01-01T00:00:00Z", "Asia/Taipei", "en")).toContain(
      "UTC+8",
    );
  });
});
