import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MapPlay } from "../../src/lib/player-map-performance-model";
import type { PublishedPlayer } from "../../src/lib/players";

const mocks = vi.hoisted(() => ({
  remote: vi.fn(),
  tournaments: vi.fn(),
  directory: vi.fn(),
  freshTournaments: vi.fn(),
  freshDirectory: vi.fn(),
  plays: vi.fn(),
  statistics: vi.fn(),
  derived: vi.fn(),
  db: vi.fn(),
}));
vi.mock("@/db", () => ({ db: mocks.db }));
vi.mock("../../src/lib/data-source", () => ({ remoteMode: mocks.remote }));
vi.mock("../../src/lib/frontend-data", () => ({
  frontendTournaments: mocks.tournaments,
  frontendPlayers: mocks.directory,
}));
vi.mock("../../src/lib/public-read-models", () => ({
  publicTournamentListModel: mocks.freshTournaments,
  publicPlayerDirectoryModel: mocks.freshDirectory,
}));
vi.mock("../../src/lib/player-map-performance", () => ({
  publicSeasonMapPlays: mocks.plays,
}));
vi.mock("../../src/lib/osu-profiles", () => ({
  cachedDirectoryStatistics: mocks.statistics,
}));
vi.mock("../../src/lib/player-best-scores", () => ({
  readDerivedPlayerPp: mocks.derived,
}));

// Existing graph/pp semantics now exercise the background projector.
import { projectPlayerDominanceGraph as playerDominanceGraph } from "../../src/lib/player-dominance-projector";
import {
  playerRelationships,
  summarizePlayerRelationships,
} from "../../src/lib/player-relationships";

const person = (osuId: number, pp: number | null = null) => ({
  osuId,
  username: `Player ${osuId}`,
  statistics: { pp },
});

function duel(gameId: number, winner: number, loser: number): MapPlay[] {
  return [winner, loser].map((osuId) => ({
    fixtureId: "fixture",
    gameId,
    osuId,
    teamId: osuId === winner ? "a" : "b",
    winnerTeamId: "a",
    score: 10000,
    accuracy: null,
    at: null,
    stage: "final",
    slot: "NM1",
    title: "Map",
  }));
}

const participation = (editionSlug = "season"): PublishedPlayer =>
  ({
    osuId: 1,
    username: "Player 1",
    editionSlug,
    editionName: editionSlug,
  }) as PublishedPlayer;

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://unused-test-fixture");
  mocks.remote.mockReturnValue(false);
  mocks.tournaments.mockResolvedValue([{ slug: "season", name: "Season" }]);
  mocks.directory.mockResolvedValue({
    rows: [person(1), person(2), person(3)],
  });
  mocks.freshTournaments.mockResolvedValue([
    { slug: "season", name: "Season" },
  ]);
  mocks.freshDirectory.mockResolvedValue({
    rows: [person(1), person(2), person(3)],
  });
  mocks.plays.mockResolvedValue(duel(1, 1, 2));
  mocks.statistics.mockResolvedValue({ statistics: new Map() });
  mocks.derived.mockResolvedValue(new Map());
  mocks.db.mockReturnValue({
    transaction: async (read: () => Promise<unknown>) => read(),
  });
});
afterEach(() => vi.unstubAllEnvs());

describe("public whole-population dominance loader", () => {
  it("uses fresh local publication and directory reads instead of the page's cached inputs", async () => {
    mocks.tournaments.mockResolvedValue([{ slug: "withdrawn", name: "Old" }]);
    mocks.directory.mockResolvedValue({ rows: [person(99)] });
    mocks.freshTournaments.mockResolvedValue([
      { slug: "current", name: "Current" },
    ]);
    mocks.freshDirectory.mockResolvedValue({ rows: [person(4), person(5)] });
    mocks.plays.mockResolvedValue(duel(1, 4, 5));

    const result = await playerDominanceGraph(undefined, true, true);

    expect(mocks.tournaments).not.toHaveBeenCalled();
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(mocks.freshTournaments).toHaveBeenCalledTimes(1);
    expect(mocks.freshDirectory.mock.calls).toEqual([["current"]]);
    expect(mocks.plays.mock.calls).toEqual([["current", true]]);
    expect(result.nodes.map((node) => node.id)).toEqual([4, 5]);
    expect(result.links).toEqual([
      { source: 4, target: 5, wins: 1, losses: 0, primary: true },
    ]);
  });

  it("validates a fresh selected season against current saved publication", async () => {
    mocks.tournaments.mockResolvedValue([{ slug: "withdrawn", name: "Old" }]);

    await expect(
      playerDominanceGraph("withdrawn", true, true),
    ).rejects.toMatchObject({ status: 404 });

    expect(mocks.tournaments).not.toHaveBeenCalled();
    expect(mocks.freshTournaments).toHaveBeenCalledTimes(1);
    expect(mocks.freshDirectory).not.toHaveBeenCalled();
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(mocks.plays).not.toHaveBeenCalled();
  });

  it("propagates failed fresh directory reads in strict projection mode", async () => {
    mocks.freshDirectory.mockRejectedValue(new Error("fresh read failed"));

    await expect(playerDominanceGraph("season", true, true)).rejects.toThrow(
      "fresh read failed",
    );

    expect(mocks.directory).not.toHaveBeenCalled();
    expect(mocks.plays).not.toHaveBeenCalled();
  });

  it("keeps fresh requests on remote resources when the database channel is remote", async () => {
    mocks.remote.mockReturnValue(true);

    const result = await playerDominanceGraph(undefined, true, true);

    expect(mocks.tournaments).toHaveBeenCalledTimes(1);
    expect(mocks.directory.mock.calls).toEqual([["season"]]);
    expect(mocks.plays.mock.calls).toEqual([["season"]]);
    expect(mocks.freshTournaments).not.toHaveBeenCalled();
    expect(mocks.freshDirectory).not.toHaveBeenCalled();
    expect(mocks.db).not.toHaveBeenCalled();
    expect(result.nodes.map((node) => node.id)).toEqual([1, 2, 3]);
  });

  it("loads public resources once per season and never accesses local DB or BP data in remote mode", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.tournaments.mockResolvedValue([
      { slug: "one", name: "One" },
      { slug: "two", name: "Two" },
    ]);
    mocks.plays.mockResolvedValue([...duel(1, 1, 2), ...duel(2, 99, 2)]);
    const result = await playerDominanceGraph();
    expect(mocks.directory.mock.calls).toEqual([["one"], ["two"]]);
    expect(mocks.plays.mock.calls).toEqual([["one"], ["two"]]);
    expect(mocks.db).not.toHaveBeenCalled();
    expect(mocks.statistics).not.toHaveBeenCalled();
    expect(mocks.derived).not.toHaveBeenCalled();
    expect(result.nodes.map((node) => node.id)).toEqual([1, 2, 3]);
    expect(result.links).toEqual([
      { source: 1, target: 2, wins: 2, losses: 0, primary: true },
    ]);
    expect(JSON.parse(JSON.stringify(result))).toEqual(result);
  });

  it("omits both coach identity formats while retaining ordinary isolated players", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.directory.mockResolvedValue({
      rows: [
        person(1),
        person(2),
        { ...person(3), role: "coach", participation: "historical" },
        { ...person(4), role: "player", participation: "coach" },
        person(5),
      ],
    });
    mocks.plays.mockResolvedValue([
      ...duel(1, 1, 2),
      ...duel(2, 3, 1),
      ...duel(3, 4, 2),
    ]);
    const result = await playerDominanceGraph();
    expect(result.nodes.map((node) => node.id)).toEqual([1, 2, 5]);
    expect(result.links).toEqual([
      { source: 1, target: 2, wins: 1, losses: 0, primary: true },
    ]);
    expect(result.factions.map((faction) => faction.id)).toEqual([1]);
  });

  it("retains a coach's playing seasons while excluding their coach-season appearances", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.tournaments.mockResolvedValue([
      { slug: "one", name: "One" },
      { slug: "two", name: "Two" },
    ]);
    mocks.directory.mockImplementation(async (slug: string) => ({
      rows:
        slug === "one"
          ? [{ ...person(1), role: "coach" }, person(2), person(3)]
          : [person(1), { ...person(2), participation: "coach" }, person(3)],
    }));
    mocks.plays.mockResolvedValue(duel(1, 1, 3));
    const result = await playerDominanceGraph();
    expect(result.nodes.map((node) => node.id)).toEqual([1, 2, 3]);
    expect(result.links).toEqual([
      { source: 1, target: 3, wins: 1, losses: 0, primary: true },
    ]);
    expect(
      (await playerDominanceGraph("one")).nodes.map((node) => node.id),
    ).toEqual([2, 3]);
    expect(
      (await playerDominanceGraph("two")).nodes.map((node) => node.id),
    ).toEqual([1, 3]);
  });

  it("validates a selected season against the complete public list before reading resources", async () => {
    mocks.tournaments.mockResolvedValue([
      { slug: "one", name: "One" },
      { slug: "two", name: "Two" },
    ]);
    await playerDominanceGraph("two");
    expect(mocks.directory.mock.calls).toEqual([["two"]]);
    expect(mocks.plays.mock.calls).toEqual([["two"]]);
    mocks.directory.mockClear();
    mocks.plays.mockClear();
    await expect(playerDominanceGraph("private")).rejects.toMatchObject({
      status: 404,
    });
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(mocks.plays).not.toHaveBeenCalled();
  });

  it("does not downgrade a failed public season-list read into an empty successful graph", async () => {
    mocks.tournaments.mockRejectedValue(new Error("not authorized"));
    await expect(playerDominanceGraph()).rejects.toThrow("not authorized");
    expect(mocks.directory).not.toHaveBeenCalled();
    expect(mocks.plays).not.toHaveBeenCalled();
  });

  it("batches saved-cache and derived pp once across all players and seasons, matching existing ranking rules", async () => {
    mocks.tournaments.mockResolvedValue([
      { slug: "one", name: "One" },
      { slug: "two", name: "Two" },
    ]);
    mocks.plays.mockResolvedValue([...duel(1, 2, 1), ...duel(2, 3, 1)]);
    mocks.statistics.mockResolvedValue({
      statistics: new Map([
        [2, { pp: 5000 }],
        [3, { pp: 0 }],
      ]),
    });
    mocks.derived.mockResolvedValue(
      new Map([
        [1, 100],
        [3, 9000],
      ]),
    );
    const result = await playerDominanceGraph();
    expect(mocks.statistics).toHaveBeenCalledTimes(1);
    expect([...mocks.statistics.mock.calls[0][0]].sort()).toEqual([1, 2, 3]);
    expect(mocks.derived).toHaveBeenCalledTimes(1);
    expect([...mocks.derived.mock.calls[0][0]].sort()).toEqual([1, 3]);
    // The same margin/wins tie is resolved using usable pp, as in the current lists.
    expect(
      result.links.find((link) => link.source === 3 && link.target === 1)
        ?.primary,
    ).toBe(true);
    const individual = summarizePlayerRelationships(
      await playerRelationships([participation("one"), participation("two")]),
    );
    expect(individual.dominatedBy[0].osuId).toBe(3);
  });

  it("ranks equally sized factions using their cores' enriched saved or estimated pp", async () => {
    mocks.directory.mockResolvedValue({
      rows: [person(1), person(2), person(3), person(4)],
    });
    mocks.plays.mockResolvedValue([...duel(1, 1, 2), ...duel(2, 3, 4)]);
    mocks.statistics.mockResolvedValue({
      statistics: new Map([[1, { pp: 5000 }]]),
    });
    mocks.derived.mockResolvedValue(new Map([[3, 9000]]));

    const result = await playerDominanceGraph();
    expect(
      result.factions.map(({ id, code, size, coreAveragePp }) => ({
        id,
        code,
        size,
        coreAveragePp,
      })),
    ).toEqual([
      { id: 3, code: "A", size: 2, coreAveragePp: 9000 },
      { id: 1, code: "B", size: 2, coreAveragePp: 5000 },
    ]);
    expect(mocks.statistics).toHaveBeenCalledTimes(1);
    expect(mocks.derived).toHaveBeenCalledTimes(1);
  });

  it("does not borrow published pp from seasons the viewed player never participated in", async () => {
    mocks.tournaments.mockResolvedValue([
      { slug: "one", name: "One" },
      { slug: "two", name: "Two" },
    ]);
    mocks.directory.mockImplementation(async (slug: string) => ({
      rows:
        slug === "one"
          ? [person(1), person(2), person(3)]
          : [person(2, 9000), person(3, 1000)],
    }));
    mocks.plays.mockImplementation(async (slug: string) =>
      slug === "one" ? [...duel(1, 2, 1), ...duel(2, 3, 1)] : duel(3, 2, 3),
    );
    mocks.derived.mockResolvedValue(
      new Map([
        [2, 100],
        [3, 200],
      ]),
    );
    const result = await playerDominanceGraph();
    expect(
      result.links.find((link) => link.source === 3 && link.target === 1)
        ?.primary,
    ).toBe(true);
    const individual = summarizePlayerRelationships(
      await playerRelationships([participation("one")]),
    );
    expect(individual.dominatedBy[0].osuId).toBe(3);
  });

  it("counts only seasons where both identities are public, while preserving directory-only nodes", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.tournaments.mockResolvedValue([
      { slug: "one", name: "One" },
      { slug: "two", name: "Two" },
    ]);
    mocks.directory.mockImplementation(async (slug: string) => ({
      rows:
        slug === "one"
          ? [person(1), person(2), person(4)]
          : [person(2), person(3)],
    }));
    mocks.plays.mockImplementation(async (slug: string) =>
      slug === "one" ? duel(1, 1, 2) : [...duel(1, 1, 2), ...duel(2, 2, 3)],
    );
    const result = await playerDominanceGraph();
    expect(result.nodes.map((node) => node.id)).toEqual([1, 2, 3, 4]);
    expect(
      result.links.find((link) => link.source === 1 && link.target === 2),
    ).toMatchObject({ wins: 1, losses: 0 });
    expect(
      result.links.find((link) => link.source === 2 && link.target === 3),
    ).toBeDefined();
  });

  it("distinguishes unavailable from available-empty maps and retains only safely obtained identities", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.tournaments.mockResolvedValue(
      ["missing", "empty", "withdrawn", "failed"].map((slug) => ({
        slug,
        name: slug,
      })),
    );
    mocks.directory.mockImplementation(async (slug: string) => {
      if (slug === "withdrawn") throw new Error("directory unavailable");
      return {
        rows: [person(slug === "missing" ? 1 : slug === "empty" ? 2 : 4)],
      };
    });
    mocks.plays.mockImplementation(async (slug: string) => {
      if (slug === "failed") throw new Error("statistics unavailable");
      return slug === "missing" ? null : [];
    });
    const result = await playerDominanceGraph();
    expect(result.unavailableEditions).toEqual([
      "failed",
      "missing",
      "withdrawn",
    ]);
    expect(result.nodes.map((node) => node.id)).toEqual([1, 2, 4]);
    expect(result.links).toEqual([]);
    expect(mocks.plays.mock.calls).toEqual([
      ["missing"],
      ["empty"],
      ["failed"],
    ]);
    expect(mocks.db).not.toHaveBeenCalled();
  });

  it("keeps counts when optional saved pp reads fail and avoids DB reads when no relationship exists", async () => {
    mocks.statistics.mockRejectedValue(new Error("cache unavailable"));
    mocks.derived.mockRejectedValue(new Error("BP unavailable"));
    const result = await playerDominanceGraph();
    expect(result.unavailableEditions).toEqual([]);
    expect(result.links[0]).toMatchObject({
      source: 1,
      target: 2,
      wins: 1,
      losses: 0,
    });
    mocks.db.mockClear();
    mocks.plays.mockResolvedValue([]);
    const empty = await playerDominanceGraph();
    expect(empty.nodes).toHaveLength(3);
    expect(empty.links).toEqual([]);
    expect(mocks.db).not.toHaveBeenCalled();
  });
});
