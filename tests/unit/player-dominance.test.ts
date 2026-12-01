import { describe, expect, it } from "vitest";
import {
  buildPlayerDominanceGraph,
  countDominanceConnections,
  dominanceFactionCode,
  selectDominanceCandidates,
  type DominanceEdition,
  type DominanceLink,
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

describe("selected player connection counts", () => {
  it("counts unique direct opponents in both directions, including secondary links and cycles", () => {
    const edge = (
      source: number,
      target: number,
      primary = true,
    ): DominanceLink => ({
      source,
      target,
      primary,
      wins: 2,
      losses: 0,
    });
    const links = [
      edge(1, 2),
      edge(1, 2, false),
      edge(1, 3, false),
      edge(2, 1),
      edge(4, 1, false),
      edge(3, 5),
      edge(1, 1),
    ];
    expect(countDominanceConnections(links, 1)).toEqual({
      dominate: 2,
      dominatedBy: 2,
    });
    expect(countDominanceConnections(links, 99)).toEqual({
      dominate: 0,
      dominatedBy: 0,
    });
    expect(countDominanceConnections(links, null)).toEqual({
      dominate: 0,
      dominatedBy: 0,
    });
    expect(countDominanceConnections([], 1)).toEqual({
      dominate: 0,
      dominatedBy: 0,
    });
  });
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

describe("dominance teammate placement hints", () => {
  it("uses the most frequent teammate across selected available editions without changing dominance", () => {
    const one = edition([[2, 4, 3, 0]], [1, 2, 3, 4], "one");
    const two = edition([], [1, 2, 3, 4], "two");
    const missing = { ...edition([], [1, 2], "missing"), unavailable: true };
    const selected = [one, two, one, missing];
    const baseline = buildPlayerDominanceGraph(selected);
    one.relationships.get(1)!.teammates.push(row(2, 4, 0), row(3, 1, 0));
    two.relationships.get(1)!.teammates.push(row(3, 4, 0));
    missing.relationships.get(1)!.teammates.push(row(2, 100, 0));

    const result = buildPlayerDominanceGraph(selected);
    expect(result.nodes.find((node) => node.id === 1)?.teammateId).toBe(3);
    expect(buildPlayerDominanceGraph([one]).nodes[0].teammateId).toBe(2);
    expect(buildPlayerDominanceGraph([two]).nodes[0].teammateId).toBe(3);
    expect(buildPlayerDominanceGraph([missing, two, one, one])).toEqual(result);
    expect(result.unavailableEditions).toEqual(["missing"]);
    expect(result.links).toEqual(baseline.links);
    expect(result.factions).toEqual(baseline.factions);
    expect(
      result.nodes.map(({ teammateId: _teammateId, ...node }) => node),
    ).toEqual(baseline.nodes);
  });

  it("keeps the existing pp then UID ordering when teammate frequencies tie", () => {
    const input = edition([], [1, 2, 3, 4]);
    input.relationships
      .get(1)!
      .teammates.push(
        row(4, 0, 5, 5000),
        row(2, 5, 0, 1000),
        row(3, 2, 3, 5000),
      );
    input.relationships
      .get(2)!
      .teammates.push(row(3, 5, 0, 5000), row(4, 0, 5, 6000));
    const result = buildPlayerDominanceGraph([input]);
    expect(result.nodes.find((node) => node.id === 1)?.teammateId).toBe(3);
    expect(result.nodes.find((node) => node.id === 2)?.teammateId).toBe(4);
    expect(result.links).toEqual([]);
    expect(result.factions).toEqual([]);
  });

  it.each([0, -1, Number.POSITIVE_INFINITY, Number.NaN])(
    "ignores missing, self and invalid teammate counts (%s), omitting absent hints",
    (times) => {
      const input = edition([], [1, 2, 3]);
      input.relationships
        .get(1)!
        .teammates.push(
          row(99, 2000, 0),
          row(1, 1000, 0),
          { ...row(2, 0, 0), times },
          row(3, 1, 0),
        );
      input.relationships
        .get(2)!
        .teammates.push(row(99, 2000, 0), row(2, 1000, 0), {
          ...row(3, 0, 0),
          times,
        });
      const result = buildPlayerDominanceGraph([input]);
      expect(result.nodes[0].teammateId).toBe(3);
      expect(result.nodes[1]).not.toHaveProperty("teammateId");
      expect(result.nodes[2]).not.toHaveProperty("teammateId");
      expect(result.links).toEqual([]);
      expect(result.factions).toEqual([]);
    },
  );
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
      { id: 3, username: "Player 3", factionId: 3, root: false, cyclic: false },
    ]);
    expect(result.factions).toEqual([
      {
        id: 1,
        code: "A",
        username: "Player 1",
        rootId: 1,
        cyclic: false,
        size: 2,
        coreAveragePp: null,
      },
    ]);
  });

  it("retains both connections but excludes a singleton formed by the secondary opponent", () => {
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
    ).toEqual([[2, 2]]);
    expect(result.nodes.find((node) => node.id === 1)?.root).toBe(false);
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
      {
        id: 1,
        code: "A",
        username: "Player 1",
        rootId: null,
        cyclic: true,
        size: 4,
        coreAveragePp: null,
      },
    ]);
    expect(result.links).toHaveLength(4);
  });

  it("excludes singleton groups with secondary connections before assigning faction codes", () => {
    const input = edition([[3, 4, 3, 0]], [1, 2, 3, 4]);
    input.players = [
      identity(1, 4000),
      identity(2, 9000),
      identity(3),
      identity(4),
    ];
    input.relationships.get(2)!.opponents.push(row(1, 3, 0));
    const result = buildPlayerDominanceGraph([input]);
    expect(result.nodes.find((node) => node.id === 1)?.root).toBe(false);
    expect(result.nodes.find((node) => node.id === 2)?.root).toBe(false);
    expect(result.nodes).toHaveLength(4);
    expect(result.links).toContainEqual({
      source: 2,
      target: 1,
      wins: 3,
      losses: 0,
      primary: false,
    });
    expect(result.factions).toEqual([
      {
        id: 3,
        code: "A",
        username: "Player 3",
        rootId: 3,
        cyclic: false,
        size: 2,
        coreAveragePp: null,
      },
    ]);
  });

  it("orders factions by size, then core pp with missing values last, then UID", () => {
    const input = edition(
      [
        [1, 2, 3, 0],
        [3, 4, 3, 0],
        [5, 6, 3, 0],
        [7, 8, 3, 0],
        [9, 10, 3, 0],
        [9, 11, 3, 0],
        [12, 13, 3, 0],
        [14, 15, 3, 0],
      ],
      Array.from({ length: 15 }, (_, index) => 15 - index),
    );
    input.players = input.players.map((player) => ({
      ...player,
      pp:
        player.osuId === 3 || player.osuId === 5
          ? 5000
          : player.osuId === 7
            ? 1000
            : null,
      ppEstimated: player.osuId === 5,
    }));
    const result = buildPlayerDominanceGraph([input]);
    expect(
      result.factions.map(({ id, code, size, coreAveragePp }) => ({
        id,
        code,
        size,
        coreAveragePp,
      })),
    ).toEqual([
      { id: 9, code: "A", size: 3, coreAveragePp: null },
      { id: 3, code: "B", size: 2, coreAveragePp: 5000 },
      { id: 5, code: "C", size: 2, coreAveragePp: 5000 },
      { id: 7, code: "D", size: 2, coreAveragePp: 1000 },
      { id: 1, code: "E", size: 2, coreAveragePp: null },
      { id: 12, code: "F", size: 2, coreAveragePp: null },
      { id: 14, code: "G", size: 2, coreAveragePp: null },
    ]);
  });

  it("averages only cycle members with saved pp, excluding missing pp and incoming tails", () => {
    const input = edition(
      [
        [1, 2, 3, 0],
        [2, 3, 3, 0],
        [3, 1, 3, 0],
        [3, 4, 3, 0],
      ],
      [4, 3, 2, 1],
    );
    input.players = [
      identity(1, 3000),
      identity(2),
      { ...identity(3, 5000), ppEstimated: true },
      identity(4, 999999),
    ];
    expect(buildPlayerDominanceGraph([input]).factions).toEqual([
      {
        id: 1,
        code: "A",
        username: "Player 1",
        rootId: null,
        cyclic: true,
        size: 4,
        coreAveragePp: 4000,
      },
    ]);
  });

  it("selects cross-season pp deterministically: valid official before estimated, then highest pp", () => {
    const pairs: [number, number, number, number][] = [
      [1, 2, 3, 0],
      [3, 4, 3, 0],
      [5, 6, 3, 0],
      [7, 8, 3, 0],
    ];
    const ids = Array.from({ length: 8 }, (_, index) => index + 1);
    const first = edition(pairs, ids, "first");
    const second = edition(pairs, ids, "second");
    const third = edition(pairs, ids, "third");
    first.players = [
      identity(1, 4000),
      { ...identity(3, 4500), ppEstimated: true },
      identity(5, 0),
      identity(7, -1),
      ...[2, 4, 6, 8].map((id) => identity(id)),
    ];
    second.players = [
      identity(1, 6000),
      { ...identity(3, 5000), ppEstimated: true },
      { ...identity(5, 7000), ppEstimated: true },
      identity(7, Number.NaN),
      ...[2, 4, 6, 8].map((id) => identity(id)),
    ];
    third.players = [
      { ...identity(1, 9000), ppEstimated: true },
      identity(3, Number.POSITIVE_INFINITY),
      identity(5),
      identity(7),
      ...[2, 4, 6, 8].map((id) => identity(id)),
    ];
    const result = buildPlayerDominanceGraph([first, second, third]);
    expect(
      result.factions.map(({ id, coreAveragePp }) => [id, coreAveragePp]),
    ).toEqual([
      [5, 7000],
      [1, 6000],
      [3, 5000],
      [7, null],
    ]);
    expect(buildPlayerDominanceGraph([third, second, first])).toEqual(result);
    expect(buildPlayerDominanceGraph([second, first, third])).toEqual(result);
  });

  it.each([
    [0, "A"],
    [25, "Z"],
    [26, "a"],
    [51, "z"],
    [52, "AA"],
    [53, "AB"],
    [103, "Az"],
    [104, "BA"],
    [2755, "zz"],
    [2756, "AAA"],
  ])("assigns extensible faction code %i as %s", (index, expected) => {
    expect(dominanceFactionCode(index)).toBe(expected);
  });

  it("assigns codes after faction sorting across the 52-faction boundary", () => {
    const ids = Array.from({ length: 108 }, (_, index) => index + 1);
    const pairs: [number, number, number, number][] = Array.from(
      { length: 54 },
      (_, index) => [index * 2 + 1, index * 2 + 2, 3, 0],
    );
    const result = buildPlayerDominanceGraph([edition(pairs, ids)]);
    expect(result.factions).toHaveLength(54);
    expect(result.factions.slice(50).map(({ id, code }) => [id, code])).toEqual(
      [
        [101, "y"],
        [103, "z"],
        [105, "AA"],
        [107, "AB"],
      ],
    );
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
    expect(result.nodes.every((node) => !node.root)).toBe(true);
    expect(result.factions).toEqual([]);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
    expect(buildPlayerDominanceGraph([empty, missing])).toEqual(result);
  });
});
