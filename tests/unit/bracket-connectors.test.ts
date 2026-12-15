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
    // Drop tracks nest in order and stay centered around the gutter midpoint.
    expect(track("d4")).toBeLessThan(track("d3"));
    expect(track("d3")).toBeLessThan(track("d2"));
    expect(track("d2")).toBeLessThan(track("d1"));
    const mean = (track("d1") + track("d2") + track("d3") + track("d4")) / 4;
    expect(mean).toBeCloseTo(270, 1);
    // The single winner turn stays centered in the same gutter.
    expect(track("w1")).toBeCloseTo(270, 1);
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

  it("orders lane rounds right-to-left to eliminate crossings across S3, S4, S6, and S10 patterns", () => {
    type M = { id: string; slots: { sourceMatchId: string | null }[] };

    // Pattern 1 (S4/S6 upper bracket): target match K5 lists bottom feeder K2 in slot 0
    // and top feeder K1 in slot 1. Right-to-left ordering reorders col 0 to [K2, K1].
    const s4Col0: M[] = [
      { id: "K1", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
      { id: "K2", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
    ];
    const s4Col1: M[] = [
      { id: "K5", slots: [{ sourceMatchId: "K2" }, { sourceMatchId: "K1" }] },
    ];
    const s4Ordered = orderLaneRoundMatches(
      [s4Col0, s4Col1],
      new Set(["K1", "K2", "K5"]),
    );
    expect(s4Ordered[0].map((m) => m.id)).toEqual(["K2", "K1"]);
    expect(s4Ordered[1].map((m) => m.id)).toEqual(["K5"]);

    // Pattern 2 (S3/S6/S10 lower bracket): col 1 matches feed col 2 (28) as [25, 26],
    // while col 0 has [23, 24] feeding [25, 26]. Right-to-left aligns both columns cleanly.
    const s10Col0: M[] = [
      { id: "match-23", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
      { id: "match-24", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
    ];
    const s10Col1: M[] = [
      { id: "match-26", slots: [{ sourceMatchId: "match-21" }, { sourceMatchId: "match-24" }] },
      { id: "match-25", slots: [{ sourceMatchId: "match-22" }, { sourceMatchId: "match-23" }] },
    ];
    const s10Col2: M[] = [
      { id: "match-28", slots: [{ sourceMatchId: "match-25" }, { sourceMatchId: "match-26" }] },
    ];
    const s10Ordered = orderLaneRoundMatches(
      [s10Col0, s10Col1, s10Col2],
      new Set(["match-23", "match-24", "match-25", "match-26", "match-28"]),
    );
    expect(s10Ordered[0].map((m) => m.id)).toEqual(["match-23", "match-24"]);
    expect(s10Ordered[1].map((m) => m.id)).toEqual(["match-25", "match-26"]);
    expect(s10Ordered[2].map((m) => m.id)).toEqual(["match-28"]);

    // Pattern 3 (S3/S6 lower bracket with reversed col 2 target): col 2 puts B6 in slot 0
    // and B7 in slot 1, so col 1 keeps [B6, B7] while col 0 aligns to [B4, B2] (no crossing!).
    const s3Col0: M[] = [
      { id: "B2", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
      { id: "B4", slots: [{ sourceMatchId: null }, { sourceMatchId: null }] },
    ];
    const s3Col1: M[] = [
      { id: "B6", slots: [{ sourceMatchId: "A3" }, { sourceMatchId: "B4" }] },
      { id: "B7", slots: [{ sourceMatchId: "B2" }, { sourceMatchId: "A1" }] },
    ];
    const s3Col2: M[] = [
      { id: "B8", slots: [{ sourceMatchId: "B6" }, { sourceMatchId: "B7" }] },
    ];
    const s3Ordered = orderLaneRoundMatches(
      [s3Col0, s3Col1, s3Col2],
      new Set(["B2", "B4", "B6", "B7", "B8"]),
    );
    expect(s3Ordered[0].map((m) => m.id)).toEqual(["B4", "B2"]);
    expect(s3Ordered[1].map((m) => m.id)).toEqual(["B6", "B7"]);
    expect(s3Ordered[2].map((m) => m.id)).toEqual(["B8"]);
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
