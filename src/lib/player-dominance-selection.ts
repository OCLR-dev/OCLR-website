import type { DominanceLink } from "./player-dominance-model";

/** Expand a visible selection by one hop without changing the base graph filters. */
export function dominanceDrawingGraph<
  T extends { id: number; level: number | null },
>(
  nodes: readonly T[],
  links: readonly DominanceLink[],
  visibleIds: ReadonlySet<number>,
  selectedId: number | null,
): {
  nodes: T[];
  links: Array<DominanceLink & { dimmed: boolean }>;
  highlightedIds: Set<number> | null;
} {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const selection =
    selectedId !== null && byId.has(selectedId) && visibleIds.has(selectedId)
      ? selectedId
      : null;
  const validLinks = links.filter(
    (link) => byId.has(link.source) && byId.has(link.target),
  );
  const highlightedIds = selection === null ? null : new Set([selection]);
  if (highlightedIds) {
    for (const link of validLinks) {
      if (link.source === selection) highlightedIds.add(link.target);
      if (link.target === selection) highlightedIds.add(link.source);
    }
  }

  const drawingLinks = validLinks.flatMap((link) => {
    const incident = link.source === selection || link.target === selection;
    const base =
      visibleIds.has(link.source) &&
      visibleIds.has(link.target) &&
      (link.primary || byId.get(link.target)!.level === 1);
    return base || incident
      ? [{ ...link, dimmed: selection !== null && !incident }]
      : [];
  });
  drawingLinks.sort(
    (a, b) =>
      Number(b.dimmed) - Number(a.dimmed) ||
      Number(a.primary) - Number(b.primary),
  );

  return {
    nodes: nodes.filter(
      (node) => visibleIds.has(node.id) || highlightedIds?.has(node.id),
    ),
    links: drawingLinks,
    highlightedIds,
  };
}
