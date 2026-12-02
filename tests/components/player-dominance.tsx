import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { PlayerDominanceGraph } from "../../src/components/player-dominance-graph";
import { dominanceGraph } from "../fixtures/player-dominance";
import en from "../../messages/en";

createRoot(document.getElementById("root")!).render(
  <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    <main style={{ display: "flex", height: "100vh" }}>
      <PlayerDominanceGraph
        data={dominanceGraph}
        edition={null}
        seasons={[]}
        viewerOsuId={null}
      />
    </main>
  </NextIntlClientProvider>,
);
