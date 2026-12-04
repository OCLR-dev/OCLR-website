import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import {
  AppRouterContext,
  type AppRouterInstance,
} from "next/dist/shared/lib/app-router-context.shared-runtime";
import { SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { ArchivePlayerSearch } from "../../src/components/archive-player-search";
import { EventPlayers } from "../../src/components/event-players";
import en from "../../messages/en";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/skyline-theme.css";
import "../../src/app/tournaments/[edition]/event-pages.css";
const params = new URLSearchParams(location.search);
const archive = params.has("archive");
if (archive) document.documentElement.dataset.appearance = "skyline-pop";
document.documentElement.dataset.theme = params.get("theme") ?? "light";
const players = Array.from({ length: 105 }, (_, index) => ({
  id: 841001 + index,
  name: `${index < 65 ? "Subset" : "Other"} Player ${String(index + 1).padStart(3, "0")}`,
  team: index < 65 ? "Synthetic Team A" : "Synthetic Team B",
  captain: false,
  rank: index + 1,
  pp: 10000 - index,
  bio: "Synthetic player biography for scroll regression.",
}));
const archivePlayers = players.slice(0, 6).map((player, index) => ({
  id: player.id,
  name: player.name,
  rank: null,
  pp: null,
  teams: [
    index < 3
      ? { id: "team-a", name: "Synthetic Team A" }
      : { id: "team-b", name: "Synthetic Team B with a long historical name" },
  ],
  roles: [index % 3 === 0 ? "captain" : "player"],
  profileHref: `/players/${player.id}?edition=synthetic`,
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
const directoryPlayers = params.has("unranked")
  ? players
      .slice(0, 2)
      .reverse()
      .map((player) => ({ ...player, rank: null }))
  : players;
createRoot(document.getElementById("root")!).render(
  <AppRouterContext value={router}>
    <SearchParamsContext value={params}>
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <main className="themed-site">
          {archive ? (
            <div className="container public-tournament">
              <div className="historical-archive stack">
                <ArchivePlayerSearch players={archivePlayers} />
              </div>
            </div>
          ) : (
            <EventPlayers
              edition="synthetic"
              players={directoryPlayers}
              remote={!params.has("signed-in")}
              signedIn={params.has("signed-in")}
              showImportedRatings
              preview={params.has("preview")}
            />
          )}
        </main>
      </NextIntlClientProvider>
    </SearchParamsContext>
  </AppRouterContext>,
);
