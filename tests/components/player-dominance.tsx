import { createRoot } from "react-dom/client";
import { NextIntlClientProvider } from "next-intl";
import { PlayerDominanceGraph } from "../../src/components/player-dominance-graph";
import { dominanceGraph } from "../fixtures/player-dominance";
import en from "../../messages/en";

const overviewGraph = {
  ...dominanceGraph,
  nodes: [
    ...dominanceGraph.nodes,
    ...Array.from({ length: 30 }, (_, index) => ({
      id: 103 + index,
      username: `Player ${103 + index}`,
      factionId: 103 + index,
      root: false,
      cyclic: false,
    })),
  ],
};
const overview = new URLSearchParams(location.search).has("overview");

createRoot(document.getElementById("root")!).render(
  <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
    <main style={{ display: "flex", height: "100vh" }}>
      <PlayerDominanceGraph
        data={overview ? overviewGraph : dominanceGraph}
        edition={null}
        seasons={[]}
        viewerOsuId={null}
      />
    </main>
  </NextIntlClientProvider>,
);
