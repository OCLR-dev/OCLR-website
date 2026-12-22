import { describe, expect, it } from "vitest";
import {
  playoffFormat,
  playoffMatches,
  inPlayoffDraw,
} from "../../src/lib/playoff-format";
import { fourGroupPairings } from "../../src/lib/knockout-model";
import { playoffCalendar } from "../../src/lib/playoff-calendar";
import { zonedInstants } from "../../src/lib/edition-time";
import { validatePlayoffTime } from "../../src/lib/playoff-operations";

describe("versioned four-group playoff draw", () => {
  it("uses the selected version independently of the edition slug", () => {
    expect(playoffFormat("summer-cup", "four-groups-v1")).toBe(
      playoffFormat("s11"),
    );
    expect(playoffFormat("s11", "standard")).toBeUndefined();
    expect(inPlayoffDraw("summer-cup", "reset", "four-groups-v1")).toBe(false);
    expect(inPlayoffDraw("summer-cup", "reset", "standard")).toBe(true);
    expect(inPlayoffDraw("summer-cup", "GF", "four-groups-v1")).toBe(true);
  });
  const format = playoffFormat("s11")!;
  const groups = ["A", "B", "C", "D"].map((name) => ({
    key: name,
    name,
  }));
  const matches = playoffMatches(
    format,
    "group-stage",
    fourGroupPairings[format.defaultPairing].map(
      ([a, b]) => [groups[a], groups[b]] as const,
    ),
  );
  it("splits the ACBD draw across both lower halves and preserves every advancement", () => {
    const slot = (s: (typeof matches)[number]["home"]) =>
      "match" in s
        ? (s.outcome === "winner" ? "+" : "-") + s.match
        : s.groupName + s.rank;
    expect(matches).toHaveLength(14);
    expect(
      Object.fromEntries(
        matches.map((m) => [m.label, [slot(m.home), slot(m.away)]]),
      ),
    ).toEqual({
      W1: ["A1", "C1"],
      W2: ["B1", "D1"],
      W3: ["+W1", "+W2"],
      L1: ["A2", "C3"],
      L2: ["B2", "D3"],
      L3: ["C2", "A3"],
      L4: ["D2", "B3"],
      L5: ["+L1", "+L2"],
      L6: ["+L3", "+L4"],
      L7: ["+L5", "-W1"],
      L8: ["+L6", "-W2"],
      L9: ["+L7", "+L8"],
      L10: ["+L9", "-W3"],
      GF: ["+W3", "+L10"],
    });
    expect(
      matches
        .flatMap((m) => [m.home, m.away])
        .filter((s) => "match" in s && s.outcome === "loser")
        .map(slot),
    ).toEqual(["-W1", "-W2", "-W3"]);
    expect(playoffFormat("s10")).toBeUndefined();
    expect(playoffFormat("test-cup")).toBeUndefined();
  });
  it("separates shared pools from bracket rounds and suggested weekends", () => {
    expect(format.pools).toEqual(["Semi-finals", "Finals", "Grand Finals"]);
    expect(
      format.pools.map((_, pool) =>
        format.games
          .filter((g) => g.pool === pool)
          .map((g) => g.label)
          .sort(),
      ),
    ).toEqual([
      ["L1", "L2", "L3", "L4", "L5", "L6", "W1", "W2"],
      ["L7", "L8", "L9", "W3"],
      ["GF", "L10"],
    ]);
  });
  it("offers three weekends first and preserves the four-week option", () => {
    expect(format.schedules).toEqual([
      [
        [
          ["L1", "L2", "L3", "L4"],
          ["W1", "W2", "L5", "L6"],
        ],
        [
          ["L7", "L8"],
          ["W3", "L9"],
        ],
        [["L10"], ["GF"]],
      ],
      [
        [
          ["L1", "L2"],
          ["L3", "L4"],
        ],
        [
          ["W1", "W2"],
          ["L5", "L6"],
        ],
        [["W3", "L7", "L8"], ["L9"]],
        [["L10"], ["GF"]],
      ],
    ]);
    const games = new Map(format.games.map((g) => [g.label, g]));
    for (const weeks of format.schedules) {
      const order = weeks.flat(2);
      expect(order.toSorted()).toEqual([...games.keys()].sort());
      for (const weekend of weeks) {
        const pools = weekend.flat().map((id) => games.get(id)!.pool);
        expect(new Set(pools).size).toBe(1);
      }
      for (const game of format.games) {
        for (const slot of [game.home, game.away]) {
          if (typeof slot !== "number")
            expect(order.indexOf(slot.match)).toBeLessThan(
              order.indexOf(game.label),
            );
        }
      }
    }
  });
  it("starts on the next inclusive Saturday and keeps local times across a clock change", () => {
    const [three, four] = format.schedules;
    const slots = playoffCalendar(three, "2030-01-05", "18:30", 75);
    expect(slots.get("L1")).toBe("2030-01-05T18:30");
    expect(slots.get("L4")).toBe("2030-01-05T22:15");
    expect(slots.get("W1")).toBe("2030-01-06T18:30");
    expect(slots.get("GF")).toBe("2030-01-20T18:30");
    expect(playoffCalendar(four, "2030-01-06", "19:00", 60).get("GF")).toBe(
      "2030-02-03T19:00",
    );
    const dst = playoffCalendar(three, "2026-03-07", "19:00", 60);
    expect(zonedInstants(dst.get("L1")!, "America/New_York")).toEqual([
      "2026-03-08T00:00:00.000Z",
    ]);
    expect(zonedInstants(dst.get("W1")!, "America/New_York")).toEqual([
      "2026-03-08T23:00:00.000Z",
    ]);
    expect(() => playoffCalendar(three, "2030-02-30", "19:00", 60)).toThrow();
    expect(() => playoffCalendar(three, "2030-01-05", "21:00", 60)).toThrow();
    expect(() => playoffCalendar(three, "2030-01-05", "19:00", 0)).toThrow();
  });
  it("protects both directions of a schedule change across undated intermediate matches", () => {
    const rows = matches.map((m) => ({
      id: m.label,
      homeSourceId: "match" in m.home ? m.home.match : null,
      awaySourceId: "match" in m.away ? m.away.match : null,
      scheduledAt:
        m.label === "GF"
          ? new Date(100)
          : m.label === "L1"
            ? new Date(10)
            : null,
    }));
    expect(() => validatePlayoffTime(rows, "L1", new Date(100))).toThrow();
    expect(() => validatePlayoffTime(rows, "GF", new Date(9))).toThrow();
    expect(() => validatePlayoffTime(rows, "L5", new Date(50))).not.toThrow();
    expect(() => validatePlayoffTime(rows, "L1", null)).not.toThrow();
  });
});
