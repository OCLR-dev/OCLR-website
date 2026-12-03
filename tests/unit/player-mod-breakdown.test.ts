import { describe, expect, it } from "vitest";
import { playerModBreakdownForMaps } from "../../src/lib/player-mod-breakdown";
import type { PlayerMapRow } from "../../src/lib/player-map-performance-model";

function map(mods: string[]): PlayerMapRow {
  return {
    fixtureId: "fixture",
    gameId: 1,
    stage: "stage",
    title: "Map",
    slot: "NM1",
    at: null,
    placement: null,
    accuracy: null,
    result: null,
    teamSize: null,
    category: "NM",
    mods,
    effectiveRating: null,
  };
}

describe("player mod usage total", () => {
  it("keeps NM visible without counting it in the total", () => {
    const breakdown = playerModBreakdownForMaps([
      map([]),
      map(["NM"]),
      map(["NF", "CL"]),
    ]);

    expect(breakdown.mods).toEqual([{ mod: "NM", count: 3 }]);
    expect(breakdown.totalMods).toBe(0);
  });

  it("counts each actual mod use while excluding NM, NF and CL", () => {
    const breakdown = playerModBreakdownForMaps([
      map([]),
      map(["NM"]),
      map(["HD", "HR", "NF"]),
      map([" hd ", "HD", "CL"]),
    ]);

    expect(breakdown.mods).toEqual([
      { mod: "HD", count: 2 },
      { mod: "NM", count: 2 },
      { mod: "HR", count: 1 },
    ]);
    expect(breakdown.totalMods).toBe(3);
  });

  it("returns zero for an empty record", () => {
    const breakdown = playerModBreakdownForMaps([]);

    expect(breakdown.mods).toEqual([]);
    expect(breakdown.totalMods).toBe(0);
  });
});
