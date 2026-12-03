import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SelectionWorkbench } from "../../src/components/mappool-workbench";
import type { SelectionWorkspace } from "../../src/lib/mappool-workbench-reads";
import type {
  BeatmapAttributes,
  DifficultyValues,
} from "../../src/lib/mappool-model";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/workspace.css";
const params = new URLSearchParams(location.search);
const locale = params.get("locale") ?? "zh-Hant";
document.documentElement.lang = locale;
document.documentElement.dataset.theme = params.get("theme") ?? "light";
document.documentElement.dataset.appearance = "default";
const date = new Date("2026-01-01T00:00:00Z");
const base: DifficultyValues = {
  stars: 6.9,
  bpm: 155,
  duration: 202,
  cs: 4.4,
  ar: 9.6,
  od: 9.3,
  hp: 6,
};
function attributes(mod: "HD" | "HR", stars: number): BeatmapAttributes {
  return {
    configuration: mod,
    mods: [mod],
    ruleset: "osu",
    stars,
    maxCombo: 1200,
    values: {},
    fetchedAt: date.toISOString(),
  };
}
const router = {
  back() {},
  forward() {},
  refresh() {},
  push() {},
  replace() {},
  prefetch() {},
  bfcacheId: "synthetic",
} as AppRouterInstance;
const data: SelectionWorkspace = {
  archived: false,
  asOf: date,
  rounds: [
    { id: "round", name: "Grand Final", stage: "knockout", position: 1 },
    ...(params.has("exhibitionRound")
      ? [
          {
            id: "exhibition",
            name: "Show Match",
            stage: "exhibition" as const,
            position: 1,
          },
        ]
      : []),
    ...(params.has("multipleRounds")
      ? [
          {
            id: "round-extra",
            name: "Synthetic Extended Round Name",
            stage: "knockout" as const,
            position: 2,
          },
        ]
      : []),
  ],
  candidates: [1, 2].map((id) => ({
    id: `candidate-${id}`,
    category: params.has("adjusted")
      ? id === 1
        ? "FM"
        : "DT"
      : params.has("mixedMods") && id === 2
        ? "HD"
        : "unassigned",
    beatmapId: 5722290 + id,
    roundIds: params.has("unassignedRounds")
      ? []
      : params.has("multipleRounds")
        ? ["round-extra", "round"]
        : ["round"],
    skillsetTags: params.has("extraSkillsets")
      ? ["jump", "tech", "burst", "stamina"]
      : ["jump", "tech"],
    skillsetVersion: 1,
    authorId: 1,
    authorName: "Synthetic Pooler With A Long Name",
    createdAt: new Date("2025-12-31T10:25:00Z"),
    metadataFetchedAt: date,
    commentCount: 0,
    metadata: {
      title: "Decensus Ad Nihilum (feat. kahoca from Empty old City)",
      artist: "Crywolf",
      mapper: "Super Creek",
      difficulty: 'Crystal\'s "Ex Nihilo Ad Nihilum"',
      setId: 12345,
      mode: "osu",
      stars: 6.9,
      bpm: 155,
      duration: 202,
      ...(id === 1 || params.has("mixedMods") ? { maxCombo: 1150 } : {}),
      ...(params.has("mixedMods") && id === 2
        ? { attributes: attributes("HD", 7.1) }
        : {}),
      cs: 4.4,
      ar: 9.6,
      od: 9.3,
      hp: 6,
      ...(params.has("adjusted") && id === 1
        ? {
            difficultySnapshot: {
              beatmapId: 5722291,
              ruleset: "osu" as const,
              checksum: null,
              base,
              fetchedAt: date.toISOString(),
              variants: {
                HD: attributes("HD", 7.1),
                HR: attributes("HR", 7.6),
              },
            },
          }
        : {}),
    },
  })),
};
createRoot(document.getElementById("root")!).render(
  <AppRouterContext value={router}>
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? en : locale === "zh-Hans" ? hans : hant}
      timeZone="UTC"
    >
      <main
        className="themed-site private-site"
        style={{
          padding: 16,
          maxWidth: params.has("narrow") ? 800 : undefined,
        }}
      >
        <SelectionWorkbench
          slug="synthetic"
          initialData={data}
          writable={!params.has("readOnly")}
          viewerId={1}
          officialPools={
            params.has("readOnly")
              ? null
              : { rounds: [], pools: [], entries: [] }
          }
        />
      </main>
    </NextIntlClientProvider>
  </AppRouterContext>,
);
