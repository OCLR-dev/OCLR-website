import { createRoot } from "react-dom/client";
import { useState } from "react";
import { NextIntlClientProvider } from "next-intl";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { FixtureManager } from "../../src/components/fixture-manager";
import type { FixtureWorkspace } from "../../src/lib/fixture-reads";
import { fixtureStatusAt } from "../../src/lib/fixture-status";
import en from "../../messages/en";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/workspace.css";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const params = new URLSearchParams(window.location.search);
const groupCount = Number(params.get("groups"));
const rounds = (["knockout", "group", "exhibition"] as const).map(
  (stage, i) => ({
    stage,
    round: {
      id: id(i + 1),
      editionSlug: "synthetic",
      stageId: id(i + 10),
      name: stage,
      position: i + 1,
      version: 0,
      scoringRules: null,
      standingsRules: null,
      updatedAt: new Date("2026-01-01"),
    },
  }),
);
const source = {
  id: id(100),
  editionSlug: "synthetic",
  roundId: id(1),
  label: "Synthetic source",
  homeTeamId: null,
  awayTeamId: null,
  exhibitionSides: undefined,
  scheduledAt: null,
  timeZone: "UTC",
  status: "scheduled" as const,
  mappoolId: null,
  position: 1,
  homeSourceId: null,
  homeSourceOutcome: null,
  awaySourceId: null,
  awaySourceOutcome: null,
  publishedAt: null,
  assignmentRevision: 0,
  streamRevision: 0,
  version: 0,
  updatedAt: new Date("2026-01-01"),
  referees: [],
  refereeIds: [],
  result: null,
};
const data: FixtureWorkspace = {
  eligibleReferees: [],
  stages: [2, 4].includes(groupCount)
    ? [
        {
          id: id(11),
          editionSlug: "synthetic",
          kind: "group",
          version: 1,
          groupsPublishedAt: new Date("2026-01-01"),
          groupConfiguration: {
            version: id(20),
            groups: Array.from({ length: groupCount }, (_, index) => ({
              key: String.fromCharCode(65 + index),
              name: String.fromCharCode(65 + index),
              teamIds: [
                id(200 + index * 3),
                id(201 + index * 3),
                id(202 + index * 3),
              ],
            })),
          },
        },
      ]
    : [],
  canManage: true,
  canViewAll: true,
  timeZone: "UTC",
  fixtures: [
    {
      ...source,
      ...(params.has("published") && {
        publishedAt: new Date("2026-01-01"),
        result: {
          fixtureId: source.id,
          state: "approved" as const,
          version: 3,
          currentRevision: 1,
          latestImportId: null,
          publishedRevision: 1,
          publishedAt: new Date("2026-01-01"),
        },
      }),
    },
    {
      ...source,
      id: id(101),
      label: "Synthetic target",
      scheduledAt: params.has("timed")
        ? new Date("2030-02-01T12:00:00Z")
        : null,
      position: 2,
      homeSourceId: source.id,
      homeSourceOutcome: "winner",
      awaySourceId: source.id,
      awaySourceOutcome: "loser",
    },
  ],
  rounds,
  teams: [],
  pools: [],
};
const playoff = params.has("playoff");
if (playoff) {
  data.timeZone = "Asia/Taipei";
  data.fixtures = params.has("allocated")
    ? ["L1", "L2", "L3"].map((label, index) => ({
        ...source,
        editionSlug: "s11",
        roundId: id(500),
        mappoolId: id(600),
        id: id(700 + index),
        label,
        position: index + 1,
        scheduledAt: index === 0 ? new Date("2099-01-03T09:00:00Z") : null,
        status: index === 2 ? ("cancelled" as const) : ("scheduled" as const),
      }))
    : [];
  data.rounds = ["SF", "F", "GF"].map((name, i) => ({
    stage: "knockout",
    round: {
      ...rounds[0].round,
      editionSlug: "s11",
      name,
      id: id(500 + i),
      position: i + 1,
    },
  }));
  data.pools = data.rounds.map(({ round }, i) => ({
    id: id(600 + i),
    name: round.name + " pool",
    roundId: round.id,
  }));
}
function Workspace() {
  const [workspace, setWorkspace] = useState(data);
  const router = {
    back() {},
    forward() {},
    refresh() {
      if (!params.has("timed")) return;
      setWorkspace({
        ...data,
        fixtures: data.fixtures.map((f) => ({
          ...f,
          configuredStatus: f.status,
          status: fixtureStatusAt(f, Date.now()),
        })),
      });
    },
    push() {},
    replace() {},
    prefetch() {},
    bfcacheId: "synthetic",
  } as AppRouterInstance;
  return (
    <AppRouterContext.Provider value={router}>
      <SearchParamsContext.Provider value={params}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          <main className="container themed-site private-site">
            <FixtureManager
              slug={playoff ? "s11" : "synthetic"}
              data={workspace}
            />
          </main>
        </NextIntlClientProvider>
      </SearchParamsContext.Provider>
    </AppRouterContext.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<Workspace />);
