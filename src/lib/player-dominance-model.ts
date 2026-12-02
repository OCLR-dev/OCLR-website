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
  /** Placement hint from the selected editions' most frequent valid teammate. */
  teammateId?: number;
  factionId: number;
  /** Belongs to a multi-player faction and has no incoming edge in the complete graph. */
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

/** Count distinct directly connected opponents, including secondary connections. */
export function countDominanceConnections(
  links: readonly DominanceLink[],
  playerId: number | null,
) {
  const dominate = new Set<number>();
  const dominatedBy = new Set<number>();
  for (const link of links) {
    if (link.source === link.target) continue;
    if (link.source === playerId) dominate.add(link.target);
    if (link.target === playerId) dominatedBy.add(link.source);
  }
  return { dominate: dominate.size, dominatedBy: dominatedBy.size };
}

export type DominanceFaction = {
  id: number;
  code: string;
  username: string;
  rootId: number | null;
  cyclic: boolean;
  size: number;
  coreAveragePp: number | null;
};
export type DominanceGraph = {
  nodes: DominanceNode[];
  links: DominanceLink[];
  factions: DominanceFaction[];
  unavailableEditions: string[];
};

/** Classify against the complete graph, before drawing or faction filters hide links. */
export function dominanceStandalonePlayers(
  graph: Pick<DominanceGraph, "nodes" | "links" | "factions">,
) {
  const ids = new Set(graph.nodes.map((node) => node.id));
  const connected = new Set<number>();
  for (const link of graph.links) {
    if (
      link.source === link.target ||
      !ids.has(link.source) ||
      !ids.has(link.target)
    )
      continue;
    connected.add(link.source);
    connected.add(link.target);
  }
  const factions = new Set(graph.factions.map((faction) => faction.id));
  const isolated = new Set<number>();
  const concealed = new Set<number>();
  for (const node of graph.nodes) {
    if (!connected.has(node.id)) isolated.add(node.id);
    else if (!factions.has(node.factionId)) concealed.add(node.id);
  }
  return { isolated, concealed };
}

/** Identities remain edition-scoped so pair counts never cross directory boundaries. */
export type DominanceEdition = {
  editionSlug: string;
  editionName: string;
  players: readonly PlayerRelationshipIdentity[];
  relationships: ReadonlyMap<number, PlayerRelationshipPairs>;
  unavailable: boolean;
};

/** Zero-based, extensible faction labels: A–Z, a–z, AA, AB, … */
export function dominanceFactionCode(index: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  let code = "";
  do {
    code = alphabet[index % alphabet.length] + code;
    index = Math.floor(index / alphabet.length) - 1;
  } while (index >= 0);
  return code;
}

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
  const savedPp = new Map<number, { pp: number; estimated: boolean }>();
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
      // Resolve saved pp separately from names, independent of season input order.
      // Positive finite official values outrank estimates; within either kind use the max.
      if (player.pp !== null && Number.isFinite(player.pp) && player.pp > 0) {
        const previousPp = savedPp.get(player.osuId);
        if (
          !previousPp ||
          (previousPp.estimated && !player.ppEstimated) ||
          (previousPp.estimated === player.ppEstimated &&
            player.pp > previousPp.pp)
        )
          savedPp.set(player.osuId, {
            pp: player.pp,
            estimated: player.ppEstimated,
          });
      }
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
  const teammateById = new Map<number, number>();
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
    const teammate = summary.teammates.find(
      (row) =>
        row.osuId !== id &&
        identities.has(row.osuId) &&
        Number.isFinite(row.times) &&
        row.times > 0,
    );
    if (teammate) teammateById.set(id, teammate.osuId);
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

  const factionSizes = new Map<number, number>();
  for (const factionId of factionById.values())
    factionSizes.set(factionId, (factionSizes.get(factionId) ?? 0) + 1);
  const nodes: DominanceNode[] = ids.map((id) => ({
    id,
    username: identities.get(id)!.username,
    ...(teammateById.has(id) ? { teammateId: teammateById.get(id)! } : {}),
    factionId: factionById.get(id)!,
    root: factionSizes.get(factionById.get(id)!)! > 1 && !incoming.has(id),
    cyclic: cycleMembers.has(id),
  }));
  const corePp = new Map<number, { total: number; count: number }>();
  // Singleton groups retain their stable identity key, but form no faction,
  // even when secondary relationships connect them to other groups.
  for (const node of nodes) {
    if (factionSizes.get(node.factionId)! <= 1) continue;
    const isCore = cyclicFactions.has(node.factionId)
      ? node.cyclic
      : node.id === node.factionId;
    const pp = savedPp.get(node.id)?.pp;
    if (isCore && pp !== undefined) {
      const aggregate = corePp.get(node.factionId) ?? { total: 0, count: 0 };
      aggregate.total += pp;
      aggregate.count += 1;
      corePp.set(node.factionId, aggregate);
    }
  }
  const factions: DominanceFaction[] = [...factionSizes]
    .filter(([, size]) => size > 1)
    .map(([id, size]) => {
      const aggregate = corePp.get(id);
      return {
        id,
        username: identities.get(id)!.username,
        rootId: !incoming.has(id) ? id : null,
        cyclic: cyclicFactions.has(id),
        size,
        coreAveragePp: aggregate ? aggregate.total / aggregate.count : null,
      };
    })
    .sort(
      (a, b) =>
        b.size - a.size ||
        (b.coreAveragePp ?? -1) - (a.coreAveragePp ?? -1) ||
        a.id - b.id,
    )
    .map((faction, index) => ({
      ...faction,
      code: dominanceFactionCode(index),
    }));
  return {
    nodes,
    links,
    factions,
    unavailableEditions: [...unavailable].sort(),
  };
}
