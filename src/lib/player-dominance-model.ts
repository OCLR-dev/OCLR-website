import {
  summarizePlayerRelationships,
  type PlayerRelationshipEdition,
  type PlayerRelationshipIdentity,
  type PlayerRelationshipPairs,
  type PlayerRelationshipRow,
} from "./player-relationships-model";

export type DominanceNode = {
  id: number;
  username: string;
  factionId: number;
  /** No incoming edge in the complete union of selected connections. */
  root: boolean;
  /** The node itself belongs to a primary-parent cycle. */
  cyclic: boolean;
};
export type DominanceLink = {
  source: number;
  target: number;
  /** Results from the source (dominating player)'s perspective. */
  wins: number;
  losses: number;
  primary: boolean;
};
export type DominanceFaction = {
  id: number;
  username: string;
  rootId: number | null;
  cyclic: boolean;
  size: number;
};
export type DominanceGraph = {
  nodes: DominanceNode[];
  links: DominanceLink[];
  factions: DominanceFaction[];
  unavailableEditions: string[];
};

/** Identities remain edition-scoped so pair counts never cross directory boundaries. */
export type DominanceEdition = {
  editionSlug: string;
  editionName: string;
  players: readonly PlayerRelationshipIdentity[];
  relationships: ReadonlyMap<number, PlayerRelationshipPairs>;
  unavailable: boolean;
};

/** Keep at most two: the second must match the first's directional win margin. */
export function selectDominanceCandidates(
  ranked: readonly PlayerRelationshipRow[],
  direction: 1 | -1,
): PlayerRelationshipRow[] {
  const first = ranked[0];
  if (!first) return [];
  const second = ranked[1];
  return second &&
    direction * (second.wins - second.losses) ===
      direction * (first.wins - first.losses)
    ? [first, second]
    : [first];
}

/**
 * Use the existing rankings independently for every subject, then union edges.
 * Faction membership follows only dominatedBy[0]; cross-faction links stay visible.
 */
export function buildPlayerDominanceGraph(
  editions: readonly DominanceEdition[],
): DominanceGraph {
  const identities = new Map<number, PlayerRelationshipIdentity>();
  const byPlayer = new Map<number, PlayerRelationshipEdition[]>();
  const unavailable = new Set<string>();
  const seenEditions = new Set<string>();
  for (const edition of editions) {
    if (seenEditions.has(edition.editionSlug)) continue;
    seenEditions.add(edition.editionSlug);
    if (edition.unavailable) unavailable.add(edition.editionSlug);
    for (const player of edition.players) {
      const previous = identities.get(player.osuId);
      // Names are public authored identities; pick deterministically across seasons.
      if (
        !previous ||
        player.username.localeCompare(previous.username, "en") < 0
      )
        identities.set(player.osuId, player);
      let entries = byPlayer.get(player.osuId);
      if (!entries) byPlayer.set(player.osuId, (entries = []));
      entries.push({
        editionSlug: edition.editionSlug,
        editionName: edition.editionName,
        ...(edition.relationships.get(player.osuId) ?? {
          teammates: [],
          opponents: [],
        }),
        unavailable: edition.unavailable,
      });
    }
  }

  const ids = [...identities.keys()].sort((a, b) => a - b);
  const primaryParents = new Map<number, number>();
  const edges = new Map<string, DominanceLink>();
  const addEdge = (
    source: number,
    target: number,
    wins: number,
    losses: number,
  ) => {
    if (source === target || !identities.has(source) || !identities.has(target))
      return;
    // Complementary rankings report the same counts: never sum them twice.
    const key = `${source}:${target}`;
    if (!edges.has(key))
      edges.set(key, { source, target, wins, losses, primary: false });
  };
  for (const id of ids) {
    const summary = summarizePlayerRelationships(byPlayer.get(id) ?? []);
    const firstParent = summary.dominatedBy[0]?.osuId;
    if (
      firstParent !== undefined &&
      identities.has(firstParent) &&
      firstParent !== id
    )
      primaryParents.set(id, firstParent);
    for (const row of selectDominanceCandidates(summary.dominate, 1))
      addEdge(id, row.osuId, row.wins, row.losses);
    for (const row of selectDominanceCandidates(summary.dominatedBy, -1))
      addEdge(row.osuId, id, row.losses, row.wins);
  }
  const links = [...edges.values()].sort(
    (a, b) => a.source - b.source || a.target - b.target,
  );
  const incoming = new Set<number>();
  for (const link of links) {
    link.primary = primaryParents.get(link.target) === link.source;
    incoming.add(link.target);
  }

  // Iterative functional-graph traversal handles long chains without stack growth.
  const factionById = new Map<number, number>();
  const cycleMembers = new Set<number>();
  const cyclicFactions = new Set<number>();
  for (const id of ids) {
    if (factionById.has(id)) continue;
    const path: number[] = [];
    const position = new Map<number, number>();
    let current = id;
    let factionId: number;
    while (true) {
      const known = factionById.get(current);
      if (known !== undefined) {
        factionId = known;
        break;
      }
      const cycleStart = position.get(current);
      if (cycleStart !== undefined) {
        const cycle = path.slice(cycleStart);
        factionId = cycle.reduce((lowest, member) => Math.min(lowest, member));
        cyclicFactions.add(factionId);
        for (const member of cycle) cycleMembers.add(member);
        break;
      }
      position.set(current, path.length);
      path.push(current);
      const parent = primaryParents.get(current);
      if (parent === undefined) {
        factionId = current;
        break;
      }
      current = parent;
    }
    for (const member of path) factionById.set(member, factionId);
  }

  const nodes: DominanceNode[] = ids.map((id) => ({
    id,
    username: identities.get(id)!.username,
    factionId: factionById.get(id)!,
    root: !incoming.has(id),
    cyclic: cycleMembers.has(id),
  }));
  const factionSizes = new Map<number, number>();
  for (const node of nodes)
    factionSizes.set(
      node.factionId,
      (factionSizes.get(node.factionId) ?? 0) + 1,
    );
  const factions: DominanceFaction[] = [...factionSizes]
    .sort(([a], [b]) => a - b)
    .map(([id, size]) => ({
      id,
      username: identities.get(id)!.username,
      rootId: !incoming.has(id) ? id : null,
      cyclic: cyclicFactions.has(id),
      size,
    }));
  return {
    nodes,
    links,
    factions,
    unavailableEditions: [...unavailable].sort(),
  };
}
