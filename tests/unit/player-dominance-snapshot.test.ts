import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { DominanceGraph } from "../../src/lib/player-dominance-model";

const mocks = vi.hoisted(() => ({
  remote: vi.fn(),
  tournaments: vi.fn(),
  database: vi.fn(),
  readOnly: vi.fn(),
  source: vi.fn(),
  saved: vi.fn(),
  supports: vi.fn(),
  resource: vi.fn(),
  project: vi.fn(),
  directory: vi.fn(),
  plays: vi.fn(),
  leaderboardSource: vi.fn(),
  rankingSources: vi.fn(),
  hash: vi.fn(),
  latest: vi.fn(),
  refresh: vi.fn(),
  inReadChannel: vi.fn(),
  inReadOnlyScope: vi.fn(),
}));
vi.mock("@/db", () => ({
  db: mocks.database,
  readOnlyData: mocks.readOnly,
  inReadOnlyDataScope: mocks.inReadOnlyScope,
}));
vi.mock("../../src/lib/read-channel", () => ({
  inReadChannel: mocks.inReadChannel,
}));
vi.mock("../../src/lib/player-dominance-worker", () => ({
  refreshPlayerDominance: mocks.refresh,
}));
vi.mock("../../src/lib/data-source", () => ({ remoteMode: mocks.remote }));
vi.mock("../../src/lib/frontend-data", () => ({
  frontendTournaments: mocks.tournaments,
  frontendPlayers: mocks.directory,
}));
vi.mock("../../src/lib/player-dominance-cache", () => ({
  dominanceSource: mocks.source,
  matchingDominanceSnapshot: mocks.saved,
  latestPopulatedDominanceSnapshot: mocks.latest,
}));
vi.mock("../../src/lib/player-leaderboard", () => ({
  supportsRankingReads: mocks.supports,
}));
vi.mock("../../src/lib/frontend-resource", () => ({
  frontendResource: mocks.resource,
}));
vi.mock("../../src/lib/player-dominance-projector", () => ({
  projectPlayerDominanceGraph: mocks.project,
}));
vi.mock("../../src/lib/player-map-performance", () => ({
  publicSeasonMapPlays: mocks.plays,
}));
vi.mock("../../src/lib/player-leaderboard-cache", () => ({
  leaderboardSource: mocks.leaderboardSource,
}));
vi.mock("../../src/lib/ranking-snapshot-cache", () => ({
  rankingSnapshotSources: mocks.rankingSources,
}));
vi.mock("../../src/lib/archive-read-model", () => ({
  archiveContentHash: mocks.hash,
}));

import {
  databasePlayerDominanceGraph,
  playerDominanceGraph,
} from "../../src/lib/player-dominance";
import { dominanceSnapshot } from "../../src/lib/player-dominance-snapshot";

const graph: DominanceGraph = {
  nodes: [
    {
      id: 1,
      username: "Synthetic player",
      factionId: 1,
      root: true,
      cyclic: false,
    },
  ],
  links: [],
  factions: [
    {
      id: 1,
      code: "A",
      username: "Synthetic player",
      rootId: 1,
      cyclic: false,
      size: 1,
      coreAveragePp: null,
    },
  ],
  unavailableEditions: [],
};
const pending = (...editions: string[]): DominanceGraph => ({
  nodes: [],
  links: [],
  factions: [],
  unavailableEditions: editions,
});
const database = { synthetic: true };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("DATABASE_URL", "postgres://unused-test-fixture");
  mocks.remote.mockReturnValue(false);
  mocks.tournaments.mockResolvedValue([{ slug: "one" }, { slug: "two" }]);
  mocks.database.mockReturnValue(database);
  mocks.readOnly.mockImplementation(async (read: () => Promise<unknown>) =>
    read(),
  );
  mocks.source.mockResolvedValue("current-source");
  mocks.saved.mockResolvedValue({ result: graph });
  mocks.latest.mockResolvedValue(graph);
  mocks.inReadChannel.mockReturnValue(false);
  mocks.inReadOnlyScope.mockReturnValue(false);
  mocks.refresh.mockResolvedValue({ status: "updated", created: true });
  mocks.supports.mockResolvedValue(true);
  mocks.resource.mockResolvedValue(graph);
  mocks.leaderboardSource.mockResolvedValue({ sourceHash: "performance" });
  mocks.rankingSources.mockResolvedValue({ career: "career" });
  mocks.hash.mockImplementation((input: unknown) => JSON.stringify(input));
});
afterEach(() => {
  // Every public-read branch must avoid the expensive projection inputs.
  expect(mocks.project).not.toHaveBeenCalled();
  expect(mocks.directory).not.toHaveBeenCalled();
  expect(mocks.plays).not.toHaveBeenCalled();
  vi.unstubAllEnvs();
});

describe("saved dominance public reader", () => {
  it.each([undefined, "two"])(
    "serves the newest populated snapshot for scope %s without checking freshness",
    async (edition) => {
      expect(await playerDominanceGraph(edition)).toEqual(graph);
      expect(mocks.readOnly).toHaveBeenCalledTimes(1);
      expect(mocks.latest).toHaveBeenCalledWith(database, edition ?? "");
      expect(mocks.source).not.toHaveBeenCalled();
      expect(mocks.refresh).not.toHaveBeenCalled();
    },
  );

  it("serves stale data even with incomplete source metadata", async () => {
    mocks.source.mockResolvedValue(null);
    expect(await playerDominanceGraph()).toEqual(graph);
    expect(mocks.source).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("immediately rebuilds a cold scope once and returns the newly saved graph", async () => {
    mocks.latest.mockResolvedValueOnce(null).mockResolvedValueOnce(graph);
    expect(await playerDominanceGraph("two")).toEqual(graph);
    expect(mocks.refresh).toHaveBeenCalledExactlyOnceWith(true, true, {
      scope: "two",
      onlyIfEmpty: true,
    });
    expect(mocks.readOnly).toHaveBeenCalledTimes(2);
    expect(mocks.readOnly.mock.invocationCallOrder[0]).toBeLessThan(
      mocks.refresh.mock.invocationCallOrder[0],
    );
  });

  it("attempts the all-season scope only once if calculation still leaves it empty", async () => {
    mocks.latest.mockResolvedValue(null);
    expect(await playerDominanceGraph()).toEqual(pending("one", "two"));
    expect(mocks.refresh).toHaveBeenCalledExactlyOnceWith(true, true, {
      scope: "",
      onlyIfEmpty: true,
    });
    expect(mocks.latest).toHaveBeenCalledTimes(2);
  });

  it("keeps the pending page usable when population fails", async () => {
    mocks.latest.mockResolvedValue(null);
    mocks.refresh.mockRejectedValue(new Error("calculation unavailable"));
    expect(await playerDominanceGraph("one")).toEqual(pending("one"));
    expect(mocks.refresh).toHaveBeenCalledTimes(1);
  });

  it.each(["Developer channel", "outer read-only transaction"])(
    "never writes from a %s",
    async (channel) => {
      mocks.latest.mockResolvedValue(null);
      mocks.inReadChannel.mockReturnValue(channel === "Developer channel");
      mocks.inReadOnlyScope.mockReturnValue(
        channel === "outer read-only transaction",
      );
      expect(await playerDominanceGraph("one")).toEqual(pending("one"));
      expect(mocks.refresh).not.toHaveBeenCalled();
    },
  );

  it("keeps the database API reader strictly read-only on a cold cache", async () => {
    mocks.latest.mockResolvedValue(null);
    expect(await databasePlayerDominanceGraph("two")).toEqual(pending("two"));
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("returns pending without a database when no local database is configured", async () => {
    vi.stubEnv("DATABASE_URL", "");
    expect(await playerDominanceGraph("one")).toEqual(pending("one"));
    expect(mocks.database).not.toHaveBeenCalled();
    expect(mocks.readOnly).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("checks edition publication before reading the cache", async () => {
    await expect(playerDominanceGraph("private")).rejects.toMatchObject({
      status: 404,
    });
    expect(mocks.latest).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("propagates a failed publication-list read instead of presenting a successful empty graph", async () => {
    mocks.tournaments.mockRejectedValue(new Error("publication unavailable"));
    await expect(playerDominanceGraph()).rejects.toThrow(
      "publication unavailable",
    );
    expect(mocks.latest).not.toHaveBeenCalled();
    expect(mocks.refresh).not.toHaveBeenCalled();
  });

  it("uses the saved remote resource with the minor-56 capability gate", async () => {
    mocks.remote.mockReturnValue(true);
    expect(await playerDominanceGraph("two")).toEqual(graph);
    expect(mocks.supports).toHaveBeenCalledWith(56);
    expect(mocks.resource).toHaveBeenCalledWith("playerDominanceGraph", {
      edition: "two",
    });
    expect(mocks.tournaments).not.toHaveBeenCalled();
    expect(mocks.database).not.toHaveBeenCalled();
    expect(mocks.readOnly).not.toHaveBeenCalled();
    expect(mocks.source).not.toHaveBeenCalled();
  });

  it("rejects invalid remote payloads without falling back to a local graph", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.resource.mockResolvedValue({ nodes: [] });
    await expect(playerDominanceGraph()).rejects.toThrow();
    expect(mocks.database).not.toHaveBeenCalled();
    expect(mocks.tournaments).not.toHaveBeenCalled();
  });

  it("returns unavailable public scopes on an older remote backend without reading local data", async () => {
    mocks.remote.mockReturnValue(true);
    mocks.supports.mockResolvedValue(false);
    expect(await playerDominanceGraph()).toEqual(pending("one", "two"));
    expect(await playerDominanceGraph("two")).toEqual(pending("two"));
    await expect(playerDominanceGraph("private")).rejects.toMatchObject({
      status: 404,
    });
    expect(mocks.resource).not.toHaveBeenCalled();
    expect(mocks.database).not.toHaveBeenCalled();
    expect(mocks.readOnly).not.toHaveBeenCalled();
    expect(mocks.source).not.toHaveBeenCalled();
    expect(mocks.saved).not.toHaveBeenCalled();
  });
});

describe("dominance cache metadata", () => {
  const actualCache = () =>
    vi.importActual<typeof import("../../src/lib/player-dominance-cache")>(
      "../../src/lib/player-dominance-cache",
    );

  it("short-circuits incomplete historical metadata before extra source queries", async () => {
    const { dominanceSource } = await actualCache();
    mocks.leaderboardSource.mockResolvedValue({ sourceHash: null });
    const execute = vi.fn();
    await expect(dominanceSource({ execute } as never)).resolves.toBeNull();
    expect(mocks.rankingSources).not.toHaveBeenCalled();
    expect(execute).not.toHaveBeenCalled();
  });

  it("combines projector policy, ranking sources and database input digest", async () => {
    const { dominanceSource, DOMINANCE_PROJECTOR } = await actualCache();
    const execute = vi
      .fn()
      .mockResolvedValue({ rows: [{ hash: "extra-inputs" }] });
    const reader = { execute };
    expect(await dominanceSource(reader as never)).toBe(
      JSON.stringify([DOMINANCE_PROJECTOR, "career", "extra-inputs"]),
    );
    expect(mocks.rankingSources).toHaveBeenCalledWith(reader, "performance");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(mocks.hash).toHaveBeenCalledWith([
      DOMINANCE_PROJECTOR,
      "career",
      "extra-inputs",
    ]);
    // Guard source coverage in the emitted SQL; this does not exercise PostgreSQL.
    const query = new PgDialect()
      .sqlToQuery(execute.mock.calls[0][0])
      .sql.replace(/\s+/g, " ");
    for (const input of [
      "FROM users",
      "FROM registrations",
      "FROM team_coaches",
      "FROM captains",
      "FROM player_names",
      "osu_id, profile, error_status",
      "osu_id, scores, derived_pp",
      "imp.id, imp.fingerprint",
      "g.import_id, g.external_game_id, g.data",
      "FROM match_games g JOIN live_sources",
      "c.edition_slug, c.external_game_id, c.fixture_id",
      "FROM result_game_claims",
    ])
      expect(query).toContain(input);
  });

  it("selects the newest matching source/scope and reads scope presence without graph payloads", async () => {
    const { matchingDominanceSnapshot, dominanceSnapshotScopes } =
      await actualCache();
    const limit = vi.fn().mockResolvedValue([{ result: graph }]);
    const orderBy = vi.fn().mockReturnValue({ limit });
    const where = vi.fn().mockReturnValue({ orderBy });
    const from = vi.fn().mockReturnValue({ where });
    const select = vi.fn().mockReturnValue({ from });
    expect(
      await matchingDominanceSnapshot({ select } as never, "hash", "two"),
    ).toEqual({ result: graph });
    expect(new PgDialect().sqlToQuery(where.mock.calls[0][0]).params).toEqual([
      "hash",
      "two",
    ]);
    expect(orderBy.mock.calls[0]).toHaveLength(2);
    expect(limit).toHaveBeenCalledWith(1);

    const scopeWhere = vi
      .fn()
      .mockResolvedValue([{ scope: "" }, { scope: "two" }]);
    const scopeFrom = vi.fn().mockReturnValue({ where: scopeWhere });
    const selectDistinct = vi.fn().mockReturnValue({ from: scopeFrom });
    expect(
      await dominanceSnapshotScopes({ selectDistinct } as never, "hash"),
    ).toEqual(new Set(["", "two"]));
    expect(Object.keys(selectDistinct.mock.calls[0][0])).toEqual(["scope"]);
    expect(
      new PgDialect().sqlToQuery(scopeWhere.mock.calls[0][0]).params,
    ).toEqual(["hash"]);
  });

  it("finds an older populated valid graph after empty or malformed versions", async () => {
    const { latestPopulatedDominanceSnapshot } = await actualCache();
    const offset = vi
      .fn()
      .mockResolvedValueOnce([{ result: pending("one") }])
      .mockResolvedValueOnce([{ result: { ...graph, nodes: [{ id: -1 }] } }])
      .mockResolvedValueOnce([{ result: graph }]);
    const limit = vi.fn().mockReturnValue({ offset });
    const orderBy = vi.fn().mockReturnValue({ limit });
    const where = vi.fn().mockReturnValue({ orderBy });
    const select = vi.fn().mockReturnValue({ from: () => ({ where }) });
    expect(
      await latestPopulatedDominanceSnapshot({ select } as never, "two"),
    ).toEqual(graph);
    expect(offset.mock.calls).toEqual([[0], [1], [2]]);
    expect(orderBy.mock.calls[0]).toHaveLength(2);
    const query = new PgDialect().sqlToQuery(where.mock.calls[0][0]);
    expect(query.params).toEqual(["two"]);
    expect(query.sql).toContain("->'nodes'->0 IS NOT NULL");
    expect(query.sql).not.toContain("source_hash");
  });

  it("reports no usable snapshot when all saved versions are malformed", async () => {
    const { latestPopulatedDominanceSnapshot } = await actualCache();
    const offset = vi
      .fn()
      .mockResolvedValueOnce([{ result: { nodes: [{}] } }])
      .mockResolvedValueOnce([]);
    const select = vi.fn().mockReturnValue({
      from: () => ({
        where: () => ({ orderBy: () => ({ limit: () => ({ offset }) }) }),
      }),
    });
    expect(
      await latestPopulatedDominanceSnapshot({ select } as never, ""),
    ).toBeNull();
    expect(offset.mock.calls).toEqual([[0], [1]]);
  });

  it("round-trips the compact saved graph with the same schema used by public reads and jobs", () => {
    expect(dominanceSnapshot.parse(JSON.parse(JSON.stringify(graph)))).toEqual(
      graph,
    );
  });
});
