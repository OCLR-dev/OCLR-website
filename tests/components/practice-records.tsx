import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import {
  PathnameContext,
  SearchParamsContext,
} from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { PlayerPractice } from "../../src/components/player-practice";
import { TournamentShell } from "../../src/components/tournament-navigation";
import { PageHeading } from "../../src/components/ui";
import { Header } from "../../src/components/header";
import { useAppTranslations } from "../../src/i18n/shared";
import type { PracticeWorkspace } from "../../src/lib/player-workspace";
import {
  defaultFmMods,
  type FmPracticeMod,
  type PracticeVariant,
} from "../../src/lib/player-workspace-model";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/workspace.css";
import "../../src/app/header-mobile.css";
const params = new URLSearchParams(location.search);
const preview = location.pathname === "/tournaments/synthetic/player/practice";
const locale = params.get("locale") ?? (preview ? "zh-Hans" : "en");
const theme = params.get("theme") === "dark" ? "dark" : "light";
const first = "67800000-0000-4000-8000-000000000001",
  second = "67800000-0000-4000-8000-000000000002";
const actor = { osuId: 678001, username: "Synthetic Player" },
  teammate = { osuId: 678002, username: "Synthetic Teammate" };
const previewPlayers = [
  { ...actor, username: "林间回声", tier: 0 },
  { ...teammate, username: "小夜曲", tier: 1 },
  { osuId: 678003, username: "Rainline", tier: 2 },
  { osuId: 678004, username: "星桥", tier: 3 },
  { osuId: 678005, username: "Kite", tier: 4 },
  { osuId: 678006, username: "澄空", tier: 5 },
  { osuId: 678007, username: "EchoMist", tier: 6 },
  { osuId: 678008, username: "流萤", tier: 7 },
];
const router: AppRouterInstance = {
  back() {},
  forward() {},
  refresh() {},
  push(url) {
    window.dispatchEvent(
      new CustomEvent("synthetic-pool", {
        detail: new URL(url, location.origin).searchParams.get("pool"),
      }),
    );
  },
  replace() {},
  prefetch() {},
  bfcacheId: "synthetic",
};
document.documentElement.dataset.theme = theme;
document.documentElement.dataset.appearance = "default";
function workspace(poolId: string): PracticeWorkspace {
  const one = poolId === first;
  return {
    actorId: actor.osuId,
    team: {
      id: "67800000-0000-4000-8000-000000000003",
      name: "Synthetic Team",
    },
    participants: params.has("actor-last")
      ? [teammate, actor]
      : [actor, teammate],
    readOnly: params.has("readonly"),
    pools: [
      { id: first, name: "Round 1", roundName: "Round 1", stage: "group" },
      {
        id: second,
        name: "Final Pool",
        roundName: "Round 2",
        stage: "knockout",
      },
    ],
    pool: {
      id: poolId,
      name: one ? "Round 1" : "Final Pool",
      roundName: one ? "Round 1" : "Round 2",
      stage: one ? "group" : "knockout",
      fmMode: (preview || params.has("fm")) && one ? "free_mod" : null,
      fmRestrictions: "",
      entries: (one
        ? [
            "NM",
            "HD",
            "DT",
            "HR",
            ...(preview || params.has("fm") ? ["FM"] : []),
            ...(preview ? ["TB"] : []),
          ]
        : ["HR"]
      ).map((category, index) => ({
        id: `67800000-0000-4000-8000-00000000001${one ? index : 5}`,
        poolId,
        category: category as "NM" | "HD" | "HR" | "DT" | "FM" | "TB",
        position: 1,
        beatmapId: (params.has("long-bid") ? 3774074 : 100) + index,
        source: null,
        context: "a".repeat(64),
        ownVersion:
          one && (index === 0 || (category === "FM" && params.has("fm-saved")))
            ? 1
            : 0,
        ...(category === "FM"
          ? {
              fmVariants: [
                { variant: 2 as const, ownVersion: 0, records: [] },
                { variant: 3 as const, ownVersion: 0, records: [] },
              ],
            }
          : {}),
        metadata: {
          setId: params.has("missing-cover") ? 0 : 1,
          artist: "Synthetic Artist",
          title: `${category} Signal`,
          difficulty: "Synthetic Insane",
          mapper: "Synthetic Mapper",
          stars: 5,
          bpm: 180,
          duration: 120,
        },
        records:
          one && index === 0
            ? [
                {
                  ...actor,
                  userId: actor.osuId,
                  score: 900000,
                  feel: 5,
                  comment: "My saved comment",
                  version: 1,
                  updatedAt: "2026-11-01T12:00:00Z",
                  stale: params.has("stale"),
                },
                {
                  userId: teammate.osuId,
                  score: 950000,
                  feel: 10,
                  comment: params.has("long")
                    ? "合成測試評論WithALongUnbrokenWordABCDEFGHIJKLMNOPQRSTUVWXYZ".repeat(
                        3,
                      )
                    : "Visible teammate comment",
                  version: 1,
                  updatedAt: "2026-11-01T12:00:00Z",
                  stale: params.has("stale"),
                },
              ]
            : category === "FM" && params.has("fm-saved")
              ? [
                  {
                    userId: actor.osuId,
                    score: 900000,
                    mods: "HD" as const,
                    teamScores: { best: 950000, average: 750000 },
                    feel: null,
                    comment: "",
                    version: 1,
                    updatedAt: "2026-11-01T12:00:00Z",
                    stale: false,
                  },
                ]
              : [],
      })),
    },
  };
}

function previewWorkspace(poolId: string): PracticeWorkspace {
  const data = workspace(poolId);
  if (!data.pool) return data;
  const [currentPool, finalPool] = data.pools;
  const pools = [
    { ...currentPool, name: "小组赛 · 第一周", roundName: "小组赛" },
    { ...finalPool, name: "淘汰赛 · 决赛", roundName: "决赛" },
  ];
  const maps = [
    {
      category: "NM",
      position: 1,
      title: "Morning Glass",
      difficulty: "First Light",
      bpm: 176,
      stars: 5.42,
    },
    {
      category: "NM",
      position: 2,
      title: "A Long Way Home Through the Rain",
      difficulty: "Midnight Route",
      bpm: 194,
      stars: 5.81,
    },
    {
      category: "NM",
      position: 3,
      title: "Pocket Constellation",
      difficulty: "Stargazer",
      bpm: 162,
      stars: 5.33,
    },
    {
      category: "HD",
      position: 1,
      title: "Paper Lanterns",
      difficulty: "Afterglow",
      bpm: 148,
      stars: 5.67,
    },
    {
      category: "HR",
      position: 1,
      title: "Northern Line",
      difficulty: "Polar Shift",
      bpm: 180,
      stars: 5.74,
    },
    {
      category: "DT",
      position: 1,
      title: "Signal Bloom",
      difficulty: "Pulse",
      bpm: 224,
      stars: 5.9,
    },
    {
      category: "FM",
      position: 1,
      title: "Where the Tides Turn",
      difficulty: "Low Tide",
      bpm: 172,
      stars: 5.58,
    },
    {
      category: "TB",
      position: 1,
      title: "Last Light",
      difficulty: "Overtime",
      bpm: 195,
      stars: 6.07,
    },
  ];
  const comments = [
    "开头节奏已经熟了，尾段还要单独练。",
    "后半段长串容易提前，先降速练到能稳定接上。\n转段记得放松握笔。\n第一遍先保连击。\n最后再试一次全速。",
    "中段读谱有点吃力，明天再练。",
    "",
    "后半段比昨天稳定。",
    "高速段先保准度，最后一段容易掉连击。",
    "这一版 Mod 的开头还需要适应。",
    "全曲已经能稳定打完，可以排进候选。",
  ];
  const feels = [5, 10, 1, null, 9, 2, 6, 8] as const;
  const notedPlayerCounts = [8, 5, 4, 6, 7, 3, 5, 4];
  const voteCounts = [5, 4, 3, 7, 2, 6, 4, 0];
  const poolOffset = poolId === first ? 0 : 61_350;
  return {
    ...data,
    team: { id: "67800000-0000-4000-8000-000000000003", name: "星河练习队" },
    participants: previewPlayers,
    pools,
    pool: {
      ...data.pool,
      ...pools[poolId === first ? 0 : 1],
      entries: maps.flatMap(({ category, position, ...metadata }, index) => {
        const example = data.pool?.entries.find(
          (entry) => entry.category === category,
        );
        if (!example) return [];
        const firstVoter = index < 2 ? 0 : 1;
        const recordsForVariant = (variant: PracticeVariant) =>
          previewPlayers.map((player, column) => {
            const hasNotes = variant === 1 && column < notedPlayerCounts[index];
            const score =
              315_600 +
              ((poolOffset +
                index * 96_100 +
                column * 144_350 +
                (variant - 1) * 83_750) %
                680_000);
            const mods: FmPracticeMod | null =
              category === "FM"
                ? variant === 2 && player.tier === 6
                  ? "HD+HR"
                  : defaultFmMods[variant]
                : null;
            return {
              userId: player.osuId,
              score,
              scoreAttempts: [
                { score: Math.round(score * 0.83), mods },
                { score: Math.round(score * 0.94), mods },
              ],
              feel: hasNotes ? feels[column] : null,
              comment: hasNotes ? comments[column] : "",
              ...(mods ? { mods } : {}),
              version: 1,
              updatedAt: "2026-11-01T12:00:00Z",
              stale: false,
            };
          });
        return [
          {
            ...example,
            id: `67800000-0000-4000-8000-0000000002${String(index + (poolId === first ? 0 : 10)).padStart(2, "0")}`,
            position,
            beatmapId: 4_970_001 + index,
            ownVersion: 1,
            metadata: {
              ...example.metadata,
              ...metadata,
              setId: index === 2 ? 0 : index % 2 ? 1009329 : 2314568,
              artist: index % 2 ? "Mira Vale" : "Aurora Circuit",
              mapper: index % 2 ? "bluehour" : "Kestrel",
              duration: 105 + index * 13,
            },
            records: recordsForVariant(1),
            votes: previewPlayers
              .slice(firstVoter, firstVoter + voteCounts[index])
              .map((player, column) => ({
                userId: player.osuId,
                vote:
                  (index + column) % 3 === 0
                    ? ("ban" as const)
                    : ("pick" as const),
              })),
            ...(example.fmVariants && {
              fmVariants: example.fmVariants.map(({ variant }) => ({
                variant,
                ownVersion: 1,
                records: recordsForVariant(variant),
              })),
            }),
          },
        ];
      }),
    },
  };
}

function Harness() {
  const [pool, setPool] = useState(first);
  const tr = useAppTranslations();
  useEffect(() => {
    const change = (event: Event) =>
      setPool((event as CustomEvent<string>).detail);
    window.addEventListener("synthetic-pool", change);
    return () => window.removeEventListener("synthetic-pool", change);
  }, []);
  return (
    <div className="site-shell themed-site private-site">
      <Header
        user={{ ...(preview ? previewPlayers[0] : actor), staff: false }}
        remote={false}
        themePreference={theme}
        systemTheme={theme}
        appearance="default"
      />
      <TournamentShell
        slug="synthetic"
        name={preview ? "OCLR 练图表预览" : "Synthetic Cup"}
        liveDraft={false}
        playerWorkspace
        captainWorkspace={{ directTools: true }}
      >
        <PageHeading
          eyebrow={tr("PLAYER WORKSPACE")}
          title={tr("Practice sheet")}
        />
        <PlayerPractice
          slug="synthetic"
          data={preview ? previewWorkspace(pool) : workspace(pool)}
        />
      </TournamentShell>
    </div>
  );
}
const harness = <Harness />;
createRoot(document.getElementById("root")!).render(
  <AppRouterContext.Provider value={router}>
    <PathnameContext.Provider value="/tournaments/synthetic/player/practice">
      <SearchParamsContext.Provider value={params}>
        <NextIntlClientProvider
          locale={locale}
          messages={
            locale === "zh-Hant" ? hant : locale === "zh-Hans" ? hans : en
          }
          timeZone="UTC"
        >
          {params.has("strict") ? <StrictMode>{harness}</StrictMode> : harness}
        </NextIntlClientProvider>
      </SearchParamsContext.Provider>
    </PathnameContext.Provider>
  </AppRouterContext.Provider>,
);
