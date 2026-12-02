import type { DominanceGraph } from "../../src/lib/player-dominance-model";

export const dominanceGraph: DominanceGraph = {
  nodes: [
    { id: 101, username: "Alpha", factionId: 101, root: true, cyclic: false },
    { id: 102, username: "Beta", factionId: 101, root: false, cyclic: false },
  ],
  links: [{ source: 101, target: 102, wins: 3, losses: 0, primary: true }],
  factions: [
    {
      id: 101,
      code: "A",
      username: "Alpha",
      rootId: 101,
      cyclic: false,
      size: 2,
      coreAveragePp: null,
    },
  ],
  unavailableEditions: [],
};
