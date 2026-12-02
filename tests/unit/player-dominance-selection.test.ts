import { describe, expect, it } from "vitest";
import type { DominanceLink } from "../../src/lib/player-dominance-model";
import { dominanceDrawingGraph } from "../../src/lib/player-dominance-selection";

const node = (id: number, level: number | null = 2, factionId = 1) => ({
  id,
  level,
  factionId,
  username: `Player ${id}`,
});
const edge = (
  source: number,
  target: number,
  primary = true,
): DominanceLink => ({ source, target, primary, wins: 3, losses: 0 });
const keys = (links: readonly DominanceLink[]) =>
  links.map((link) => `${link.source}:${link.target}`);

describe("dominance drawing selection", () => {
  it.each([2, 3, 4])(
    "shows outgoing concealed-player links by default at the three-player threshold (%i opponents)",
    (count) => {
      const nodes = [
        { ...node(1, null), concealed: true },
        node(2),
        node(3),
        node(4),
        node(5),
        node(6),
        node(7),
      ];
      const outgoing = [2, 3, 4, 5]
        .slice(0, count)
        .map((target) => edge(1, target, false));
      const links = [
        ...outgoing,
        edge(6, 1, false),
        edge(2, 3, false),
        edge(2, 4, false),
        edge(2, 5, false),
      ];
      const visible = new Set(nodes.map((entry) => entry.id));
      const result = dominanceDrawingGraph(nodes, links, visible, null);
      expect(keys(result.links)).toEqual(count >= 3 ? keys(outgoing) : []);
      expect(result.links.every((link) => !link.dimmed)).toBe(true);
      expect(result.highlightedIds).toBeNull();

      const selected = dominanceDrawingGraph(nodes, links, visible, 7);
      expect(keys(selected.links)).toEqual(keys(result.links));
      expect(selected.links.every((link) => link.dimmed)).toBe(true);
      expect(selected.highlightedIds).toEqual(new Set([7]));
    },
  );

  it("does not count duplicate, self, dangling or incoming connections toward the threshold", () => {
    const nodes = [
      { ...node(1, null), concealed: true },
      node(2),
      node(3),
      node(4),
      node(5),
    ];
    const links = [
      edge(1, 2, false),
      edge(1, 2, false),
      edge(1, 3, false),
      edge(1, 1, false),
      edge(1, 99, false),
      edge(4, 1, false),
      edge(5, 1, false),
    ];
    const result = dominanceDrawingGraph(
      nodes,
      links,
      new Set(nodes.map((entry) => entry.id)),
      null,
    );
    expect(result.links).toEqual([]);
  });

  it("counts concealed-player opponents before filtering while retaining filter and selection behavior", () => {
    const nodes = [
      { ...node(1, null), concealed: true },
      node(2),
      node(3),
      node(4),
      node(5),
    ];
    const links = [
      edge(1, 2, false),
      edge(1, 3, false),
      edge(1, 4, false),
      edge(3, 5, false),
    ];
    const visible = new Set([1, 2]);
    const filtered = dominanceDrawingGraph(nodes, links, visible, null);
    expect(filtered.nodes).toEqual(nodes.slice(0, 2));
    expect(keys(filtered.links)).toEqual(["1:2"]);
    expect(
      dominanceDrawingGraph(nodes, links, new Set([2, 3, 4]), null).links,
    ).toEqual([]);

    const selected = dominanceDrawingGraph(nodes, links, visible, 1);
    expect(selected.nodes).toEqual(nodes.slice(0, 4));
    expect(keys(selected.links)).toEqual(["1:2", "1:3", "1:4"]);
    expect(selected.links.every((link) => !link.dimmed)).toBe(true);
    expect(selected.highlightedIds).toEqual(new Set([1, 2, 3, 4]));
  });

  it("hides ordinary secondary links except layer-one targets and excludes dangling endpoints", () => {
    const nodes = Object.freeze(
      [node(1, 1), node(2), node(3, 3), node(4, 1), node(5, null), node(6)].map(
        (entry) => Object.freeze(entry),
      ),
    );
    const links = Object.freeze(
      [
        edge(1, 2),
        edge(2, 3, false),
        edge(2, 4, false),
        edge(1, 5, false),
        edge(1, 6),
        edge(99, 1),
        edge(1, 99),
      ].map((entry) => Object.freeze(entry)),
    );
    const visibleIds = new Set([1, 2, 3, 4, 5, 99]);
    const before = {
      nodes: [...nodes],
      links: [...links],
      ids: [...visibleIds],
    };
    const result = dominanceDrawingGraph(nodes, links, visibleIds, null);

    expect(result.nodes.map((entry) => entry.id)).toEqual([1, 2, 3, 4, 5]);
    result.nodes.forEach((entry, index) => expect(entry).toBe(nodes[index]));
    expect(result.links).toEqual([
      { ...links[2], dimmed: false },
      { ...links[0], dimmed: false },
    ]);
    expect(result.links[0]).not.toBe(links[2]);
    expect(result.highlightedIds).toBeNull();
    expect({ nodes, links, ids: [...visibleIds] }).toEqual(before);
  });

  it("reveals incoming and outgoing secondary links and highlights only direct neighbors", () => {
    const nodes = [
      node(1),
      node(2),
      node(3),
      node(4),
      node(5),
      node(6),
      node(7, 1),
      node(8),
    ];
    const links = [
      edge(1, 2),
      edge(2, 3, false),
      edge(4, 2, false),
      edge(3, 5),
      edge(5, 6, false),
      edge(7, 8),
      edge(8, 7, false),
      edge(2, 99),
      edge(99, 2, false),
    ];
    const result = dominanceDrawingGraph(
      nodes,
      links,
      new Set(nodes.map((entry) => entry.id)),
      2,
    );

    expect(result.highlightedIds).toEqual(new Set([1, 2, 3, 4]));
    expect(result.nodes).toEqual(nodes);
    expect(keys(result.links)).toEqual([
      "8:7",
      "3:5",
      "7:8",
      "2:3",
      "4:2",
      "1:2",
    ]);
    expect(result.links.map((link) => link.dimmed)).toEqual([
      true,
      true,
      true,
      false,
      false,
      false,
    ]);
  });

  it("imports selected cross-filter neighbors without importing their other edges or neighbors", () => {
    const nodes = [
      node(1, 1),
      node(2),
      node(3),
      node(4, 1, 4),
      node(5, 2, 4),
      node(6, 3, 4),
      node(7, 1, 7),
      node(8, 2, 7),
    ];
    const links = [
      edge(1, 2),
      edge(4, 2, false),
      edge(2, 5, false),
      edge(4, 5),
      edge(4, 1),
      edge(5, 6),
      edge(7, 8),
    ];
    const result = dominanceDrawingGraph(nodes, links, new Set([1, 2, 3]), 2);

    expect(result.nodes.map((entry) => entry.id)).toEqual([1, 2, 3, 4, 5]);
    expect(result.highlightedIds).toEqual(new Set([1, 2, 4, 5]));
    expect(keys(result.links)).toEqual(["4:2", "2:5", "1:2"]);
    expect(result.links.every((link) => !link.dimmed)).toBe(true);
  });

  it("resets expansion and dimming for cleared, missing, or filtered selections", () => {
    const nodes = [node(1, 1), node(2), node(3)];
    const links = [edge(1, 2), edge(2, 3, false)];
    const visibleIds = new Set([1, 2, 99]);
    expect(
      dominanceDrawingGraph(nodes, links, visibleIds, 2).highlightedIds,
    ).toEqual(new Set([1, 2, 3]));

    for (const selectedId of [null, 99, 3]) {
      const result = dominanceDrawingGraph(
        nodes,
        links,
        visibleIds,
        selectedId,
      );
      expect(result.nodes).toEqual(nodes.slice(0, 2));
      expect(result.links).toEqual([{ ...links[0], dimmed: false }]);
      expect(result.highlightedIds).toBeNull();
    }
  });

  it("handles id zero, cycles, isolated selections, and empty graphs", () => {
    const nodes = [node(0, null), node(1, null), node(2, null), node(3, null)];
    const links = [edge(0, 1), edge(1, 2), edge(2, 0)];
    const cycle = dominanceDrawingGraph(nodes, links, new Set([0]), 0);
    expect(cycle.nodes).toEqual(nodes.slice(0, 3));
    expect(cycle.highlightedIds).toEqual(new Set([0, 1, 2]));
    expect(keys(cycle.links)).toEqual(["0:1", "2:0"]);
    expect(cycle.links.every((link) => !link.dimmed)).toBe(true);
    expect(dominanceDrawingGraph(nodes, links, new Set([3]), 3)).toEqual({
      nodes: [nodes[3]],
      links: [],
      highlightedIds: new Set([3]),
    });
    expect(dominanceDrawingGraph([], links, new Set([0]), 0)).toEqual({
      nodes: [],
      links: [],
      highlightedIds: null,
    });
  });

  it("keeps membership independent of input order while preserving node order and references", () => {
    const nodes = [node(1, 1), node(2), node(3), node(4), node(5)];
    const links = [
      edge(1, 2),
      edge(2, 3, false),
      edge(4, 2, false),
      edge(3, 5),
    ];
    const visibleIds = new Set([1, 2]);
    const first = dominanceDrawingGraph(nodes, links, visibleIds, 2);
    const reordered = [...nodes].reverse();
    const second = dominanceDrawingGraph(
      reordered,
      [...links].reverse(),
      visibleIds,
      2,
    );

    expect(new Set(second.nodes.map((entry) => entry.id))).toEqual(
      new Set(first.nodes.map((entry) => entry.id)),
    );
    expect(new Set(keys(second.links))).toEqual(new Set(keys(first.links)));
    expect(second.highlightedIds).toEqual(first.highlightedIds);
    expect(second.nodes.map((entry) => entry.id)).toEqual([4, 3, 2, 1]);
    second.nodes.forEach((entry, index) =>
      expect(entry).toBe(reordered[index + 1]),
    );
  });
});
