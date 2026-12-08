import "../../src/instrumentation-client";
import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState } from "react";
import { NextIntlClientProvider } from "next-intl";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { MappoolEditor } from "../../src/components/mappool-editor";
import type { MappoolWorkspace } from "../../src/lib/mappool-reads";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/workspace.css";
import "../../src/app/pastel-theme.css";
const params = new URLSearchParams(location.search);
const locale = params.get("locale") ?? "en";
document.documentElement.lang = locale;
document.documentElement.dataset.theme = params.get("theme") ?? "light";
document.documentElement.dataset.appearance =
  params.get("appearance") ?? "default";
const date = new Date("2026-01-01T00:00:00Z");
const data: MappoolWorkspace = {
  showcaseStreamers: params.has("showcase")
    ? [{ osuId: 1100, username: "Synthetic Streamer" }]
    : undefined,
  rounds: [
    {
      id: "round",
      name: "Synthetic round",
      stage: params.has("exhibition") ? "exhibition" : "group",
      position: 1,
      version: 1,
    },
  ],
  pools: [
    {
      id: "pool",
      name: "Synthetic pool",
      roundId: "round",
      fmMode: null,
      fmRestrictions: "",
      version: 7,
      publishedAt: params.has("published") ? date : null,
      lockedAt: params.has("completed") ? date : null,
      selectionLockedAt: params.has("locked") ? date : null,
      showcaseAt: null,
      showcaseGrants: params.has("showcase-grant")
        ? [{ osuId: 1101, username: "Existing Streamer" }]
        : undefined,
      updatedAt: date,
    },
  ],
  entries: Array.from(
    { length: params.has("large-pool") ? 51 : 2 },
    (_, index) => index + 1,
  ).map((position) => ({
    id: `entry-${position}`,
    poolId: "pool",
    category: "NM",
    position,
    beatmapId: 100 + position,
    replayCount:
      position === 1
        ? Number(params.has("replay-count")) + (params.has("playback") ? 2 : 0)
        : 0,
    beatmapCached: position === 2 && params.has("cached"),
    source: null,
    metadataFetchedAt: date,
    metadata: {
      artist: "Synthetic artist",
      title: `Synthetic map ${position}`,
      difficulty: "Extra",
      mapper: "Synthetic mapper",
      setId: 0,
      mode: "osu",
      checksum: "a".repeat(32),
      stars: 6.01,
      bpm: 185,
      duration: 295,
      ar: 9.3,
      od: 8.8,
      cs: 4,
      hp: 5,
      attributes: {
        configuration: "NM",
        mods: [],
        stars: 6.01,
        ruleset: "osu",
        maxCombo: 1275,
        values: { aim_difficulty: 3.152, speed_difficulty: 2.663 },
        fetchedAt: date.toISOString(),
      },
    },
  })),
};
if (params.has("anchors")) {
  data.rounds.push({
    ...data.rounds[0],
    id: "knockout-round",
    name: "Synthetic knockout round",
    stage: "knockout",
  });
  data.pools.push({
    ...data.pools[0],
    id: "knockout",
    name: "Synthetic knockout pool",
    roundId: "knockout-round",
  });
}
function Fixture() {
  const [workspace, setWorkspace] = useState(data);
  const savedPublication = useRef<{ published: boolean } | null>(null);
  useEffect(() => {
    const receive = (event: Event) => {
      savedPublication.current = (
        event as CustomEvent<{ published: boolean }>
      ).detail;
    };
    window.addEventListener("synthetic-pool-publication", receive);
    return () =>
      window.removeEventListener("synthetic-pool-publication", receive);
  }, []);
  const router: AppRouterInstance = {
    back() {},
    forward() {},
    refresh() {
      const saved = savedPublication.current;
      if (!saved) return;
      savedPublication.current = null;
      setWorkspace((previous) => ({
        ...previous,
        pools: previous.pools.map((pool) => ({
          ...pool,
          publishedAt: saved.published ? date : null,
          version: pool.version + 1,
        })),
      }));
    },
    push() {},
    replace() {},
    prefetch() {},
    bfcacheId: "synthetic",
  };
  return (
    <AppRouterContext.Provider value={router}>
      <NextIntlClientProvider
        locale={locale}
        messages={
          locale === "zh-Hant" ? hant : locale === "zh-Hans" ? hans : en
        }
        timeZone="UTC"
      >
        <main className="themed-site private-site" style={{ padding: 16 }}>
          <MappoolEditor
            slug="synthetic"
            data={workspace}
            readOnlyMaps={params.has("readonly")}
            draftDiscussion={
              params.has("discussion")
                ? {
                    viewerId: 1100,
                    writable: !params.has("readonly"),
                    counts: { 101: 1 },
                  }
                : undefined
            }
            slotDiscussion={
              params.has("discussion")
                ? {
                    viewerId: 1100,
                    writable: !params.has("readonly"),
                    counts: { "pool:NM:1": 1 },
                  }
                : undefined
            }
            slotBackups={
              params.has("backup")
                ? { writable: true, beatmapIds: { "pool:NM:1": [201] } }
                : undefined
            }
            canManageReplays={params.has("manage")}
            canPlayReplays={params.has("cache") || params.has("playback")}
            canConfigureShowcase={params.has("showcase")}
            suggesters={
              params.has("suggesters")
                ? {
                    mappoolers: [
                      { osuId: 1100, username: "Synthetic Mappooler" },
                    ],
                    candidates: [
                      {
                        candidateId: "5f994ec4-06be-48ab-a56c-5f3fbb5eca0c",
                        beatmapId: 101,
                        category: "NM",
                        osuId: 1101,
                        username: "Synthetic Candidate Author",
                      },
                    ],
                    saved: [],
                  }
                : undefined
            }
          />
        </main>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
