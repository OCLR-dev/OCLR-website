import { describe, expect, it } from "vitest";
import {
  DOMINANCE_EDGE_LENGTH,
  DOMINANCE_LABEL_HALF_WIDTH,
  DOMINANCE_LABEL_TOP,
  DOMINANCE_NODE_BOTTOM,
  DOMINANCE_SPACING_SCALE,
  dominanceLinkKey,
  dominanceLabelOpacity,
  dominanceFocusView,
  dominanceInterpolateView,
  dominanceNodeBounds,
  dominanceNodeRadius,
  dominanceSvgNumber,
  layoutDominanceGraph,
} from "../../src/lib/player-dominance-layout";
import type {
  DominanceLink,
  DominanceNode,
} from "../../src/lib/player-dominance-model";

const node = (id: number, factionId = 1, root = false): DominanceNode => ({
  id,
  username: `Player ${id}`,
  factionId,
  root,
  cyclic: false,
});
const edge = (
  source: number,
  target: number,
  primary = true,
): DominanceLink => ({
  source,
  target,
  primary,
  wins: 3,
  losses: 0,
});
type PositionedNode = ReturnType<typeof layoutDominanceGraph>[number];
const byId = (nodes: readonly PositionedNode[]) =>
  [...nodes].sort((a, b) => a.id - b.id);
const positions = (nodes: readonly PositionedNode[]) =>
  new Map(nodes.map((entry) => [entry.id, entry]));
const distance = (a: PositionedNode, b: PositionedNode) =>
  Math.hypot(a.x - b.x, a.y - b.y);

function expectSeparated(nodes: readonly PositionedNode[]) {
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i];
      const b = nodes[j];
      expect(distance(a, b)).toBeGreaterThan(
        dominanceNodeRadius(a) + dominanceNodeRadius(b),
      );
      // Check the complete two-line label reservation, not just the circles.
      const first = dominanceNodeBounds(a);
      const second = dominanceNodeBounds(b);
      expect(
        first.right <= second.left ||
          second.right <= first.left ||
          first.bottom <= second.top ||
          second.bottom <= first.top,
      ).toBe(true);
    }
  }
}

function orientation(a: PositionedNode, b: PositionedNode, c: PositionedNode) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function expectNoStraightCrossings(
  nodes: readonly PositionedNode[],
  links: readonly DominanceLink[],
) {
  const index = positions(nodes);
  const straight = links.filter(
    (link) => link.primary && link.source !== link.target,
  );
  for (let i = 0; i < straight.length; i++) {
    const first = straight[i];
    const a = index.get(first.source)!;
    const b = index.get(first.target)!;
    for (let j = i + 1; j < straight.length; j++) {
      const second = straight[j];
      if (
        first.source === second.source ||
        first.source === second.target ||
        first.target === second.source ||
        first.target === second.target
      )
        continue;
      const c = index.get(second.source)!;
      const d = index.get(second.target)!;
      expect(
        orientation(a, b, c) * orientation(a, b, d) < 0 &&
          orientation(c, d, a) * orientation(c, d, b) < 0,
      ).toBe(false);
    }
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    for (const other of nodes) {
      if (other.id === a.id || other.id === b.id) continue;
      const t = Math.max(
        0,
        Math.min(
          1,
          ((other.x - a.x) * dx + (other.y - a.y) * dy) / lengthSquared,
        ),
      );
      expect(
        Math.hypot(other.x - a.x - t * dx, other.y - a.y - t * dy),
      ).toBeGreaterThan(dominanceNodeRadius(other));
    }
  }
}

function bounds(nodes: readonly PositionedNode[]) {
  return {
    left: Math.min(...nodes.map((entry) => entry.x)),
    right: Math.max(...nodes.map((entry) => entry.x)),
    top: Math.min(...nodes.map((entry) => entry.y)),
    bottom: Math.max(...nodes.map((entry) => entry.y)),
  };
}

function tier(entry: PositionedNode) {
  return {
    level: entry.level,
    branch: entry.branch,
    tierLabel: entry.tierLabel,
    cycleId: entry.cycleId,
  };
}

describe("dominance SVG number serialization", () => {
  it.each([
    [406.45510840967125, 406.4551084096712, "406.455"],
    [-2794.6944706257364, -2794.694470625736, "-2794.694"],
    [3569.4370567073543, 3569.4370567073524, "3569.437"],
  ])(
    "normalizes server/browser coordinate differences: %s",
    (server, client, expected) => {
      expect(dominanceSvgNumber(server)).toBe(expected);
      expect(dominanceSvgNumber(client)).toBe(expected);
    },
  );

  it("keeps subpixel precision and normalizes negative zero", () => {
    expect(dominanceSvgNumber(12.34567)).toBe("12.346");
    expect(dominanceSvgNumber(-0.00001)).toBe("0");
    expect(dominanceSvgNumber(256)).toBe("256");
  });
});

describe("organic static dominance layout", () => {
  it.each([
    [1, 48],
    [2, 43.2],
    [3, 38.4],
    [4, 33.6],
    [5, 28.8],
    [6, 24],
    [7, 24],
    [1000, 24],
    [null, 24],
  ])("uses a fixed diameter for layer %s: %s", (level, diameter) => {
    expect(dominanceNodeRadius({ level }) * 2).toBeCloseTo(diameter);
  });

  it("uses complete-graph layers for size, independent of win margins and secondary edges", () => {
    const nodes = Array.from({ length: 9 }, (_, index) => node(index + 1));
    const links = nodes
      .slice(1, 8)
      .map((entry) => edge(entry.id - 1, entry.id));
    const result = layoutDominanceGraph(nodes, links);
    expect(result.map((entry) => entry.level)).toEqual([
      1,
      2,
      3,
      4,
      5,
      6,
      7,
      8,
      null,
    ]);
    const changedMargins = layoutDominanceGraph(nodes, [
      ...links.map((link) => ({ ...link, wins: 100000 })),
      edge(8, 1, false),
    ]);
    expect(changedMargins.map(dominanceNodeRadius)).toEqual(
      result.map(dominanceNodeRadius),
    );
    // Filtering retains the layer and size already derived from the complete graph.
    expect(
      dominanceNodeRadius(result.filter((entry) => entry.id === 4)[0]) * 2,
    ).toBeCloseTo(33.6);
    expect(dominanceNodeRadius(result[8]) * 2).toBe(24);
  });

  it("gives primary cycle members the same top-layer size", () => {
    const result = layoutDominanceGraph(
      [node(1), node(2), node(3)],
      [edge(1, 2), edge(2, 1), edge(2, 3)],
    );
    expect(result.map((entry) => entry.level)).toEqual([1, 1, 2]);
    expect(dominanceNodeRadius(result[0]) * 2).toBe(48);
    expect(dominanceNodeRadius(result[1]) * 2).toBe(48);
    expect(dominanceNodeRadius(result[2]) * 2).toBeCloseTo(43.2);
  });

  it.each([
    { width: 1150, height: 768 },
    { width: 390, height: 432 },
  ])(
    "zooms in to the player while preserving layer size ratios: %j",
    (canvas) => {
      const current = { width: 11500, height: 7680 };
      const target = { x: 123, y: -456, level: 1 };
      const view = dominanceFocusView(target, current, canvas);
      expect(view.width).toBeLessThan(current.width);
      expect(view.height).toBeLessThan(current.height);
      expect(view.x + view.width / 2).toBeCloseTo(target.x);
      expect(view.y + view.height / 2).toBeCloseTo(target.y);
      expect(view.width / view.height).toBeCloseTo(
        current.width / current.height,
      );
      const scale = Math.min(
        canvas.width / view.width,
        canvas.height / view.height,
      );
      expect(scale).toBeCloseTo(1);
      expect(dominanceNodeRadius(target) * 2 * scale).toBeCloseTo(48);
      const smaller = { ...target, level: 6 };
      expect(dominanceFocusView(smaller, current, canvas)).toEqual(view);
      expect(dominanceNodeRadius(smaller) * 2 * scale).toBeCloseTo(24);
    },
  );

  it("retains closer manual zoom when focusing another player", () => {
    const current = { width: 575, height: 384 };
    const view = dominanceFocusView({ x: 123, y: -456 }, current, {
      width: 1150,
      height: 768,
    });
    expect(view.width).toBe(current.width);
    expect(view.height).toBe(current.height);
    expect(view.x + view.width / 2).toBeCloseTo(123);
    expect(view.y + view.height / 2).toBeCloseTo(-456);
  });

  it("centres without changing zoom before the canvas has a measurable size", () => {
    expect(
      dominanceFocusView(
        { x: 100, y: 200 },
        { width: 1000, height: 800 },
        { width: 0, height: 0 },
      ),
    ).toEqual({ x: -400, y: -200, width: 1000, height: 800 });
  });

  it("smoothly interpolates the focus centre and proportional zoom without overshoot", () => {
    const from = { x: -5000, y: -2500, width: 10000, height: 5000 };
    const to = { x: -400, y: -50, width: 1000, height: 500 };
    expect(dominanceInterpolateView(from, to, -1)).toEqual(from);
    expect(dominanceInterpolateView(from, to, 0)).toEqual(from);
    expect(dominanceInterpolateView(from, to, 1)).toEqual(to);
    expect(dominanceInterpolateView(from, to, 2)).toEqual(to);
    const middle = dominanceInterpolateView(from, to, 0.5);
    expect(middle.x + middle.width / 2).toBeCloseTo(50);
    expect(middle.y + middle.height / 2).toBeCloseTo(100);
    expect(middle.width).toBeCloseTo(Math.sqrt(from.width * to.width));
    let previous = from;
    for (const progress of [0.1, 0.25, 0.5, 0.75, 0.9, 1]) {
      const frame = dominanceInterpolateView(from, to, progress);
      expect(frame.width).toBeLessThan(previous.width);
      expect(frame.width).toBeGreaterThanOrEqual(to.width);
      expect(frame.width / frame.height).toBeCloseTo(2);
      expect(frame.x + frame.width / 2).toBeGreaterThan(
        previous.x + previous.width / 2,
      );
      previous = frame;
    }
  });

  it.each([
    [0, 0, 0],
    [0.35, 0, 0],
    [0.625, 0.5, 0],
    [0.925, 1, 0.5],
    [1.2, 1, 1],
    [2, 1, 1],
  ])(
    "progressively reveals names before tiers at scale %s",
    (scale, name, tier) => {
      const result = dominanceLabelOpacity(scale);
      expect(result.name).toBeCloseTo(name);
      expect(result.tier).toBeCloseTo(tier);
    },
  );

  it("handles empty input and shares the renderer's radii and label bounds", () => {
    expect(layoutDominanceGraph([], [])).toEqual([]);
    expect(dominanceNodeRadius({ level: null })).toBe(12);
    expect(dominanceNodeRadius({ level: 1 })).toBe(24);
    expect(DOMINANCE_LABEL_HALF_WIDTH).toBeGreaterThanOrEqual(96);
    expect(DOMINANCE_LABEL_TOP).toBeLessThanOrEqual(-44);
    expect(DOMINANCE_NODE_BOTTOM).toBeGreaterThanOrEqual(88);
    expect(dominanceLinkKey(edge(3, 8))).toBe("3:8");
  });

  it("halves displayed connection lengths while preserving avatar sizes and tier labels", () => {
    const nodes = [node(1, 1, true), node(2), node(3)];
    const links = [edge(1, 2), edge(2, 3)];
    const original = layoutDominanceGraph(nodes, links);
    const compact = layoutDominanceGraph(nodes, links, DOMINANCE_SPACING_SCALE);
    expect(DOMINANCE_SPACING_SCALE).toBe(0.5);
    for (let i = 0; i < compact.length; i++) {
      expect(compact[i].x).toBe(original[i].x / 2);
      expect(compact[i].y).toBe(original[i].y / 2);
      expect(compact[i].fx).toBe(compact[i].x);
      expect(compact[i].fy).toBe(compact[i].y);
      expect(compact[i].tierLabel).toBe(original[i].tierLabel);
      expect(dominanceNodeRadius(compact[i])).toBe(
        dominanceNodeRadius(original[i]),
      );
      if (i > 0) {
        expect(distance(compact[i - 1], compact[i])).toBeCloseTo(
          distance(original[i - 1], original[i]) / 2,
        );
        expect(distance(compact[i - 1], compact[i])).toBeGreaterThan(
          dominanceNodeRadius(compact[i - 1]) + dominanceNodeRadius(compact[i]),
        );
      }
    }
  });

  it("copies fields, preserves input order and fixes positions without mutating frozen inputs", () => {
    const nodes = Object.freeze([
      Object.freeze({ ...node(2), detail: { name: "kept" }, x: 999 }),
      Object.freeze({
        ...node(1, 1, true),
        detail: { name: "also kept" },
        x: -999,
      }),
    ]);
    const links = Object.freeze([Object.freeze(edge(1, 2))]);
    const result = layoutDominanceGraph(nodes, links);
    expect(result.map((entry) => entry.id)).toEqual([2, 1]);
    expect(result[0]).not.toBe(nodes[0]);
    expect(result[0].detail).toBe(nodes[0].detail);
    expect(nodes[0].x).toBe(999);
    for (const entry of result) {
      expect(entry).toMatchObject({ fx: entry.x, fy: entry.y, z: 0, fz: 0 });
      expect(Number.isFinite(entry.x) && Number.isFinite(entry.y)).toBe(true);
    }
    expectSeparated(result);
  });

  it("grows branches around their top player instead of putting the top on a top row", () => {
    const nodes = Array.from({ length: 13 }, (_, index) =>
      node(index + 1, 1, index === 0),
    );
    const links = [
      ...Array.from({ length: 6 }, (_, index) => edge(1, index + 2)),
      ...Array.from({ length: 6 }, (_, index) => edge(index + 2, index + 8)),
    ];
    const result = layoutDominanceGraph(nodes, links);
    const root = result[0];
    const children = result.slice(1, 7);
    const area = bounds(children);
    expect(root.x).toBeGreaterThan(area.left);
    expect(root.x).toBeLessThan(area.right);
    expect(root.y).toBeGreaterThan(area.top);
    expect(root.y).toBeLessThan(area.bottom);
    const meanX =
      children.reduce((sum, entry) => sum + entry.x, 0) / children.length;
    const meanY =
      children.reduce((sum, entry) => sum + entry.y, 0) / children.length;
    expect(Math.hypot(root.x - meanX, root.y - meanY)).toBeLessThan(
      DOMINANCE_EDGE_LENGTH * 0.2,
    );
    expect(
      new Set(children.map((entry) => Math.round(entry.y))).size,
    ).toBeGreaterThan(4);
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
  });

  it("keeps ordinary main-edge lengths close while separating branching names and tiers", () => {
    const nodes = Array.from({ length: 13 }, (_, index) => node(index + 1));
    const links = [
      edge(1, 2),
      edge(1, 3),
      edge(1, 4),
      edge(1, 5),
      edge(2, 6),
      edge(2, 7),
      edge(3, 8),
      edge(3, 9),
      edge(4, 10),
      edge(4, 11),
      edge(5, 12),
      edge(5, 13),
    ];
    const result = layoutDominanceGraph(nodes, links);
    const index = positions(result);
    const lengths = links
      .map((link) => distance(index.get(link.source)!, index.get(link.target)!))
      .sort((a, b) => a - b);
    expect(lengths[0]).toBeGreaterThanOrEqual(DOMINANCE_EDGE_LENGTH - 1e-6);
    expect(lengths[Math.floor(lengths.length / 2)]).toBeLessThan(
      DOMINANCE_EDGE_LENGTH * 1.7,
    );
    expect(lengths.at(-1)! / lengths[0]).toBeLessThan(2.5);
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
  });

  it("gives uneven but modest branches collision-free main segments", () => {
    const nodes = Array.from({ length: 12 }, (_, index) => node(index + 1));
    const links = [
      edge(1, 2),
      edge(1, 3),
      edge(1, 4),
      edge(2, 5),
      edge(5, 6),
      edge(6, 7),
      edge(3, 8),
      edge(3, 9),
      edge(4, 10),
      edge(10, 11),
      edge(11, 12),
    ];
    const result = layoutDominanceGraph(nodes, links);
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
  });

  it("keeps singleton groups unlayered even with secondary links or stale root flags", () => {
    const nodes = [
      node(1, 1, true),
      node(2),
      node(3, 3),
      node(4, 4, true),
      node(5, 5, true),
      node(6, 6),
    ];
    const result = layoutDominanceGraph(nodes, [edge(1, 2), edge(3, 4, false)]);
    for (const entry of result.slice(0, 2)) expect(entry.level).not.toBeNull();
    for (const entry of result.slice(2)) {
      expect(tier(entry)).toEqual({
        level: null,
        branch: "",
        tierLabel: null,
        cycleId: null,
      });
      expect(dominanceNodeRadius(entry)).toBe(12);
    }
    expectSeparated(result);
  });

  it("places isolates near their most frequent teammate without moving factions or covering primary edges", () => {
    const members = [node(1), node(2), node(3, 3), node(4, 3)];
    const nodes: DominanceNode[] = [
      ...members,
      { ...node(9, 9), teammateId: 4 },
      { ...node(10, 10), teammateId: 1 },
    ];
    const links = [edge(1, 2), edge(3, 4)];
    const result = layoutDominanceGraph(nodes, links);
    const index = positions(result);
    expect(result.slice(0, members.length)).toEqual(
      layoutDominanceGraph(members, links),
    );
    for (const [id, teammateId] of [
      [9, 4],
      [10, 1],
    ]) {
      expect(
        distance(index.get(id)!, index.get(teammateId)!),
      ).toBeLessThanOrEqual(DOMINANCE_EDGE_LENGTH * 2);
      expect(tier(index.get(id)!)).toEqual({
        level: null,
        branch: "",
        tierLabel: null,
        cycleId: null,
      });
    }
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
  });

  it("resolves isolated teammate chains and mutual preferences deterministically with safe missing-player fallbacks", () => {
    const nodes: DominanceNode[] = [
      node(1),
      node(2),
      { ...node(10, 10), teammateId: 20 },
      { ...node(20, 20), teammateId: 30 },
      { ...node(30, 30), teammateId: 2 },
      { ...node(40, 40), teammateId: 50 },
      { ...node(50, 50), teammateId: 40 },
      { ...node(60, 60), teammateId: 999 },
      { ...node(70, 70), teammateId: 70 },
    ];
    const links = [edge(1, 2)];
    const result = layoutDominanceGraph(nodes, links);
    const index = positions(result);
    for (const [id, teammateId] of [
      [10, 20],
      [20, 30],
      [30, 2],
      [40, 50],
    ])
      expect(
        distance(index.get(id)!, index.get(teammateId)!),
      ).toBeLessThanOrEqual(DOMINANCE_EDGE_LENGTH * 2);
    expect(result.slice(2).every((entry) => entry.level === null)).toBe(true);
    expect(
      result.every(
        (entry) => Number.isFinite(entry.x) && Number.isFinite(entry.y),
      ),
    ).toBe(true);
    expect(byId(layoutDominanceGraph([...nodes].reverse(), links))).toEqual(
      byId(result),
    );
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
  });

  it("scatters isolates through free space between factions without covering main edges", () => {
    const nodes: DominanceNode[] = [];
    const links: DominanceLink[] = [];
    for (let faction = 0; faction < 6; faction++) {
      const root = faction * 5 + 1;
      for (let i = 0; i < 5; i++) nodes.push(node(root + i, root, i === 0));
      for (let i = 1; i < 5; i++) links.push(edge(root, root + i));
    }
    nodes.push(
      ...Array.from({ length: 60 }, (_, index) =>
        node(index + 100, index + 100),
      ),
    );
    const result = layoutDominanceGraph(nodes, links);
    const connected = result.slice(0, 30);
    const isolated = result.slice(30);
    const area = bounds(connected);
    expect(
      isolated.some(
        (entry) =>
          entry.x > area.left &&
          entry.x < area.right &&
          entry.y > area.top &&
          entry.y < area.bottom,
      ),
    ).toBe(true);
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
    expect(
      new Set(isolated.map((entry) => Math.round(Math.hypot(entry.x, entry.y))))
        .size,
    ).toBeGreaterThan(40);
  });

  it("naturally fills an entirely edgeless graph without rings, rows or a regular grid", () => {
    const nodes = Array.from({ length: 180 }, (_, index) =>
      node(index + 1, index + 1, true),
    );
    const result = layoutDominanceGraph(nodes, []);
    expectSeparated(result);
    expect(
      new Set(result.map((entry) => Math.round(entry.x))).size,
    ).toBeGreaterThan(130);
    expect(
      new Set(result.map((entry) => Math.round(entry.y))).size,
    ).toBeGreaterThan(130);
    expect(
      new Set(result.map((entry) => Math.round(Math.hypot(entry.x, entry.y))))
        .size,
    ).toBeGreaterThan(120);
    const area = bounds(result);
    const ratio = (area.right - area.left) / (area.bottom - area.top);
    expect(ratio).toBeGreaterThan(0.5);
    expect(ratio).toBeLessThan(2);
    for (const entry of result)
      expect(tier(entry)).toEqual({
        level: null,
        branch: "",
        tierLabel: null,
        cycleId: null,
      });
  });

  it("places actual cycle members on a central ring and grows attached descendants outward", () => {
    // Deliberately ignore cyclic flags: the primary topology is authoritative.
    const nodes = Array.from({ length: 9 }, (_, index) => node(index + 1));
    const links = [
      edge(1, 3),
      edge(3, 2),
      edge(2, 1),
      edge(1, 4),
      edge(3, 5),
      edge(2, 6),
      edge(4, 7),
      edge(5, 8),
      edge(6, 9),
    ];
    const result = layoutDominanceGraph(nodes, links);
    const ring = result.slice(0, 3);
    const centre = {
      x: ring.reduce((sum, entry) => sum + entry.x, 0) / 3,
      y: ring.reduce((sum, entry) => sum + entry.y, 0) / 3,
    };
    const radii = ring.map((entry) =>
      Math.hypot(entry.x - centre.x, entry.y - centre.y),
    );
    expect(radii[0]).toBeGreaterThan(0);
    for (const radius of radii) expect(radius).toBeCloseTo(radii[0], 8);
    expect(Math.abs(orientation(ring[0], ring[1], ring[2]))).toBeGreaterThan(
      1000,
    );
    for (const entry of result.slice(3))
      expect(
        Math.hypot(entry.x - centre.x, entry.y - centre.y),
      ).toBeGreaterThan(radii[0] + 50);
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
  });

  it("treats the whole ring as one level-one virtual parent for branch numbering", () => {
    const nodes = Array.from({ length: 8 }, (_, index) => node(index + 1));
    const links = [
      edge(3, 2),
      edge(2, 1),
      edge(1, 3),
      edge(3, 4),
      edge(1, 5),
      edge(2, 6),
      edge(4, 7),
      edge(5, 8),
    ];
    const result = layoutDominanceGraph(nodes, links);
    for (const [index, entry] of result.slice(0, 3).entries())
      expect(tier(entry)).toEqual({
        level: 1,
        branch: "",
        tierLabel: `1${"αβγ"[index]}`,
        cycleId: 1,
      });
    expect(result.slice(0, 3).map((entry) => entry.cycleLabel)).toEqual([
      "α",
      "β",
      "γ",
    ]);
    expect(result.slice(3).map((entry) => entry.tierLabel)).toEqual([
      "2A",
      "2B",
      "2C",
      "3A",
      "3B",
    ]);
    for (const entry of result.slice(3)) expect(entry.cycleId).toBeNull();
  });

  it("ranks only cycle members by full-graph connections without passing Greek labels to descendants", () => {
    const nodes = [node(1), node(2), node(3), node(4), node(5, 5), node(6, 6)];
    const links = [
      edge(1, 2),
      edge(2, 3),
      edge(3, 1),
      edge(2, 4),
      edge(5, 3, false),
      edge(3, 6, false),
    ];
    const result = layoutDominanceGraph(nodes, links);
    expect(result.map((entry) => entry.tierLabel)).toEqual([
      "1γ",
      "1β",
      "1α",
      "2",
      null,
      null,
    ]);
    expect(result.map((entry) => entry.cycleLabel)).toEqual([
      "γ",
      "β",
      "α",
      null,
      null,
      null,
    ]);
    expect(result.every((entry) => entry.branch === "")).toBe(true);
  });

  it("inherits branch letters down chains and appends letters at another fork", () => {
    const nodes = Array.from({ length: 8 }, (_, index) => node(index + 1));
    const links = [
      edge(1, 2),
      edge(2, 3),
      edge(2, 8),
      edge(3, 4),
      edge(4, 5),
      edge(4, 6),
      edge(6, 7),
    ];
    const result = layoutDominanceGraph(nodes, links);
    expect(result.map((entry) => entry.tierLabel)).toEqual([
      "1",
      "2",
      "3A",
      "4A",
      "5AA",
      "5AB",
      "6AB",
      "3B",
    ]);
    expect(result.map((entry) => entry.branch)).toEqual([
      "",
      "",
      "A",
      "A",
      "AA",
      "AB",
      "AB",
      "B",
    ]);
  });

  it("keeps chains letterless and uses lowercase siblings after Z without nested-fork ambiguity", () => {
    const chain = layoutDominanceGraph(
      [node(1), node(2), node(3)],
      [edge(1, 2), edge(2, 3)],
    );
    expect(chain.map((entry) => entry.tierLabel)).toEqual(["1", "2", "3"]);
    const nodes = Array.from({ length: 60 }, (_, index) => node(index + 1));
    const links = [
      ...Array.from({ length: 28 }, (_, index) => edge(1, index + 2)),
      edge(2, 30),
      edge(2, 31),
      ...Array.from({ length: 28 }, (_, index) => edge(index + 2, index + 32)),
      edge(59, 60),
    ];
    const result = positions(layoutDominanceGraph(nodes, links));
    expect(result.get(27)!.branch).toBe("Z");
    expect(result.get(28)!.branch).toBe("a");
    expect(result.get(29)!.branch).toBe("b");
    expect(result.get(30)!.branch).toBe("AA");
    expect(result.get(58)!.branch).toBe("a");
    expect(result.get(58)!.level).toBe(result.get(30)!.level);
    expect(result.get(58)!.tierLabel).not.toBe(result.get(30)!.tierLabel);
    expect(
      new Set([
        result.get(30)!.branch,
        result.get(31)!.branch,
        result.get(58)!.branch,
      ]).size,
    ).toBe(3);
  });

  it.each([1, 2])(
    "uses all 52 letters before bracketed codes at parent layer %s and inherits lowercase branches",
    (parentId) => {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
      const nodes = Array.from({ length: parentId + 57 }, (_, index) =>
        node(index + 1),
      );
      const lowercaseChild = parentId + 27;
      const forkStart = parentId + 55;
      const links = [
        ...(parentId === 2 ? [edge(1, 2)] : []),
        ...Array.from({ length: 54 }, (_, index) =>
          edge(parentId, parentId + index + 1),
        ),
        edge(lowercaseChild, forkStart),
        edge(lowercaseChild, forkStart + 1),
        edge(forkStart, forkStart + 2),
      ];
      const result = layoutDominanceGraph(nodes, links);
      const siblings = result.slice(parentId, parentId + 54);
      expect(siblings.map((entry) => entry.branch)).toEqual([
        ...alphabet,
        "[AA]",
        "[AB]",
      ]);
      expect(siblings.map((entry) => entry.tierLabel)).toEqual(
        siblings.map((entry) => `${parentId + 1}${entry.branch}`),
      );
      expect(result.slice(parentId + 54).map((entry) => entry.branch)).toEqual([
        "aA",
        "aB",
        "aA",
      ]);
    },
  );

  it("never lets same-faction or cross-faction secondary edges alter ancestry", () => {
    const nodes = [node(1), node(2), node(3), node(4, 4), node(5, 4)];
    const links = [edge(1, 2), edge(2, 3), edge(4, 5)];
    const base = layoutDominanceGraph(nodes, links);
    const related = layoutDominanceGraph(nodes, [
      ...links,
      edge(3, 1, false),
      edge(3, 4, false),
      edge(5, 2, false),
    ]);
    expect(related.map(tier)).toEqual(base.map(tier));
    expect(related.every((entry) => entry.cycleId === null)).toBe(true);
    // Related factions may move closer; local main-edge geometry remains fixed.
    expect(distance(related[0], related[1])).toBeCloseTo(
      distance(base[0], base[1]),
      8,
    );
    expect(distance(related[3], related[4])).toBeCloseTo(
      distance(base[3], base[4]),
      8,
    );
  });

  it("handles reciprocal and self cycles without treating descendants as cycle members", () => {
    const nodes = [node(1), node(2), node(3, 3), node(4, 3)];
    const links = [edge(1, 2), edge(2, 1), edge(3, 3), edge(3, 4)];
    const result = layoutDominanceGraph(nodes, links);
    expect(result.map((entry) => entry.cycleId)).toEqual([1, 1, 3, null]);
    expect(result.map((entry) => entry.level)).toEqual([1, 1, 1, 2]);
    expectSeparated(result);
  });

  it("organically separates many small factions without a shelf of aligned tops", () => {
    const nodes: DominanceNode[] = [];
    const links: DominanceLink[] = [];
    for (let faction = 0; faction < 24; faction++) {
      const root = faction * 3 + 1;
      nodes.push(
        node(root, root, true),
        node(root + 1, root),
        node(root + 2, root),
      );
      links.push(edge(root, root + 1), edge(root, root + 2));
    }
    const result = layoutDominanceGraph(nodes, links);
    const roots = result.filter((entry) => entry.level === 1);
    expect(
      new Set(roots.map((entry) => Math.round(entry.x))).size,
    ).toBeGreaterThan(18);
    expect(
      new Set(roots.map((entry) => Math.round(entry.y))).size,
    ).toBeGreaterThan(18);
    expectSeparated(result);
    expectNoStraightCrossings(result, links);
  });

  it("is stable across repeated calls and reordered inputs while returning input order", () => {
    const nodes = [
      node(1),
      node(2),
      node(3),
      node(4),
      node(5, 5, true),
      node(6, 5),
      node(7, 7),
    ];
    const links = [
      edge(1, 3),
      edge(3, 2),
      edge(2, 1),
      edge(2, 4),
      edge(5, 6),
      edge(4, 5, false),
    ];
    const first = layoutDominanceGraph(nodes, links);
    expect(layoutDominanceGraph(nodes, links)).toEqual(first);
    const reversed = layoutDominanceGraph(
      [...nodes].reverse(),
      [...links].reverse(),
    );
    expect(reversed.map((entry) => entry.id)).toEqual(
      [...nodes].reverse().map((entry) => entry.id),
    );
    expect(byId(reversed)).toEqual(byId(first));
  });

  it.each([1, 2])(
    "packs a wide fork at layer %s into compact staggered rings without overlapping labels",
    (parentId) => {
      const count = 40;
      const nodes = Array.from({ length: parentId + count }, (_, index) =>
        node(index + 1),
      );
      const links = [
        ...(parentId === 2 ? [edge(1, 2)] : []),
        ...Array.from({ length: count }, (_, index) =>
          edge(parentId, parentId + index + 1),
        ),
      ];
      const result = layoutDominanceGraph(nodes, links);
      const parent = result[parentId - 1];
      const radii = result
        .slice(parentId)
        .map((entry) => distance(parent, entry));
      expect(
        new Set(radii.map((radius) => Math.round(radius))).size,
      ).toBeGreaterThan(1);
      expect(Math.max(...radii)).toBeLessThan(2_000);
      expectSeparated(result);
      expect(
        byId(layoutDominanceGraph([...nodes].reverse(), [...links].reverse())),
      ).toEqual(byId(result));
    },
  );

  it("packs a large top fan within a square-root radius with unique sibling labels", () => {
    const count = 1_500;
    const nodes = Array.from({ length: count + 1 }, (_, index) =>
      node(index + 1),
    );
    const links = Array.from({ length: count }, (_, index) =>
      edge(1, index + 2),
    );
    const result = layoutDominanceGraph(nodes, links);
    const children = result.slice(1);
    expect(new Set(children.map((entry) => entry.tierLabel)).size).toBe(count);
    for (let i = 0; i < children.length; i++) {
      const entry = children[i];
      expect(entry.level).toBe(2);
      expect(Number.isFinite(entry.x) && Number.isFinite(entry.y)).toBe(true);
      expect(distance(result[0], entry)).toBeLessThan(
        DOMINANCE_EDGE_LENGTH * Math.sqrt(count),
      );
      // Consecutive IDs are neighbours within a ring or cross a radial band.
      // Keep this large fixture linear instead of checking every pair.
      expect(
        distance(entry, children[(i + 1) % children.length]),
      ).toBeGreaterThan(125);
    }
  });

  it("keeps a dense non-root fan compact and outward while preserving descendant branches", () => {
    // A wide non-root fork uses staggered bands in its outward cone, rather than
    // lengthening every sibling edge or escaping into a rightward row.
    const fanCount = 256;
    const tailCount = 8;
    const nodes = Array.from({ length: fanCount + tailCount + 2 }, (_, index) =>
      node(index + 1, 1, index === 0),
    );
    const links = [
      edge(1, 2),
      ...Array.from({ length: fanCount }, (_, index) => edge(2, index + 3)),
      ...Array.from({ length: tailCount }, (_, index) =>
        edge(index === 0 ? 3 : fanCount + 2 + index, fanCount + 3 + index),
      ),
    ];
    const result = layoutDominanceGraph(nodes, links);
    const [root, parent] = result;
    const trunkLength = distance(root, parent);
    const ux = (parent.x - root.x) / trunkLength;
    const uy = (parent.y - root.y) / trunkLength;
    const fan = result.slice(2, fanCount + 2);
    const sides: number[] = [];
    for (const child of fan) {
      const dx = child.x - parent.x;
      const dy = child.y - parent.y;
      const length = Math.hypot(dx, dy);
      expect(length).toBeLessThan(
        DOMINANCE_EDGE_LENGTH * Math.sqrt(fanCount) * 2,
      );
      // The fan retains its parent's outward cone, even when it faces left.
      expect((dx * ux + dy * uy) / length).toBeGreaterThan(0.3);
      sides.push((ux * dy - uy * dx) / length);
      expect(child.level).toBe(3);
    }
    expect(Math.min(...sides)).toBeLessThan(-0.5);
    expect(Math.max(...sides)).toBeGreaterThan(0.5);
    let previous = result[2];
    for (const [index, entry] of result.slice(fanCount + 2).entries()) {
      expect(entry.tierLabel).toBe(`${index + 4}A`);
      expect(Number.isFinite(entry.x) && Number.isFinite(entry.y)).toBe(true);
      expect(distance(previous, entry)).toBeLessThan(DOMINANCE_EDGE_LENGTH * 7);
      previous = entry;
    }
    expectSeparated(result);
  });

  it.each([1, 2])(
    "keeps small forks and chains near their parents inside a wide fork at layer %s",
    (parentId) => {
      const count = 64;
      const nodes = Array.from({ length: parentId + count * 4 }, (_, index) =>
        node(index + 1),
      );
      const fanLinks = Array.from({ length: count }, (_, index) =>
        edge(parentId, parentId + index + 1),
      );
      const smallLinks = Array.from({ length: count }, (_, index) => {
        const parent = parentId + index + 1;
        const first = parentId + count + index * 3 + 1;
        return [
          edge(parent, first),
          edge(parent, first + 1),
          edge(first, first + 2),
        ];
      }).flat();
      const links = [
        ...(parentId === 2 ? [edge(1, 2)] : []),
        ...fanLinks,
        ...smallLinks,
      ];
      const result = layoutDominanceGraph(nodes, links);
      const index = positions(result);
      // Dense spokes may cross, but must not push a tiny descendant branch all
      // the way past the occupied bounds of the entire, growing component.
      for (const link of smallLinks) {
        expect(
          distance(index.get(link.source)!, index.get(link.target)!),
        ).toBeLessThan(DOMINANCE_EDGE_LENGTH * 7);
      }
      expectSeparated(result);
      expect(
        byId(layoutDominanceGraph([...nodes].reverse(), [...links].reverse())),
      ).toEqual(byId(result));
    },
  );

  it("handles a 20,000-player chain with iterative traversal and finite, near-equal steps", () => {
    const count = 20_000;
    const nodes = Array.from({ length: count }, (_, index) =>
      node(index + 1, 1, index === 0),
    );
    const links = Array.from({ length: count - 1 }, (_, index) =>
      edge(index + 1, index + 2),
    );
    const result = layoutDominanceGraph(nodes, links);
    expect(result).toHaveLength(count);
    for (let i = 0; i < result.length; i++) {
      expect(Number.isFinite(result[i].x) && Number.isFinite(result[i].y)).toBe(
        true,
      );
      expect(result[i].level).toBe(i + 1);
      expect(result[i].branch).toBe("");
      if (i > 0) {
        const length = distance(result[i], result[i - 1]);
        expect(length).toBeGreaterThanOrEqual(DOMINANCE_EDGE_LENGTH - 1e-6);
        expect(length).toBeLessThan(DOMINANCE_EDGE_LENGTH + 6);
      }
    }
  });
});
