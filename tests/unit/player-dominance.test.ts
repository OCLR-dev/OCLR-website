import { describe, expect, it } from "vitest";
import {
  buildPlayerDominanceGraph,
  selectDominanceCandidates,
  type DominanceEdition,
} from "../../src/lib/player-dominance-model";
import type { MapPlay } from "../../src/lib/player-map-performance-model";
import {
  mapAllPlayerRelationships,
  mapPlayerRelationships,
  type PlayerRelationshipIdentity,
  type PlayerRelationshipRow,
} from "../../src/lib/player-relationships-model";

const identity = (
  osuId: number,
  pp: number | null = null,
): PlayerRelationshipIdentity => ({
  osuId,
  username: `Player ${osuId}`,
  pp,
  ppEstimated: false,
});
const row = (
  osuId: number,
  wins: number,
  losses: number,
  pp: number | null = null,
): PlayerRelationshipRow => ({
  ...identity(osuId, pp),
  wins,
  losses,
  times: wins + losses,
});

function edition(
  pairs: [number, number, number, number][],
  ids: number[],
  editionSlug = "season",
): DominanceEdition {
  const relationships = new Map(
    ids.map((id) => [
      id,
      {
        teammates: [] as PlayerRelationshipRow[],
        opponents: [] as PlayerRelationshipRow[],
      },
    ]),
  );
  for (const [a, b, wins, losses] of pairs) {
    relationships.get(a)!.opponents.push(row(b, wins, losses));
    relationships.get(b)!.opponents.push(row(a, losses, wins));
  }
  return {
    editionSlug,
    editionName: editionSlug,
    players: ids.map((id) => identity(id)),
    relationships,
    unavailable: false,
  };
}

const play = (
  gameId: number,
  osuId: number,
  teamId: string,
  score = 10000,
): MapPlay => ({
  fixtureId: "fixture",
  gameId,
  osuId,
  teamId,
  score,
  stage: "final",
  slot: "NM1",
  title: "Map",
  at: null,
  accuracy: null,
});

describe("whole-population relationship aggregation", () => {
  it("matches every individual calculation including raw thresholds, hidden scores, duplicates, transfers and unknown results", () => {
    const directory = [1, 2, 3, 4, 5].map((id) => identity(id));
    const first = { ...play(1, 1, "a", 999999), rawScore: 2000 };
    const plays = [
      first,
      first,
      play(1, 2, "a", 4000),
      play(1, 3, "b", 10000),
      play(1, 99, "a", 20000),
      { ...play(1, 4, "b", 999999), rawScore: 1999 },
      play(2, 1, "a"),
      play(2, 2, "b"),
      play(3, 1, "a"),
      { ...play(1, 1, "a"), fixtureId: "different", winnerTeamId: "b" },
      { ...play(1, 2, "b"), fixtureId: "different", winnerTeamId: "b" },
      play(4, 4, "a", Number.NaN),
    ];
    const all = mapAllPlayerRelationships(plays, directory);
    expect([...all.keys()]).toEqual([1, 2, 3, 4, 5]);
    for (const person of directory)
      expect(all.get(person.osuId)).toEqual(
        mapPlayerRelationships(plays, person.osuId, directory),
      );
    expect(all.get(1)?.opponents).toContainEqual(
      expect.objectContaining({ osuId: 3, wins: 1, losses: 0 }),
    );
    expect(all.get(5)).toEqual({ teammates: [], opponents: [] });
    expect(all.has(99)).toBe(false);
    expect(mapPlayerRelationships(plays, 99, directory)).toEqual({
      teammates: [],
      opponents: [],
    });
  });
});

describe("dominance graph selection and factions", () => {
  it("compares directional win margin, keeps at most a tied second, and ignores different bar values", () => {
    const ranked = [row(2, 6, 3), row(3, 5, 2), row(4, 4, 1)];
    expect(
      selectDominanceCandidates(ranked, 1).map((entry) => entry.osuId),
    ).toEqual([2, 3]);
    expect(
      selectDominanceCandidates(
        [row(2, 1, 4), row(3, 2, 5), row(4, 3, 6)],
        -1,
      ).map((entry) => entry.osuId),
    ).toEqual([2, 3]);
    expect(selectDominanceCandidates([row(2, 4, 1), row(3, 4, 2)], 1)).toEqual([
      row(2, 4, 1),
    ]);
    expect(selectDominanceCandidates([], -1)).toEqual([]);
  });

  it("unions both rankings, deduplicates complementary edges and preserves source-perspective counts", () => {
    const result = buildPlayerDominanceGraph([
      edition([[1, 2, 4, 1]], [1, 2, 3]),
    ]);
    expect(result.links).toEqual([
      { source: 1, target: 2, wins: 4, losses: 1, primary: true },
    ]);
    expect(result.nodes).toEqual([
      { id: 1, username: "Player 1", factionId: 1, root: true, cyclic: false },
      { id: 2, username: "Player 2", factionId: 1, root: false, cyclic: false },
      { id: 3, username: "Player 3", factionId: 3, root: true, cyclic: false },
    ]);
    expect(result.factions).toEqual([
      { id: 1, username: "Player 1", rootId: 1, cyclic: false, size: 2 },
      { id: 3, username: "Player 3", rootId: 3, cyclic: false, size: 1 },
    ]);
  });

  it("retains both root connections but follows only dominatedBy first place for faction membership", () => {
    const input = edition(
      [
        [1, 3, 3, 0],
        [2, 3, 3, 0],
      ],
      [3, 2, 1],
    );
    input.relationships
      .get(3)!
      .opponents.find((entry) => entry.osuId === 2)!.pp = 5000;
    const result = buildPlayerDominanceGraph([input]);
    expect(result.links).toEqual([
      { source: 1, target: 3, wins: 3, losses: 0, primary: false },
      { source: 2, target: 3, wins: 3, losses: 0, primary: true },
    ]);
    expect(result.nodes.find((node) => node.id === 3)?.factionId).toBe(2);
    expect(
      result.factions.map((faction) => [faction.id, faction.size]),
    ).toEqual([
      [1, 1],
      [2, 2],
    ]);
  });

  it("uses wins before pp for tied dominatedBy margins", () => {
    const input = edition(
      [
        [1, 3, 4, 1],
        [2, 3, 5, 2],
      ],
      [1, 2, 3],
    );
    input.relationships
      .get(3)!
      .opponents.find((entry) => entry.osuId === 1)!.pp = 99999;
    const result = buildPlayerDominanceGraph([input]);
    expect(
      result.links.find((link) => link.source === 2 && link.target === 3)
        ?.primary,
    ).toBe(true);
    expect(result.nodes.find((node) => node.id === 3)?.factionId).toBe(2);
  });

  it("keeps cycles, selects their lowest UID as representative, and distinguishes cycle members from incoming tails", () => {
    const input = edition(
      [
        [1, 2, 3, 0],
        [2, 3, 3, 0],
        [3, 1, 3, 0],
        [3, 4, 3, 0],
      ],
      [5, 4, 3, 2, 1],
    );
    const result = buildPlayerDominanceGraph([input]);
    expect(
      result.nodes.filter((node) => node.cyclic).map((node) => node.id),
    ).toEqual([1, 2, 3]);
    expect(result.nodes.find((node) => node.id === 4)).toMatchObject({
      factionId: 1,
      root: false,
      cyclic: false,
    });
    expect(result.factions).toEqual([
      { id: 1, username: "Player 1", rootId: null, cyclic: true, size: 4 },
      { id: 5, username: "Player 5", rootId: 5, cyclic: false, size: 1 },
    ]);
    expect(result.links).toHaveLength(4);
  });

  it("labels a terminal primary chain with incoming union edges as a group without inventing a root", () => {
    const input = edition([], [1, 2]);
    input.relationships.get(2)!.opponents.push(row(1, 3, 0));
    const result = buildPlayerDominanceGraph([input]);
    expect(result.nodes.find((node) => node.id === 1)?.root).toBe(false);
    expect(result.factions.find((faction) => faction.id === 1)).toEqual({
      id: 1,
      username: "Player 1",
      rootId: null,
      cyclic: false,
      size: 1,
    });
  });

  it("merges pair counts before applying the threshold and deduplicates editions", () => {
    const one = edition([[1, 2, 2, 0]], [1, 2], "one");
    const two = edition([[1, 2, 0, 3]], [1, 2], "two");
    expect(buildPlayerDominanceGraph([one, two, one]).links).toEqual([]);
    expect(buildPlayerDominanceGraph([one]).links[0]).toMatchObject({
      wins: 2,
      losses: 0,
    });
  });

  it("keeps unavailable public identities and isolated players while excluding unavailable relationships", () => {
    const missing = {
      ...edition([[1, 2, 9, 0]], [1, 2], "missing"),
      unavailable: true,
    };
    const empty = edition([], [3], "empty");
    const result = buildPlayerDominanceGraph([missing, empty]);
    expect(result.unavailableEditions).toEqual(["missing"]);
    expect(result.links).toEqual([]);
    expect(result.nodes.map((node) => node.id)).toEqual([1, 2, 3]);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    expect(buildPlayerDominanceGraph([empty, missing])).toEqual(result);
  });
});
