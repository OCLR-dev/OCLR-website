import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { RefereePanel } from "../../src/components/referee-panel";
import { changedWorkspace, workspace } from "./referee-panel-data";
import en from "../../messages/en";
import hans from "../../messages/zh-Hans";
import hant from "../../messages/zh-Hant";
import "../../src/app/globals.css";
import "../../src/app/public-tournament.css";
import "../../src/app/workspace.css";
const params = new URLSearchParams(location.search),
  locale = params.get("locale") ?? "en";
document.documentElement.dataset.theme = params.get("theme") ?? "dark";
const data = params.has("stale")
  ? changedWorkspace(params.get("stale") === "recorded")
  : workspace();
if (params.has("longnames")) {
  data.teams[0].name = "Red Team · 超長隊伍名稱ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  data.teams[1].name = "Blue Team · 超長隊伍名稱ABCDEFGHIJKLMNOPQRSTUVWXYZ";
}
if (params.has("streamer")) {
  data.defaultSettings.streamerUsername = "Synthetic Streamer";
}
if (params.has("ex") && data.rules) {
  data.rules.exPlayersPerTeam = 1;
}
if (params.has("exhibition")) data.round.exhibition = true;
data.canRecord = !params.has("readonly");
createRoot(document.getElementById("root")!).render(
  <NextIntlClientProvider
    locale={locale}
    messages={locale === "zh-Hant" ? hant : locale === "zh-Hans" ? hans : en}
    timeZone="UTC"
  >
    <main className="themed-site private-site">
      <RefereePanel
        data={data}
        subject={1}
        slug="synthetic"
        simulation={params.has("simulation")}
      />
    </main>
  </NextIntlClientProvider>,
);
