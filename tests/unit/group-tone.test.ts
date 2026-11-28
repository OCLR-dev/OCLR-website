import { describe, expect, it } from "vitest";
import {
  GROUP_TONE_COUNT,
  buildGroupLookup,
  formatGroupDisplayName,
} from "../../src/lib/group-tone";
import type { PublicGroup } from "../../src/lib/public-competition";

function makeGroup(key: string, name: string, teamIds: string[]): PublicGroup {
  return {
    key,
    name,
    version: "1",
    rankingPending: false,
    criteria: null,
    rulesVersions: [],
    rows: teamIds.map((id) => ({
      team: { id, name: id },
      rank: null,
      played: 0,
      wins: 0,
      losses: 0,
      draws: 0,
      mapsWon: 0,
      mapsLost: 0,
      mapDifference: 0,
      points: null,
    })),
  };
}

describe("group tone helpers", () => {
  it("formats short alphanumeric group codes without double-prefixing full names", () => {
    const fmt = (name: string) => `Group ${name}`;
    expect(formatGroupDisplayName("A", fmt)).toBe("Group A");
    expect(formatGroupDisplayName(" 12 ", fmt)).toBe("Group 12");
    expect(formatGroupDisplayName("Group A", fmt)).toBe("Group A");
    expect(formatGroupDisplayName("A组", fmt)).toBe("A组");
    expect(formatGroupDisplayName("   ", fmt)).toBe("");
  });

  it("resolves authoritative group membership and cycles tones cleanly", () => {
    const groups = Array.from({ length: GROUP_TONE_COUNT + 2 }, (_, index) =>
      makeGroup(`g-${index}`, String.fromCharCode(65 + index), [
        `t-${index}-1`,
        `t-${index}-2`,
      ]),
    );
    const lookup = buildGroupLookup(groups, (name) => `Group ${name}`);
    expect(lookup.groups[0].tone).toBe(0);
    expect(lookup.groups[GROUP_TONE_COUNT].tone).toBe(0);
    expect(lookup.groups[GROUP_TONE_COUNT + 1].tone).toBe(1);

    expect(lookup.forTeams("t-1-1", "t-1-2")).toMatchObject({
      key: "g-1",
      name: "B",
      label: "Group B",
      tone: 1,
    });
    expect(lookup.forTeams("t-0-1", "t-1-1")).toBeNull();
    expect(lookup.forTeams("t-0-1", "t-0-1")).toBeNull();
    expect(lookup.forTeams("t-0-1", null)).toBeNull();
  });
});
