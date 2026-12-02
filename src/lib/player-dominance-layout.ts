import type { DominanceLink, DominanceNode } from "./player-dominance-model";
import { dominanceCycleLabels } from "./player-dominance-cycle";

/** Also used by the renderer when fitting names and tier labels into the view. */
export const DOMINANCE_LABEL_HALF_WIDTH = 96;
export const DOMINANCE_LABEL_WIDTH = DOMINANCE_LABEL_HALF_WIDTH * 2;
export const DOMINANCE_LABEL_TOP = -48;
export const DOMINANCE_NODE_BOTTOM = 96;
export const DOMINANCE_EDGE_LENGTH = 256;
/** Compact node centres without shrinking avatars or text alongside them. */
export const DOMINANCE_SPACING_SCALE = 0.5;

/** Fade names in before the secondary tier labels, using the SVG's rendered scale. */
export function dominanceLabelOpacity(scale: number) {
  const fade = (start: number) =>
    Math.max(0, Math.min(1, (scale - start) / 0.55));
  return { name: fade(0.35), tier: fade(0.65) };
}

/** Five fixed increases above the 24px base diameter, capped at 2×. */
export function dominanceNodeRadius(node: { level: number | null }): number {
  const steps =
    node.level === null ? 0 : Math.max(0, Math.min(5, 6 - node.level));
  return 12 * (1 + steps / 5);
}

/** Centre at least at 1:1 scale; retain closer zoom and relative node sizes. */
export function dominanceFocusView(
  node: { x: number; y: number },
  view: { width: number; height: number },
  canvas: { width: number; height: number },
) {
  const factor =
    canvas.width > 0 && canvas.height > 0
      ? Math.min(1, canvas.width / view.width, canvas.height / view.height)
      : 1;
  const width = view.width * factor;
  const height = view.height * factor;
  return {
    x: node.x - width / 2,
    y: node.y - height / 2,
    width,
    height,
  };
}

/** Ease the camera centre and interpolate zoom proportionally between frames. */
export function dominanceInterpolateView(
  from: { x: number; y: number; width: number; height: number },
  to: { x: number; y: number; width: number; height: number },
  progress: number,
) {
  if (progress <= 0) return from;
  if (progress >= 1) return to;
  const eased = progress * progress * (3 - 2 * progress);
  const width = from.width * (to.width / from.width) ** eased;
  const height = from.height * (to.height / from.height) ** eased;
  const startX = from.x + from.width / 2;
  const startY = from.y + from.height / 2;
  return {
    x: startX + (to.x + to.width / 2 - startX) * eased - width / 2,
    y: startY + (to.y + to.height / 2 - startY) * eased - height / 2,
    width,
    height,
  };
}

/** Complete avatar and two-line label bounds in graph coordinates. */
export function dominanceNodeBounds(node: {
  level: number | null;
  x: number;
  y: number;
}) {
  const radius = dominanceNodeRadius(node);
  const halfWidth = Math.max(DOMINANCE_LABEL_HALF_WIDTH, radius + 4);
  return {
    left: node.x - halfWidth,
    right: node.x + halfWidth,
    top: node.y + Math.min(DOMINANCE_LABEL_TOP, -radius - 4),
    bottom: node.y + Math.max(DOMINANCE_NODE_BOTTOM, radius + 52),
  };
}

/** Client-only layout information; none of these fields belongs to the read model. */
export type DominancePosition = {
  x: number;
  y: number;
  z: 0;
  fx: number;
  fy: number;
  fz: 0;
  level: number | null;
  branch: string;
  tierLabel: string | null;
  cycleId: number | null;
  /** Connection-count rank within the primary cycle, separate from branch letters. */
  cycleLabel: string | null;
};

/** Keep SVG attributes identical across server/browser floating-point math. */
export function dominanceSvgNumber(value: number): string {
  return String(Number(value.toFixed(3)));
}

type EndpointPair = Pick<DominanceLink, "source" | "target">;

export function dominanceLinkKey(link: EndpointPair): string {
  return `${link.source}:${link.target}`;
}

type Point = { x: number; y: number };
type Rect = { left: number; right: number; top: number; bottom: number };
type Segment = { a: Point; b: Point; source: number; target: number };
type Obstacle =
  { kind: "node"; id: number; rect: Rect } | { kind: "edge"; segment: Segment };
type Tier = Pick<
  DominancePosition,
  "level" | "branch" | "tierLabel" | "cycleId"
>;
const TAU = Math.PI * 2;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const CELL = 100;
const QUERY_LIMIT = 128;
const CLEARANCE = 6;
const DENSE_FAN_THRESHOLD = 12;

function labelRect(point: Point, padding = CLEARANCE): Rect {
  return {
    left: point.x - DOMINANCE_LABEL_WIDTH / 2 - padding,
    right: point.x + DOMINANCE_LABEL_WIDTH / 2 + padding,
    top: point.y + DOMINANCE_LABEL_TOP - padding,
    bottom: point.y + DOMINANCE_NODE_BOTTOM + padding,
  };
}

function overlap(a: Rect, b: Rect): boolean {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

function segmentHitsRect({ a, b }: Segment, rect: Rect): boolean {
  let low = 0;
  let high = 1;
  for (const [start, delta, min, max] of [
    [a.x, b.x - a.x, rect.left, rect.right],
    [a.y, b.y - a.y, rect.top, rect.bottom],
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (start < min || start > max) return false;
    } else {
      const first = (min - start) / delta;
      const last = (max - start) / delta;
      low = Math.max(low, Math.min(first, last));
      high = Math.min(high, Math.max(first, last));
      if (low > high) return false;
    }
  }
  return true;
}

function turn(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsCross(a: Segment, b: Segment): boolean {
  if (
    a.source === b.source ||
    a.source === b.target ||
    a.target === b.source ||
    a.target === b.target
  )
    return false;
  const first = turn(a.a, a.b, b.a) * turn(a.a, a.b, b.b);
  const second = turn(b.a, b.b, a.a) * turn(b.a, b.b, a.b);
  if (first < 0 && second < 0) return true;
  // Include collinear overlap and a segment passing through another endpoint.
  if (first > 1e-8 || second > 1e-8) return false;
  return segmentHitsRect(a, {
    left: Math.min(b.a.x, b.b.x) - 1e-7,
    right: Math.max(b.a.x, b.b.x) + 1e-7,
    top: Math.min(b.a.y, b.b.y) - 1e-7,
    bottom: Math.max(b.a.y, b.b.y) + 1e-7,
  });
}

/**
 * Small fixed cells and a conservative query cap keep dense stars from turning
 * candidate searches into all-pairs work. An overflowing query rejects a candidate.
 * Segments visit cells along their length, never their quadratic bounding area.
 */
class Space {
  private cells = new Map<string, Obstacle[]>();
  private levels = new Set<number>([0]);
  private bounds: Rect | null = null;

  private rectKeys(rect: Rect, level = 0): string[] {
    const size = CELL * 2 ** level;
    const keys: string[] = [];
    for (
      let x = Math.floor(rect.left / size);
      x <= Math.floor(rect.right / size);
      x++
    ) {
      for (
        let y = Math.floor(rect.top / size);
        y <= Math.floor(rect.bottom / size);
        y++
      ) {
        keys.push(`${level}:${x}:${y}`);
      }
    }
    return keys;
  }

  private segmentKeys(segment: Segment, level: number): string[] | null {
    const { a, b } = segment;
    const size = CELL * 2 ** level;
    const steps = Math.ceil(
      Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / (size / 2),
    );
    // Reject a costly candidate rather than scanning a long strip of fine cells.
    if (steps > 128) return null;
    const keys = new Set<string>();
    for (let i = 0; i <= steps; i++) {
      const fraction = steps ? i / steps : 0;
      const x = Math.floor((a.x + (b.x - a.x) * fraction) / size);
      const y = Math.floor((a.y + (b.y - a.y) * fraction) / size);
      // Neighbours cover cell corners and label clearances without a raster gap.
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++)
          keys.add(`${level}:${x + dx}:${y + dy}`);
      }
    }
    return [...keys];
  }

  private add(keys: string[], obstacle: Obstacle) {
    for (const key of keys) {
      let bucket = this.cells.get(key);
      if (!bucket) this.cells.set(key, (bucket = []));
      // One overflow marker suffices; such cells are conservatively unavailable.
      if (bucket.length <= QUERY_LIMIT) bucket.push(obstacle);
    }
  }

  private clear(
    keys: string[],
    collides: (obstacle: Obstacle) => boolean,
  ): boolean {
    const seen = new Set<Obstacle>();
    for (const key of keys) {
      for (const obstacle of this.cells.get(key) ?? []) {
        if (seen.has(obstacle)) continue;
        if (seen.size >= QUERY_LIMIT) return false;
        seen.add(obstacle);
        if (collides(obstacle)) return false;
      }
    }
    return true;
  }

  addNode(id: number, point: Point) {
    const rect = labelRect(point);
    this.bounds = this.bounds
      ? {
          left: Math.min(this.bounds.left, rect.left),
          right: Math.max(this.bounds.right, rect.right),
          top: Math.min(this.bounds.top, rect.top),
          bottom: Math.max(this.bounds.bottom, rect.bottom),
        }
      : rect;
    this.add(this.rectKeys(rect), { kind: "node", id, rect });
  }

  /** A bounded escape in the requested direction, independent of query overflow. */
  outside(
    origin: Point,
    angle: number,
    minimumDistance = DOMINANCE_EDGE_LENGTH,
    footprint = labelRect({ x: 0, y: 0 }),
  ): Point {
    if (!this.bounds)
      return {
        x: origin.x + Math.cos(angle) * minimumDistance,
        y: origin.y + Math.sin(angle) * minimumDistance,
      };
    // Expand the occupied bounds by the incoming shape. Once its anchor leaves
    // this rectangle, the entire node or faction is clear of every reserved label.
    const rect = {
      left: this.bounds.left - footprint.right,
      right: this.bounds.right - footprint.left,
      top: this.bounds.top - footprint.bottom,
      bottom: this.bounds.bottom - footprint.top,
    };
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const exitX =
      Math.abs(dx) < 1e-9
        ? Infinity
        : ((dx > 0 ? rect.right : rect.left) - origin.x) / dx;
    const exitY =
      Math.abs(dy) < 1e-9
        ? Infinity
        : ((dy > 0 ? rect.bottom : rect.top) - origin.y) / dy;
    const distance = Math.max(
      minimumDistance,
      Math.min(exitX, exitY) + DOMINANCE_EDGE_LENGTH,
    );
    return { x: origin.x + dx * distance, y: origin.y + dy * distance };
  }

  addEdge(segment: Segment) {
    const rect = {
      left: Math.min(segment.a.x, segment.b.x),
      right: Math.max(segment.a.x, segment.b.x),
      top: Math.min(segment.a.y, segment.b.y),
      bottom: Math.max(segment.a.y, segment.b.y),
    };
    // Long escape edges live in coarser cells: even a huge star uses linear
    // storage. Fine node queries still consult every occupied coarser level.
    const span = Math.max(rect.right - rect.left, rect.bottom - rect.top);
    const level = Math.max(
      0,
      Math.ceil(Math.log2(Math.max(1, span / (CELL * 4)))),
    );
    this.levels.add(level);
    this.add(this.rectKeys(rect, level), { kind: "edge", segment });
  }

  nodeClear(point: Point): boolean {
    const rect = labelRect(point);
    for (const level of this.levels) {
      if (
        !this.clear(this.rectKeys(rect, level), (obstacle) =>
          obstacle.kind === "node"
            ? overlap(rect, obstacle.rect)
            : segmentHitsRect(obstacle.segment, rect),
        )
      )
        return false;
    }
    return true;
  }

  edgeClear(segment: Segment): boolean {
    for (const level of this.levels) {
      const keys = this.segmentKeys(segment, level);
      if (
        !keys ||
        !this.clear(keys, (obstacle) => {
          if (obstacle.kind === "edge")
            return segmentsCross(segment, obstacle.segment);
          if (obstacle.id === segment.source || obstacle.id === segment.target)
            return false;
          return segmentHitsRect(segment, obstacle.rect);
        })
      )
        return false;
    }
    return true;
  }
}

/** Integer hash: reproducible across calls, input order and JS engines. */
function random(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state += 0x6d2b79f5;
    let value = Math.imul(state ^ (state >>> 15), 1 | state);
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function branchCode(index: number): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";
  let value = index + 1;
  let code = "";
  while (value > 0) {
    value--;
    code = alphabet[value % alphabet.length] + code;
    value = Math.floor(value / alphabet.length);
  }
  // Tokens remain uniquely readable: nested A+A is AA, a 53rd sibling is [AA].
  return index < alphabet.length ? code : `[${code}]`;
}

/** Primary parents alone define levels; secondary relationships never enter this walk. */
function topology(
  nodes: readonly DominanceNode[],
  links: readonly DominanceLink[],
) {
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const ids = [...byId.keys()].sort((a, b) => a - b);
  const parents = new Map<number, number>();
  const connected = new Set<number>();
  for (const link of links) {
    if (!link.primary) continue;
    const source = byId.get(link.source);
    const target = byId.get(link.target);
    if (!source || !target || source.factionId !== target.factionId) continue;
    // Secondary edges do not turn singleton groups into factions.
    if (source.id !== target.id) {
      connected.add(source.id);
      connected.add(target.id);
    }
    const previous = parents.get(target.id);
    if (previous === undefined || source.id < previous)
      parents.set(target.id, source.id);
  }
  const visited = new Set<number>();
  const cycles: number[][] = [];
  for (const id of ids) {
    if (visited.has(id)) continue;
    const path: number[] = [];
    const positions = new Map<number, number>();
    let current: number | undefined = id;
    while (
      current !== undefined &&
      !visited.has(current) &&
      !positions.has(current)
    ) {
      positions.set(current, path.length);
      path.push(current);
      current = parents.get(current);
    }
    if (current !== undefined && positions.has(current)) {
      const members = path.slice(positions.get(current)!);
      let first = members[0];
      const successor = new Map<number, number>();
      for (const member of members) {
        first = Math.min(first, member);
        successor.set(parents.get(member)!, member);
      }
      const cycle = [first];
      for (
        let next = successor.get(first)!;
        next !== first;
        next = successor.get(next)!
      )
        cycle.push(next);
      cycles.push(cycle);
    }
    for (const member of path) visited.add(member);
  }
  const cycleByMember = new Map<number, number[]>();
  for (const cycle of cycles)
    for (const id of cycle) cycleByMember.set(id, cycle);
  const children = new Map<number, number[]>();
  for (const id of ids) {
    const parent = parents.get(id);
    if (parent === undefined || cycleByMember.has(id)) continue;
    let siblings = children.get(parent);
    if (!siblings) children.set(parent, (siblings = []));
    siblings.push(id);
  }
  return { ids, parents, connected, cycles, cycleByMember, children };
}

type Component = {
  id: number;
  top: number[];
  order: number[];
  points: Map<number, Point>;
  edges: Segment[];
  left: number;
  right: number;
  topY: number;
  bottom: number;
};

/** Pack wide forks into staggered rings instead of growing one enormous circle. */
function* compactFan(
  spread: number,
  remaining: number,
  pitch = DOMINANCE_EDGE_LENGTH + 16,
): Generator<Point, never, unknown> {
  const fullCircle = spread === TAU;
  for (let ring = 1; ; ring++) {
    const radius = ring * pitch;
    // The default 272-unit chord exceeds the padded label diagonal (about 257).
    // Equal radial spacing also separates labels belonging to adjacent rings.
    // Smaller search pitches need explicit collision checks for every candidate.
    const step = 2 * Math.asin(pitch / (2 * radius));
    const capacity = Math.max(1, Math.floor(spread / step));
    const count = remaining > 0 ? Math.min(capacity, remaining) : capacity;
    remaining -= count;
    for (let slot = 0; slot < count; slot++) {
      const index = ring % 2 ? slot : count - 1 - slot;
      const angle = fullCircle
        ? ((index + (ring % 2 ? 0 : 0.5)) / count) * spread
        : ((index + 0.5) / count - 0.5) * spread;
      yield { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    }
  }
}

/**
 * Fixed candidate growth, not a force simulation. Branches spread around their
 * top and retain their outward bearing; small seeded bends avoid artificial rows.
 * Label rectangles and main segments are reserved as soon as they are accepted.
 * A congested fan can lengthen its edges. The final finite escape preserves node
 * separation, but cannot promise planar/equal-length drawings for arbitrary trees.
 */
function grow(
  component: Component,
  children: Map<number, number[]>,
  parents: Map<number, number>,
) {
  const space = new Space();
  // Dense forks prioritize compact, non-overlapping labels over edge clearance.
  // Keep this index free of edges so crossing spokes cannot inflate the fan.
  const nodeSpace = new Space();
  const hasDenseFan = component.order.some(
    (id) => (children.get(id)?.length ?? 0) >= DENSE_FAN_THRESHOLD,
  );
  const bearings = new Map<number, number>();
  const top = component.top;
  const rng = random(component.id);
  const rotation = rng() * TAU;
  const radius =
    top.length > 1
      ? DOMINANCE_EDGE_LENGTH / (2 * Math.sin(Math.PI / top.length))
      : 0;
  for (let i = 0; i < top.length; i++) {
    const angle = rotation + (TAU * i) / top.length;
    const point = { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
    component.points.set(top[i], point);
    bearings.set(top[i], angle);
    space.addNode(top[i], point);
    nodeSpace.addNode(top[i], point);
  }
  if (top.length > 1) {
    for (let i = 0; i < top.length; i++) {
      const source = top[i];
      const target = top[(i + 1) % top.length];
      const segment = {
        source,
        target,
        a: component.points.get(source)!,
        b: component.points.get(target)!,
      };
      component.edges.push(segment);
      space.addEdge(segment);
    }
  }
  for (const id of component.order) {
    const siblings = children.get(id) ?? [];
    const parentPoint = component.points.get(id)!;
    const isSingleTop = top.length === 1 && id === top[0];
    const spread = isSingleTop
      ? TAU
      : Math.min(2.2, 0.9 + siblings.length * 0.25);
    const dense = siblings.length >= DENSE_FAN_THRESHOLD;
    const fan = dense ? compactFan(spread, siblings.length) : null;
    const openStar = isSingleTop && siblings.length >= 6 && !dense;
    // A large unobstructed top fan can reserve disjoint radial spokes directly.
    // Its chord spacing exceeds the diagonal of a padded label, so even very
    // high-degree tops need no quadratic shared-endpoint intersection checks.
    const baseLength = Math.max(
      DOMINANCE_EDGE_LENGTH,
      (siblings.length * (openStar ? 288 : 200)) / spread,
    );
    for (let i = 0; i < siblings.length; i++) {
      const child = siblings[i];
      const childRandom = random(child ^ Math.imul(id, 31));
      const offset =
        siblings.length === 1
          ? 0
          : isSingleTop
            ? (TAU * i) / siblings.length
            : ((i + 0.5) / siblings.length - 0.5) * spread;
      const jitter = openStar ? (TAU / siblings.length) * 0.04 : 0.16;
      let bearing = bearings.get(id)! + offset + (childRandom() - 0.5) * jitter;
      const spokeLength = baseLength + childRandom() * 5;
      let chosen: Point | undefined = openStar
        ? {
            x: parentPoint.x + Math.cos(bearing) * spokeLength,
            y: parentPoint.y + Math.sin(bearing) * spokeLength,
          }
        : undefined;
      let chosenAngle = bearing;
      if (fan) {
        const direction = bearings.get(id)!;
        const cos = Math.cos(direction);
        const sin = Math.sin(direction);
        for (let attempt = 0; !chosen && attempt < 80; attempt++) {
          const candidate = fan.next().value;
          const point = {
            x: parentPoint.x + candidate.x * cos - candidate.y * sin,
            y: parentPoint.y + candidate.x * sin + candidate.y * cos,
          };
          if (!nodeSpace.nodeClear(point)) continue;
          chosen = point;
          bearing = Math.atan2(
            point.y - parentPoint.y,
            point.x - parentPoint.x,
          );
          chosenAngle = bearing;
        }
      }
      for (let attempt = 0; !dense && !chosen && attempt < 80; attempt++) {
        const band = Math.floor(attempt / 10);
        const swing = attempt % 10;
        // Prefer the outward cone, then inspect the whole circle before escaping.
        // Repeating the same narrow cone at every distance can trap a branch.
        const angle =
          bearing +
          (attempt < 40
            ? swing
              ? (swing % 2 ? 1 : -1) * Math.ceil(swing / 2) * 0.12
              : 0
            : (attempt - 39) * GOLDEN_ANGLE);
        const length = baseLength * (1 + band * 0.32) + childRandom() * 5;
        const point = {
          x: parentPoint.x + Math.cos(angle) * length,
          y: parentPoint.y + Math.sin(angle) * length,
        };
        const segment = { source: id, target: child, a: parentPoint, b: point };
        if (!space.nodeClear(point) || !space.edgeClear(segment)) continue;
        chosen = point;
        chosenAngle = angle;
        break;
      }
      if (!chosen && !dense && hasDenseFan) {
        // A dense ancestor's spokes can block every edge-clear candidate, even
        // where labels still fit nearby. Search local rings without reserving
        // edge clearance before escaping past the entire component's bounds.
        // Sample more finely than a new fan: its default 272-unit pitch can
        // miss gaps between existing labels. Collision checks still enforce
        // label separation. These 512 candidates stay within 13 half-length
        // rings, keeping this local search closer than seven edge lengths.
        const nearby = compactFan(TAU, 0, DOMINANCE_EDGE_LENGTH / 2);
        const cos = Math.cos(bearing);
        const sin = Math.sin(bearing);
        for (let attempt = 0; !chosen && attempt < 512; attempt++) {
          const candidate = nearby.next().value;
          const point = {
            x: parentPoint.x + candidate.x * cos - candidate.y * sin,
            y: parentPoint.y + candidate.x * sin + candidate.y * cos,
          };
          if (!nodeSpace.nodeClear(point)) continue;
          chosen = point;
          chosenAngle = Math.atan2(
            point.y - parentPoint.y,
            point.x - parentPoint.x,
          );
        }
      }
      if (!chosen) {
        // Preserve this branch's bearing even when the bounded search overflows.
        // A global rightmost escape would turn later generations into a flat row.
        chosen = dense
          ? nodeSpace.outside(parentPoint, bearing)
          : space.outside(parentPoint, bearing, baseLength);
        chosenAngle = bearing;
      }
      component.points.set(child, chosen);
      // Blend with the top-relative direction to keep descendants growing outward.
      const outward = Math.atan2(chosen.y, chosen.x);
      bearings.set(
        child,
        Math.atan2(
          Math.sin(chosenAngle) + Math.sin(outward),
          Math.cos(chosenAngle) + Math.cos(outward),
        ),
      );
      space.addNode(child, chosen);
      nodeSpace.addNode(child, chosen);
      const segment = {
        source: parents.get(child)!,
        target: child,
        a: parentPoint,
        b: chosen,
      };
      component.edges.push(segment);
      space.addEdge(segment);
    }
  }
  for (const point of component.points.values()) {
    component.left = Math.min(component.left, point.x);
    component.right = Math.max(component.right, point.x);
    component.topY = Math.min(component.topY, point.y);
    component.bottom = Math.max(component.bottom, point.y);
  }
}

function shifted(segment: Segment, offset: Point): Segment {
  return {
    ...segment,
    a: { x: segment.a.x + offset.x, y: segment.a.y + offset.y },
    b: { x: segment.b.x + offset.x, y: segment.b.y + offset.y },
  };
}

/**
 * Pure, deterministic, static layout. Iterative topology and bounded spatial-hash
 * searches handle long chains without recursive stacks or global all-pairs scans.
 * Factions are planted around their top centres; secondary edges only bias nearby
 * faction placement. Degree-zero players are seeded in free spaces, including the
 * gaps between factions, rather than assigned a peripheral ring or a regular grid.
 */
export function layoutDominanceGraph<T extends DominanceNode>(
  nodes: readonly T[],
  links: readonly DominanceLink[],
  spacingScale = 1,
): (T & DominancePosition)[] {
  if (!nodes.length) return [];
  const { ids, parents, connected, cycles, cycleByMember, children } = topology(
    nodes,
    links,
  );
  const cycleLabels = dominanceCycleLabels(cycles, links, new Set(ids));
  const tiers = new Map<number, Tier>();
  const components: Component[] = [];
  const componentByNode = new Map<number, number>();
  const starts = [
    ...cycles
      .filter((cycle) => connected.has(cycle[0]))
      .map((cycle) => cycle[0]),
    ...ids.filter((id) => connected.has(id) && !parents.has(id)),
  ].sort((a, b) => a - b);
  for (const start of starts) {
    const top = cycleByMember.get(start) ?? [start];
    const cycleId = cycleByMember.has(start) ? start : null;
    const component: Component = {
      id: start,
      top,
      order: [],
      points: new Map(),
      edges: [],
      left: 0,
      right: 0,
      topY: 0,
      bottom: 0,
    };
    const direct = top
      .flatMap((id) => children.get(id) ?? [])
      .sort((a, b) => a - b);
    for (const id of top) {
      const cycleLabel = cycleId === null ? "" : cycleLabels.get(id)!;
      tiers.set(id, {
        level: 1,
        branch: "",
        tierLabel: `1${cycleLabel}`,
        cycleId,
      });
    }
    // A ring is one virtual parent: siblings across all its members share A/B/….
    for (let i = 0; i < direct.length; i++) {
      const branch = direct.length > 1 ? branchCode(i) : "";
      tiers.set(direct[i], {
        level: 2,
        branch,
        tierLabel: `2${branch}`,
        cycleId: null,
      });
    }
    const queue = [...top];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const id = queue[cursor];
      component.order.push(id);
      componentByNode.set(id, start);
      const siblings = children.get(id) ?? [];
      for (let i = 0; i < siblings.length; i++) {
        const child = siblings[i];
        if (!tiers.has(child)) {
          const parent = tiers.get(id)!;
          const level = parent.level! + 1;
          const branch =
            parent.branch + (siblings.length > 1 ? branchCode(i) : "");
          tiers.set(child, {
            level,
            branch,
            tierLabel: `${level}${branch}`,
            cycleId: null,
          });
        }
        queue.push(child);
      }
    }
    grow(component, children, parents);
    components.push(component);
  }
  components.sort((a, b) => b.order.length - a.order.length || a.id - b.id);
  const neighbours = new Map<number, Set<number>>();
  for (const link of links) {
    if (link.primary) continue;
    const a = componentByNode.get(link.source);
    const b = componentByNode.get(link.target);
    if (a === undefined || b === undefined || a === b) continue;
    if (!neighbours.has(a)) neighbours.set(a, new Set());
    if (!neighbours.has(b)) neighbours.set(b, new Set());
    neighbours.get(a)!.add(b);
    neighbours.get(b)!.add(a);
  }
  const points = new Map<number, Point>();
  const centres = new Map<number, Point>();
  const space = new Space();
  let left = 0;
  let right = 0;
  let topY = 0;
  let bottom = 0;
  let occupiedArea = 0;
  for (const component of components) {
    const rng = random(component.id ^ 0x27d4eb2d);
    let reference: Point = { x: 0, y: 0 };
    // Stable neighbour choice; this affects geometry, never primary ancestry.
    for (const neighbour of [...(neighbours.get(component.id) ?? [])].sort(
      (a, b) => a - b,
    )) {
      const centre = centres.get(neighbour);
      if (centre) {
        reference = centre;
        break;
      }
    }
    let offset: Point | undefined = centres.size ? undefined : { x: 0, y: 0 };
    const extent = Math.max(180, Math.sqrt(occupiedArea));
    for (let attempt = 0; !offset && attempt < 32; attempt++) {
      const angle = rng() * TAU;
      const radius = centres.size
        ? extent * (0.65 + rng() * 0.7) * (1 + attempt / 12)
        : 0;
      const candidate = {
        x: reference.x + Math.cos(angle) * radius,
        y: reference.y + Math.sin(angle) * radius,
      };
      let clear = true;
      for (const point of component.points.values()) {
        if (
          !space.nodeClear({
            x: point.x + candidate.x,
            y: point.y + candidate.y,
          })
        ) {
          clear = false;
          break;
        }
      }
      if (clear)
        for (const edge of component.edges) {
          if (!space.edgeClear(shifted(edge, candidate))) {
            clear = false;
            break;
          }
        }
      if (clear) {
        offset = candidate;
        break;
      }
    }
    offset ??= space.outside(reference, rng() * TAU, extent, {
      left: component.left - DOMINANCE_LABEL_HALF_WIDTH - CLEARANCE,
      right: component.right + DOMINANCE_LABEL_HALF_WIDTH + CLEARANCE,
      top: component.topY + DOMINANCE_LABEL_TOP - CLEARANCE,
      bottom: component.bottom + DOMINANCE_NODE_BOTTOM + CLEARANCE,
    });
    centres.set(component.id, offset);
    for (const [id, point] of component.points) {
      const translated = { x: point.x + offset.x, y: point.y + offset.y };
      points.set(id, translated);
      space.addNode(id, translated);
    }
    for (const edge of component.edges) space.addEdge(shifted(edge, offset));
    left = Math.min(left, component.left + offset.x);
    right = Math.max(right, component.right + offset.x);
    topY = Math.min(topY, component.topY + offset.y);
    bottom = Math.max(bottom, component.bottom + offset.y);
    occupiedArea += component.order.length * 180 * 180;
  }
  const isolates = ids.filter((id) => !connected.has(id));
  const padding = Math.max(100, Math.sqrt(isolates.length) * 65);
  const scatter = {
    left: left - padding,
    right: right + padding,
    top: topY - padding,
    bottom: bottom + padding,
  };
  const teammateById = new Map(nodes.map((node) => [node.id, node.teammateId]));
  const pending = new Set(isolates);
  const isolateOrder: number[] = [];
  // Place an isolated teammate before its followers, even when its ID is higher.
  // Deleting during traversal also breaks mutual preferences and longer cycles.
  for (const start of isolates) {
    const path: number[] = [];
    let current: number | undefined = start;
    while (current !== undefined && pending.delete(current)) {
      path.push(current);
      current = teammateById.get(current);
    }
    for (let i = path.length - 1; i >= 0; i--) isolateOrder.push(path[i]);
  }
  for (const id of isolateOrder) {
    const rng = random(id ^ 0x85ebca6b);
    const teammateId = teammateById.get(id);
    const reference =
      teammateId === undefined ? undefined : points.get(teammateId);
    const angle = reference ? rng() * TAU : 0;
    let point: Point | undefined;
    for (let attempt = 0; attempt < 96; attempt++) {
      // Search nearby clear slots first, expanding only when that band is full.
      const radius =
        DOMINANCE_EDGE_LENGTH * (0.8 + Math.floor(attempt / 16) * 0.4);
      const candidate = reference
        ? {
            x: reference.x + Math.cos(angle + attempt * GOLDEN_ANGLE) * radius,
            y: reference.y + Math.sin(angle + attempt * GOLDEN_ANGLE) * radius,
          }
        : {
            x: scatter.left + rng() * (scatter.right - scatter.left),
            y: scatter.top + rng() * (scatter.bottom - scatter.top),
          };
      if (space.nodeClear(candidate)) {
        point = candidate;
        break;
      }
    }
    point ??= space.outside(
      reference ?? {
        x: (scatter.left + scatter.right) / 2,
        y: (scatter.top + scatter.bottom) / 2,
      },
      rng() * TAU,
    );
    points.set(id, point);
    space.addNode(id, point);
    tiers.set(id, { level: null, branch: "", tierLabel: null, cycleId: null });
  }
  return nodes.map((node) => {
    const tier = tiers.get(node.id)!;
    const point = points.get(node.id)!;
    const x = point.x * spacingScale;
    const y = point.y * spacingScale;
    return {
      ...node,
      ...tier,
      cycleLabel: tier.cycleId === null ? null : cycleLabels.get(node.id)!,
      x,
      y,
      z: 0,
      fx: x,
      fy: y,
      fz: 0,
    };
  });
}
