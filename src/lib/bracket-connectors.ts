export type ConnectorMeasurement = {
  id: string;
  sourceId: string;
  targetId: string;
  drop: boolean;
  elimination?: boolean;
  champion?: boolean;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type ConnectorPath = {
  id: string;
  sourceId: string;
  targetId: string;
  drop: boolean;
  elimination?: boolean;
  champion?: boolean;
  path: string;
  endX: number;
  endY: number;
};

type LaneMatchLike = {
  id: string;
  slots: readonly { sourceMatchId: string | null }[];
};

/**
 * Order matches within each column of a bracket lane to eliminate crossings:
 * 1. Right-to-left pass: align each column to the `(targetIndex, targetSlot)`
 *    of its same-lane downstream match so rooted knockout trees (Winners and
 *    Losers brackets across S3, S4, S6, S10, S11) lay out planarly with zero
 *    solid-line crossings—including when a target match lists feeders in
 *    reversed slot order (e.g. S4 K1/K2 -> K5, S6 (B)/(G) & (J)/(C)).
 * 2. Left-to-right fallback: for any column whose matches have no same-lane
 *    downstream target (e.g. unlinked/partial archives), align by same-lane
 *    predecessor positions.
 */
export function orderLaneRoundMatches<T extends LaneMatchLike>(
  columns: readonly (readonly T[])[],
  laneMatchIds: ReadonlySet<string>,
): T[][] {
  if (columns.length <= 1) return columns.map((col) => [...col]);

  // Map each same-lane predecessor match id -> list of downstream (targetId, targetSlot).
  const downstream = new Map<string, { targetId: string; targetSlot: number }[]>();
  for (const matches of columns) {
    for (const match of matches) {
      match.slots.forEach((slot, targetSlot) => {
        if (slot.sourceMatchId && laneMatchIds.has(slot.sourceMatchId)) {
          const list = downstream.get(slot.sourceMatchId) ?? [];
          list.push({ targetId: match.id, targetSlot });
          downstream.set(slot.sourceMatchId, list);
        }
      });
    }
  }

  // Pass 1: Right-to-left ordering anchored at lane finals / sinks.
  const ordered: T[][] = columns.map((col) => [...col]);
  const rightPos = new Map<string, number>();

  for (let colIndex = ordered.length - 1; colIndex >= 0; colIndex--) {
    const matches = ordered[colIndex];
    if (colIndex < ordered.length - 1 && matches.length > 1) {
      const sorted = matches
        .map((match, originalIndex) => {
          const targets = (downstream.get(match.id) ?? []).filter((t) =>
            rightPos.has(t.targetId),
          );
          const key = targets.length
            ? targets.reduce(
                (sum, t) => sum + rightPos.get(t.targetId)! * 2 + t.targetSlot,
                0,
              ) / targets.length
            : Infinity;
          return { match, key, originalIndex };
        })
        .sort(
          (a, b) => a.key - b.key || a.originalIndex - b.originalIndex,
        )
        .map((entry) => entry.match);
      ordered[colIndex] = sorted;
    }
    ordered[colIndex].forEach((match, idx) => rightPos.set(match.id, idx));
  }

  // Pass 2: Left-to-right alignment only for matches without a resolved
  // same-lane downstream target (for example, trailing disconnected rounds).
  const leftPos = new Map<string, number>();
  for (let colIndex = 0; colIndex < ordered.length; colIndex++) {
    const matches = ordered[colIndex];
    if (colIndex > 0 && matches.length > 1) {
      const hasDownstream = matches.some((m) =>
        (downstream.get(m.id) ?? []).some((t) => rightPos.has(t.targetId)),
      );
      if (!hasDownstream) {
        ordered[colIndex] = matches
          .map((match, originalIndex) => {
            const preds = match.slots
              .map((slot) => slot.sourceMatchId)
              .filter(
                (id): id is string =>
                  id !== null && laneMatchIds.has(id) && leftPos.has(id),
              )
              .map((id) => leftPos.get(id)!);
            const barycenter = preds.length
              ? preds.reduce((sum, value) => sum + value, 0) / preds.length
              : Infinity;
            return { match, barycenter, originalIndex };
          })
          .sort(
            (a, b) =>
              a.barycenter - b.barycenter || a.originalIndex - b.originalIndex,
          )
          .map((entry) => entry.match);
      }
    }
    ordered[colIndex].forEach((match, idx) => leftPos.set(match.id, idx));
  }

  return ordered;
}

function fmt(value: number) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

/** Build an SVG path string with smooth quadratic corners between orthogonal waypoints. */
export function roundedOrthogonalPath(
  points: readonly [number, number][],
  radius = 7,
): string {
  if (points.length < 2) return "";
  // Drop consecutive duplicate points so corner math stays well-defined.
  const clean: [number, number][] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const prev = clean[clean.length - 1];
    if (Math.hypot(points[i][0] - prev[0], points[i][1] - prev[1]) >= 0.5) {
      clean.push(points[i]);
    }
  }
  if (clean.length < 2) {
    return `M${fmt(points[0][0])},${fmt(points[0][1])}`;
  }
  if (clean.length === 2) {
    return `M${fmt(clean[0][0])},${fmt(clean[0][1])} L${fmt(clean[1][0])},${fmt(clean[1][1])}`;
  }

  let d = `M${fmt(clean[0][0])},${fmt(clean[0][1])}`;
  for (let i = 1; i < clean.length - 1; i++) {
    const [x0, y0] = clean[i - 1];
    const [x1, y1] = clean[i];
    const [x2, y2] = clean[i + 1];
    const dx1 = x1 - x0;
    const dy1 = y1 - y0;
    const dx2 = x2 - x1;
    const dy2 = y2 - y1;
    const len1 = Math.hypot(dx1, dy1);
    const len2 = Math.hypot(dx2, dy2);
    // Collinear segments do not need a corner arc.
    const cross = Math.abs(dx1 * dy2 - dy1 * dx2);
    if (len1 < 1 || len2 < 1 || cross < 0.01) {
      d += ` L${fmt(x1)},${fmt(y1)}`;
      continue;
    }
    const r = Math.min(radius, len1 / 2, len2 / 2);
    const ax = x1 - (dx1 / len1) * r;
    const ay = y1 - (dy1 / len1) * r;
    const bx = x1 + (dx2 / len2) * r;
    const by = y1 + (dy2 / len2) * r;
    d += ` L${fmt(ax)},${fmt(ay)} Q${fmt(x1)},${fmt(y1)} ${fmt(bx)},${fmt(by)}`;
  }
  const last = clean[clean.length - 1];
  d += ` L${fmt(last[0])},${fmt(last[1])}`;
  return d;
}

/**
 * Assign distinct horizontal offsets only to solid edges in the same gutter
 * whose vertical spans strictly overlap, keeping normal converging tree spines
 * aligned while preventing crossing edges from merging into an H shape.
 */
function assignSolidGutterOffsets(
  edges: readonly ConnectorMeasurement[],
  gap: number,
): Map<string, number> {
  const offsets = new Map<string, number>();
  const byTargetCol = new Map<number, ConnectorMeasurement[]>();

  for (const edge of edges) {
    if (edge.drop) continue;
    const key = Math.round(edge.x2 / 20);
    const list = byTargetCol.get(key) ?? [];
    list.push(edge);
    byTargetCol.set(key, list);
  }

  for (const list of byTargetCol.values()) {
    if (list.length < 2) continue;
    const intervals = list.map((edge) => ({
      edge,
      minY: Math.min(edge.y1, edge.y2),
      maxY: Math.max(edge.y1, edge.y2),
    }));

    const overlaps = (
      a: { minY: number; maxY: number },
      b: { minY: number; maxY: number },
    ) => a.minY < b.maxY - 2 && b.minY < a.maxY - 2;

    // Greedy track coloring for overlapping vertical spans.
    const trackAssignment = new Map<string, number>();
    const tracks: { minY: number; maxY: number }[][] = [];
    for (const item of intervals) {
      const hasAnyOverlap = intervals.some(
        (other) => other !== item && overlaps(item, other),
      );
      if (!hasAnyOverlap) continue;
      let chosen = tracks.findIndex((track) =>
        track.every((placed) => !overlaps(item, placed)),
      );
      if (chosen === -1) {
        chosen = tracks.length;
        tracks.push([]);
      }
      tracks[chosen].push(item);
      trackAssignment.set(item.edge.id, chosen);
    }

    if (tracks.length > 1) {
      const step = Math.min(8, Math.max(5, (gap * 0.32) / (tracks.length - 1)));
      const center = (tracks.length - 1) / 2;
      for (const [id, trackIndex] of trackAssignment.entries()) {
        offsets.set(id, (trackIndex - center) * step);
      }
    }
  }

  return offsets;
}

/**
 * Route bracket connector paths so winner lines and loser drop lines avoid
 * collinear overlap. Drop edges sharing a source gutter are nested bottom-up
 * into distinct vertical tracks; multi-column drops travel through the empty
 * corridor between upper and lower lanes.
 */
export function buildConnectorPaths(
  edges: readonly ConnectorMeasurement[],
  options: {
    separateLanes: boolean;
    columnGap: number;
    corridorMidY: number | null;
  },
): ConnectorPath[] {
  const gap =
    Number.isFinite(options.columnGap) && options.columnGap > 0
      ? options.columnGap
      : 48;

  const solidOffsets = assignSolidGutterOffsets(edges, gap);
  const dropsByGutter = new Map<number, ConnectorMeasurement[]>();
  const dropTrackOffsets = new Map<string, number>();
  const multiColDrops: ConnectorMeasurement[] = [];

  if (options.separateLanes) {
    for (const edge of edges) {
      if (!edge.drop) continue;
      const colKey = Math.round(edge.x1 / 20);
      const list = dropsByGutter.get(colKey) ?? [];
      list.push(edge);
      dropsByGutter.set(colKey, list);

      const span = edge.x2 - edge.x1;
      if ((span > gap + 16 || span <= 16) && options.corridorMidY !== null) {
        multiColDrops.push(edge);
      }
    }
    // Lowest upper-bracket source turns closest to the source card; higher
    // sources nest outward symmetrically around the gutter center.
    for (const list of dropsByGutter.values()) {
      list.sort((a, b) => b.y1 - a.y1);
      const step =
        list.length > 1
          ? Math.min(6, Math.min(gap * 0.28, 18) / (list.length - 1))
          : 0;
      const half = ((list.length - 1) * step) / 2;
      list.forEach((edge, idx) => {
        dropTrackOffsets.set(edge.id, idx * step - half);
      });
    }
  }

  return edges.map((edge) => {
    const span = edge.x2 - edge.x1;
    let points: [number, number][];

    if (!options.separateLanes) {
      const baseMid =
        span > 0
          ? edge.x2 - Math.min(span, gap) * 0.5
          : edge.x1 + Math.max(12, gap * 0.35);
      const mid = baseMid + (solidOffsets.get(edge.id) ?? 0);
      points = [
        [edge.x1, edge.y1],
        [mid, edge.y1],
        [mid, edge.y2],
        [edge.x2, edge.y2],
      ];
    } else if (!edge.drop) {
      // Solid winner paths turn in the middle of the gutter so the vertical
      // segment stays equally distant from the source and target cards; drop
      // tracks stay in the left portion of the gutter.
      const baseMid = span > 0 ? edge.x1 + span * 0.5 : edge.x1 + 14;
      const mid = baseMid + (solidOffsets.get(edge.id) ?? 0);
      points = [
        [edge.x1, edge.y1],
        [mid, edge.y1],
        [mid, edge.y2],
        [edge.x2, edge.y2],
      ];
    } else {
      const offset = dropTrackOffsets.get(edge.id) ?? 0;
      const sourceMid =
        span > 0 && span <= gap + 16
          ? edge.x1 + span * 0.5
          : edge.x1 + gap * 0.5;
      const trackX = sourceMid + offset;
      const entryX = edge.x2 - gap * 0.5;

      const multiIdx = multiColDrops.indexOf(edge);
      if (multiIdx !== -1 && options.corridorMidY !== null) {
        const busY =
          options.corridorMidY +
          (multiIdx - (multiColDrops.length - 1) / 2) * 7;
        points = [
          [edge.x1, edge.y1],
          [trackX, edge.y1],
          [trackX, busY],
          [entryX, busY],
          [entryX, edge.y2],
          [edge.x2, edge.y2],
        ];
      } else {
        points = [
          [edge.x1, edge.y1],
          [trackX, edge.y1],
          [trackX, edge.y2],
          [edge.x2, edge.y2],
        ];
      }
    }

    return {
      id: edge.id,
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      drop: edge.drop,
      elimination: edge.elimination,
      champion: edge.champion,
      path: roundedOrthogonalPath(points, edge.drop ? 6 : 7),
      endX: edge.x2,
      endY: edge.y2,
    };
  });
}
