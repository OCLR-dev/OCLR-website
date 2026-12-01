import { describe, expect, it } from "vitest";
import {
  buildConnectorPaths,
  orderLaneRoundMatches,
  roundedOrthogonalPath,
} from "../../src/lib/bracket-connectors";

function extractVerticalTracks(path: string): number[] {
  // Match corner control points `Q<x>,<y>` from orthogonal turns.
  const xs: number[] = [];
  for (const match of path.matchAll(/Q([\d.-]+),[\d.-]+/g)) {
    xs.push(Number(match[1]));
  }
  return xs;
}

describe("bracket connector routing", () => {
  it("rounds orthogonal corners and collapses collinear points cleanly", () => {
    const straight = roundedOrthogonalPath([
      [10, 50],
      [60, 50],
      [120, 50],
    ]);
    expect(straight).not.toContain("Q");
    expect(straight).toContain("M10,50");
    expect(straight).toContain("L120,50");

    const elbow = roundedOrthogonalPath([
      [10, 20],
      [40, 20],
      [40, 100],
      [70, 100],
    ]);
    expect(elbow.match(/Q/g)).toHaveLength(2);
    expect(elbow).toContain("Q40,20");
    expect(elbow).toContain("Q40,100");
  });

  it("assigns distinct nested vertical tracks to sibling drop edges and separates winner turns", () => {
    const edges = [
      // Four upper matches dropping into the adjacent lower column
      { id: "d1", sourceId: "m1", targetId: "l1", drop: true, x1: 244, y1: 100, x2: 296, y2: 520 },
      { id: "d2", sourceId: "m2", targetId: "l1", drop: true, x1: 244, y1: 210, x2: 296, y2: 560 },
      { id: "d3", sourceId: "m3", targetId: "l2", drop: true, x1: 244, y1: 320, x2: 296, y2: 660 },
      { id: "d4", sourceId: "m4", targetId: "l2", drop: true, x1: 244, y1: 430, x2: 296, y2: 700 },
      // Winner edge leaving the same gutter
      { id: "w1", sourceId: "m1", targetId: "m5", drop: false, x1: 244, y1: 72, x2: 296, y2: 145 },
    ];

    const paths = buildConnectorPaths(edges, {
      separateLanes: true,
      columnGap: 52,
      corridorMidY: 480,
    });
    const byId = new Map(paths.map((p) => [p.id, p]));

    const track = (id: string) => extractVerticalTracks(byId.get(id)!.path)[0];
    // Lowest upper card (m4) turns closest to x1; highest upper card (m1) nests outermost.
    expect(track("d4")).toBeLessThan(track("d3"));
    expect(track("d3")).toBeLessThan(track("d2"));
    expect(track("d2")).toBeLessThan(track("d1"));
    // Solid winner turn sits strictly to the right of all drop tracks.
    expect(track("d1")).toBeLessThan(track("w1"));
  });

  it("routes multi-column drops through the horizontal corridor between lanes", () => {
    const paths = buildConnectorPaths(
      [
        {
          id: "long-drop",
          sourceId: "m5",
          targetId: "l4",
          drop: true,
          x1: 540,
          y1: 180,
          x2: 880,
          y2: 640,
        },
      ],
      {
        separateLanes: true,
        columnGap: 52,
        corridorMidY: 440,
      },
    );

    const path = paths[0].path;
    // Six waypoints -> four rounded corners (exit, enter corridor, exit corridor, enter slot).
    expect(path.match(/Q/g)).toHaveLength(4);
    expect(path).toContain(",440");
  });

  it("orders lane rounds by same-lane predecessor positions to eliminate crossings", () => {
    const col0: { id: string; slots: { sourceMatchId: string | null }[] }[] = [
      { id: "match-23", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
      { id: "match-24", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
    ];
    // match-26 is fed by match-24 (bottom) while match-25 is fed by match-23 (top),
    // plus upper-bracket drops match-21/match-22 that are outside this lane.
    const col1: { id: string; slots: { sourceMatchId: string | null }[] }[] = [
      { id: "match-26", slots: [{ sourceMatchId: "match-21" }, { sourceMatchId: "match-24" }] },
      { id: "match-25", slots: [{ sourceMatchId: "match-22" }, { sourceMatchId: "match-23" }] },
    ];
    const laneIds = new Set(["match-23", "match-24", "match-25", "match-26"]);

    const ordered = orderLaneRoundMatches([col0, col1], laneIds);
    expect(ordered[0].map((m) => m.id)).toEqual(["match-23", "match-24"]);
    expect(ordered[1].map((m) => m.id)).toEqual(["match-25", "match-26"]);
  });

  it("staggers crossing solid winner edges while keeping disjoint converging spines aligned", () => {
    // Disjoint converging pair (25 -> 28 top, 26 -> 28 bottom) share one aligned X.
    const converging = buildConnectorPaths(
      [
        { id: "top", sourceId: "25", targetId: "28", drop: false, x1: 244, y1: 100, x2: 296, y2: 210 },
        { id: "bot", sourceId: "26", targetId: "28", drop: false, x1: 244, y1: 360, x2: 296, y2: 250 },
      ],
      { separateLanes: true, columnGap: 52, corridorMidY: null },
    );
    expect(extractVerticalTracks(converging[0].path)[0]).toBe(
      extractVerticalTracks(converging[1].path)[0],
    );

    // Crossing solid pair must receive distinct vertical X tracks.
    const crossing = buildConnectorPaths(
      [
        { id: "c1", sourceId: "a", targetId: "d", drop: false, x1: 244, y1: 100, x2: 296, y2: 340 },
        { id: "c2", sourceId: "b", targetId: "c", drop: false, x1: 244, y1: 340, x2: 296, y2: 100 },
      ],
      { separateLanes: true, columnGap: 52, corridorMidY: null },
    );
    expect(extractVerticalTracks(crossing[0].path)[0]).not.toBe(
      extractVerticalTracks(crossing[1].path)[0],
    );
  });
});
