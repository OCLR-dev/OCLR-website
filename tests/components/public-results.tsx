import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { EventSchedule } from "../../src/components/event-schedule";
import { GroupStandings } from "../../src/components/public-matches";
import { calculateStandings } from "../../src/lib/standings";
import type { EventMatch } from "../../src/lib/event-preview";
import type { PublicTeam } from "../../src/lib/public-competition";
import en from "../../messages/en";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
const showStandings = new URLSearchParams(location.search).has("standings");
const teams: PublicTeam[] = ["a", "b", "c", "d"].map((id) => ({
  id,
  name:
    showStandings && id === "c"
      ? "Synthetic team with a deliberately long name for the standings table"
      : `Synthetic ${id}`,
}));
function match(
  label: string,
  stage: string,
  side: number,
  mpId?: number,
  awaySide = side + 1,
): EventMatch {
  const home = teams[side],
    away = teams[awaySide];
  const id = label.toLowerCase().replaceAll(" ", "-");
  return {
    id,
    label,
    round: stage,
    stage,
    sides: [
      { team: home, label: home.name, sourceId: null, outcome: null },
      { team: away, label: away.name, sourceId: null, outcome: null },
    ],
    red: home.name,
    blue: away.name,
    pool: "Synthetic pool",
    time: "20:00",
    status: mpId ? "ended" : "scheduled",
    recorded: Boolean(mpId),
    score: mpId ? [2, 0] : null,
    mpId,
    href: `/tournaments/synthetic/matches/${id}`,
  };
}
const matches = [
  {
    ...match("Group A match", "group", 0, 12345),
    scheduledAt: "2026-12-04T22:00:00+09:00",
  },
  {
    ...match("Group B match", "group", 2),
    scheduledAt: "2026-12-04T20:00:00+02:00",
  },
  { ...match("Knockout rematch", "knockout", 2, undefined, 0), time: "—" },
  {
    ...match("Exhibition rematch", "exhibition", 0, 67890),
    scheduledAt: "2026-12-04T17:00:00Z",
  },
];
const groups = [0, 2].map((side, index) => ({
  key: `group-${index}`,
  name: `Group ${index ? "B" : "A"}`,
  version: "synthetic",
  ...calculateStandings(teams.slice(side, side + 2), [], new Map()),
}));
const router: AppRouterInstance = {
  back() {},
  forward() {},
  refresh() {},
  push() {},
  replace() {},
  prefetch() {},
  bfcacheId: "synthetic",
};
createRoot(document.getElementById("root")!).render(
  <AppRouterContext value={router}>
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <main className="themed-site">
        {showStandings ? (
          <GroupStandings slug="synthetic" groups={groups} />
        ) : (
          <EventSchedule
            edition="synthetic"
            matches={matches}
            groups={groups}
            liveBracket
          />
        )}
      </main>
    </NextIntlClientProvider>
  </AppRouterContext>,
);
