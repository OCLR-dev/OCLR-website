import { describe, expect, it } from "vitest";
import { dominanceCycleLabels } from "../../src/lib/player-dominance-cycle";
import type { DominanceLink } from "../../src/lib/player-dominance-model";

const edge = (
  source: number,
  target: number,
  primary = true,
): DominanceLink => ({ source, target, primary, wins: 3, losses: 0 });

const triangle = (a: number, b: number, c: number) => [
  edge(a, b),
  edge(b, c),
  edge(c, a),
];

describe("dominance cycle labels", () => {
  it("counts incoming and outgoing primary, hidden secondary and cross-group neighbours", () => {
    const links = [
      ...triangle(1, 2, 3),
      edge(10, 1),
      edge(2, 11),
      edge(12, 2, false),
      edge(3, 13, false),
      edge(14, 3, false),
      edge(3, 15),
    ];
    const labels = dominanceCycleLabels(
      [[1, 2, 3]],
      links,
      new Set([1, 2, 3, 10, 11, 12, 13, 14, 15]),
    );

    expect(labels).toEqual(
      new Map([
        [3, "α"],
        [2, "β"],
        [1, "γ"],
      ]),
    );
    expect(labels.has(10)).toBe(false);
  });

  it("deduplicates repeated and reciprocal links, breaks ties by numeric ID and preserves inputs", () => {
    const cycles = Object.freeze([Object.freeze([30, 2, 10])]);
    const links = Object.freeze(
      [
        ...triangle(30, 2, 10),
        edge(30, 2),
        edge(2, 30, false),
        edge(30, 10, false),
        edge(10, 99, false),
        edge(99, 10),
      ].map((link) => Object.freeze(link)),
    );
    const validIds = new Set([30, 2, 10, 99]);
    const expected = new Map([
      [10, "α"],
      [2, "β"],
      [30, "γ"],
    ]);

    expect(dominanceCycleLabels(cycles, links, validIds)).toEqual(expected);
    expect(
      dominanceCycleLabels([[10, 2, 30]], [...links].reverse(), validIds),
    ).toEqual(expected);
    expect(cycles).toEqual([[30, 2, 10]]);
    expect([...validIds]).toEqual([30, 2, 10, 99]);
  });

  it("restarts labels independently for each authoritative cycle, including a self-cycle", () => {
    const cycles = [[1, 2, 3], [4, 5, 6], [7]];
    const links = [
      ...triangle(1, 2, 3),
      ...triangle(4, 5, 6),
      edge(7, 7),
      edge(6, 8, false),
      edge(8, 9),
      edge(9, 8),
    ];
    const validIds = new Set([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const expected = new Map([
      [1, "α"],
      [2, "β"],
      [3, "γ"],
      [6, "α"],
      [4, "β"],
      [5, "γ"],
      [7, "α"],
    ]);

    expect(dominanceCycleLabels(cycles, links, validIds)).toEqual(expected);
    expect(
      dominanceCycleLabels([...cycles].reverse(), links, validIds),
    ).toEqual(expected);
    expect(dominanceCycleLabels([], links, validIds).size).toBe(0);
  });

  it("ignores self-links and links with either endpoint missing from valid players", () => {
    const labels = dominanceCycleLabels(
      [[3, 2, 1]],
      [
        ...triangle(1, 2, 3),
        edge(3, 3),
        edge(3, 999),
        edge(998, 3, false),
        edge(997, 2),
      ],
      new Set([1, 2, 3]),
    );

    expect(labels).toEqual(
      new Map([
        [1, "α"],
        [2, "β"],
        [3, "γ"],
      ]),
    );
  });

  it("uses all 24 lowercase Greek letters and continues from omega to alpha-alpha", () => {
    const ids = Array.from({ length: 26 }, (_, index) => index + 1);
    const links = ids.map((id, index) =>
      edge(id, ids[(index + 1) % ids.length]),
    );
    const labels = dominanceCycleLabels(
      [[...ids].reverse()],
      links,
      new Set(ids),
    );

    expect(ids.map((id) => labels.get(id))).toEqual([
      ..."αβγδεζηθικλμνξοπρστυφχψω",
      "αα",
      "αβ",
    ]);
    expect(new Set(labels.values()).size).toBe(26);
    expect(labels.get(18)).toBe("σ");
    expect(labels.get(24)).toBe("ω");
    expect(labels.get(25)).toBe("αα");
  });
});
