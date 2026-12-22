import { useState, useEffect } from "react";
import type { FixtureWorkspace } from "../../src/lib/fixture-reads";
import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { RoundManager } from "../../src/components/round-manager";
import { StaffReadOnlyContext } from "../../src/components/staff-read-only";
import { refereeDefaults } from "../../src/lib/referee-defaults";
import type { RefereePolicy } from "../../src/lib/referee-model";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/workspace.css";
const params = new URLSearchParams(location.search);
const stage = params.has("exhibition") ? "exhibition" : "group";
const wins = params.has("bo13") ? 7 : 6;
const defaults = refereeDefaults("split-v1", { type: "first_to", wins })!;
const roundId = "00000000-0000-4000-8000-000000000001";
const savedPolicy: RefereePolicy = {
  ...defaults.policy,
  banCategoryRules: undefined,
  commands: {
    ...defaults.commands,
    roomSize: 8,
    noFail: false,
    banSeconds: 35,
    pickSeconds: 45,
    prepareSeconds: 55,
    startSeconds: 5,
  },
  maxReplaysPerMap: 3,
};
if (params.has("nm-override") && savedPolicy.commands)
  savedPolicy.commands.categoryMods.NM = { mods: ["HD"], freemod: true };
if (params.has("custom-ban"))
  savedPolicy.banCategoryRules = {
    allowRepeats: false,
    repeatExceptions: ["HD"],
  };
const router = {
  back() {},
  forward() {},
  refresh() {},
  push() {},
  replace() {},
  prefetch() {},
  bfcacheId: "synthetic",
} as AppRouterInstance;
type RefereeData = NonNullable<
  Parameters<typeof RoundManager>[0]["refereeData"]
>;
const poolId = "00000000-0000-4000-8000-000000000002";
const entries = ["NM", "HD", "HR", "FM", "TB"].flatMap((category, index) =>
  [1, 2].map((position) => ({
    id: `00000000-0000-4000-8000-${String(100 + index * 2 + position).padStart(12, "0")}`,
    poolId,
    category,
    position,
    beatmapId: 1000 + index * 2 + position,
  })),
) as RefereeData["entries"];
const locale = params.get("locale") ?? "en";
document.documentElement.dataset.theme = params.get("theme") ?? "light";
document.documentElement.dataset.appearance = "default";
router.refresh = () => window.dispatchEvent(new Event("synthetic-refresh"));
function Harness() {
  const [state, setState] = useState({
    wins,
    roundVersion: 0,
    policyRevision: params.has("saved") ? 4 : 0,
    policy: params.has("saved") ? savedPolicy : null,
  });
  useEffect(() => {
    if (!params.has("linked")) return;
    const refresh = () => {
      void fetch("/synthetic-round-state")
        .then((r) => r.json())
        .then(setState)
        .catch(() => {});
    };
    window.addEventListener("synthetic-refresh", refresh);
    return () => window.removeEventListener("synthetic-refresh", refresh);
  }, []);
  return (
    <AppRouterContext.Provider value={router}>
      <NextIntlClientProvider
        locale={locale}
        messages={
          locale === "zh-Hant" ? hant : locale === "zh-Hans" ? hans : en
        }
        timeZone="UTC"
      >
        <StaffReadOnlyContext value={params.has("readonly")}>
          <main className="container themed-site private-site">
            <RoundManager
              slug="synthetic"
              initialStage={stage}
              initialRoundId={roundId}
              refereeTemplate={params.has("other-season") ? "standard" : "split-v1"}
              canManageRefereePolicy
              competitionData={
                {
                  canManage: !params.has("readonly"),
                  rounds: [
                    {
                      stage,
                      round: {
                        id: roundId,
                        version: state.roundVersion,
                        name: "Synthetic S11 round",
                        scoringRules: params.has("no-scoring")
                          ? null
                          : {
                              version: "synthetic",
                              mode: "osu",
                              teamType: "team-vs",
                              scoringType: "scorev2",
                              aggregation: "sum",
                              playersPerTeam: 3,
                              exPlayersPerTeam: null,
                              series: params.has("fixed")
                                ? {
                                    type: "fixed_maps",
                                    count: 6,
                                    allowDraw: true,
                                  }
                                : { type: "first_to", wins: state.wins },
                              allowSubstitutions: true,
                              allowShortHanded: false,
                              failedScorePolicy: params.has("failed-zero")
                                ? "zero"
                                : "include",
                              tiedMapPolicy: "require_replay",
                            },
                        standingsRules: {
                          version: "synthetic",
                          winPoints: 3,
                          lossPoints: 0,
                          drawPoints: null,
                          tiebreakers: ["points", "map_difference"],
                        },
                      },
                    },
                  ],
                } as FixtureWorkspace
              }
              rounds={[
                {
                  id: roundId,
                  name: "Synthetic S11 round",
                  stage,
                  position: 1,
                  version: state.roundVersion,
                },
              ]}
              refereeData={{
                pools: [{ id: poolId, roundId }] as RefereeData["pools"],
                entries,
                ...(params.has("key-rules-template") && {
                  keyRules: [{
                    roundId,
                    revision: 2,
                    items: [{ id: "timer", title: "Timer", content: "Saved round timer" }],
                  }],
                  keyRulesTemplate: { revision: 0, items: [] },
                }),
                refereeRules: [
                  {
                    roundId,
                    revision: state.policyRevision,
                    policy: state.policy,
                    series: params.has("no-scoring")
                      ? null
                      : params.has("fixed")
                        ? { type: "fixed_maps", count: 6, allowDraw: true }
                        : { type: "first_to", wins: state.wins },
                  },
                ],
              }}
            />
          </main>
        </StaffReadOnlyContext>
      </NextIntlClientProvider>
    </AppRouterContext.Provider>
  );
}
createRoot(document.getElementById("root")!).render(<Harness />);
