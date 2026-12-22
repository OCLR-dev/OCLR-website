import { describe, expect, it } from "vitest";
import {
  copiedOrderProblem,
  copiedTurnSequence,
  draftPresetForCopy,
  draftPresetSchema,
  detectDraftOrder,
  generateTurnSequence,
  initialDraftOrderMode,
  turnSequenceProblem,
} from "../../src/lib/draft-order";
describe("explicit draft order generation", () => {
  it.each([1, 2, 3, 5])(
    "generates alternating and forward rounds for %i captains without mutating their order",
    (count) => {
      const ids = Array.from({ length: count }, (_, i) => String(i));
      for (const rounds of [1, 2, 3, 4]) {
        expect(generateTurnSequence(ids, rounds, "forward")).toEqual(
          Array.from({ length: rounds }, () => ids).flat(),
        );
        expect(generateTurnSequence(ids, rounds, "snake")).toEqual(
          Array.from({ length: rounds }, (_, i) =>
            i % 2 ? [...ids].reverse() : ids,
          ).flat(),
        );
      }
      expect(ids).toEqual(Array.from({ length: count }, (_, i) => String(i)));
    },
  );
  it("repeats the endpoint in a snake and identifies only unambiguous saved modes", () => {
    expect(generateTurnSequence(["A", "B", "C"], 3, "snake")).toEqual([
      "A",
      "B",
      "C",
      "C",
      "B",
      "A",
      "A",
      "B",
      "C",
    ]);
    expect(detectDraftOrder(["A", "B"], ["A", "B", "B", "A"])).toBe("snake");
    expect(detectDraftOrder(["A", "B"], ["A", "B", "A", "B"])).toBe("forward");
    for (const sequence of [[], ["A", "B"], ["B", "A", "A"], ["A", "A"]])
      expect(detectDraftOrder(["A", "B"], sequence)).toBe("custom");
    expect(detectDraftOrder(["A"], ["A", "A"])).toBe("custom");
  });
  it("preselects Snake only while no order is saved and keeps saved modes (#280)", () => {
    const ids = ["A", "B", "C"];
    expect(initialDraftOrderMode(ids, [])).toBe("snake");
    expect(initialDraftOrderMode([], [])).toBe("snake");
    expect(generateTurnSequence(ids, 2, "snake")).toEqual([
      "A",
      "B",
      "C",
      "C",
      "B",
      "A",
    ]);
    expect(
      initialDraftOrderMode(ids, generateTurnSequence(ids, 2, "snake")),
    ).toBe("snake");
    expect(
      initialDraftOrderMode(ids, generateTurnSequence(ids, 2, "forward")),
    ).toBe("forward");
    for (const saved of [
      ["A", "B", "C"],
      ["C", "A", "B"],
      ["A", "A", "B"],
    ])
      expect(initialDraftOrderMode(ids, saved)).toBe("custom");
  });
  it("rejects invalid generation and enforces bounded turns", () => {
    for (const ids of [[], [""], ["A", "A"]])
      expect(() => generateTurnSequence(ids, 1, "snake")).toThrow();
    for (const rounds of [0, -1, 1.5, NaN, Infinity, 4097])
      expect(() => generateTurnSequence(["A"], rounds, "snake")).toThrow();
    expect(generateTurnSequence(["A"], 4096, "forward")).toHaveLength(4096);
  });
  it("checks actual capacities including existing captains, pool sufficiency and custom asymmetric turns", () => {
    const teams = [
      { id: "A", capacity: 2, members: 1 },
      { id: "B", capacity: 4, members: 1 },
    ];
    expect(turnSequenceProblem(["A", "B", "B", "B"], teams, 4)).toBeNull();
    expect(turnSequenceProblem(["A", "A"], teams, 4)).toMatch(/capacity/);
    expect(turnSequenceProblem(["A", "B"], teams, 1)).toMatch(/pool/);
    expect(turnSequenceProblem(["missing"], teams, 4)).toMatch(
      /current edition team/,
    );
    expect(turnSequenceProblem([], teams, 4)).toMatch(/at least one/);
    expect(turnSequenceProblem(["A"], [], 4)).toMatch(/teams first/);
    expect(
      turnSequenceProblem(
        Array(4097).fill("A"),
        [{ id: "A", capacity: null, members: 1 }],
        5000,
      ),
    ).toMatch(/4096/);
    expect(
      turnSequenceProblem(
        ["A", "A"],
        [{ id: "A", capacity: null, members: 1 }],
        2,
      ),
    ).toBeNull();
  });
});

describe("draft orders copied into another edition", () => {
  const ids = ["old-a", "old-b", "old-c"];
  it("preserves single-round ambiguity and keeps reusable multi-round modes", () => {
    const single = draftPresetForCopy(ids, undefined, ids);
    expect(single).toEqual({
      mode: "custom",
      positions: [1, 2, 3],
      teamCount: 3,
      rounds: 1,
    });
    expect(draftPresetForCopy([], single, [])).toEqual(single);
    expect(
      draftPresetForCopy([...ids, ...ids.toReversed()], undefined, ids),
    ).toEqual({ mode: "snake", rounds: 2 });
    expect(draftPresetForCopy([...ids, ...ids], undefined, ids)).toEqual({
      mode: "forward",
      rounds: 2,
    });
    expect(draftPresetForCopy(["old-d"], single, ids)).toBeUndefined();
  });

  it("remaps custom picks by captain position including teams that never picked", () => {
    const preset = draftPresetForCopy(
      ["old-c", "old-a", "old-c"],
      undefined,
      ids,
    )!;
    expect(preset).toEqual({
      mode: "custom",
      positions: [3, 1, 3],
      teamCount: 3,
      rounds: 2,
    });
    expect(JSON.stringify(preset)).not.toContain("old-");
    expect(draftPresetSchema.safeParse(preset).success).toBe(true);
    for (const invalid of [
      { positions: [0, 1] },
      { positions: [4, 1, 4] },
      { rounds: 1 },
      { turns: ids },
    ])
      expect(
        draftPresetSchema.safeParse({ ...preset, ...invalid }).success,
      ).toBe(false);
    const teams = ["A", "B", "C"].map((id) => ({
      id,
      capacity: 3,
      members: 1,
    }));
    const sequence = copiedTurnSequence(
      preset,
      teams.map((t) => t.id),
    );
    expect(sequence).toEqual(["C", "A", "C"]);
    expect(copiedOrderProblem(preset, sequence, teams, 3)).toBeNull();
    expect(copiedOrderProblem(preset, sequence, teams.slice(0, 2), 3)).toMatch(
      /number of captain teams/,
    );
    expect(copiedOrderProblem(preset, sequence, teams.toReversed(), 3)).toMatch(
      /captain order/,
    );
    expect(copiedOrderProblem(preset, sequence, teams, 2)).toMatch(
      /eligible pool/,
    );
    teams[2].members++;
    expect(copiedOrderProblem(preset, sequence, teams, 3)).toMatch(/capacity/);
  });
});
