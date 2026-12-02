import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DominanceGraph } from "../../src/lib/player-dominance-model";

const mocks = vi.hoisted(() => ({
  remote: vi.fn(),
  inReadChannel: vi.fn(),
  tournaments: vi.fn(),
  database: vi.fn(),
  readOnly: vi.fn(),
  transaction: vi.fn(),
  execute: vi.fn(),
  insert: vi.fn(),
  values: vi.fn(),
  source: vi.fn(),
  scopes: vi.fn(),
  project: vi.fn(),
  latest: vi.fn(),
}));
vi.mock("@/db", () => ({
  db: mocks.database,
  readOnlyData: mocks.readOnly,
}));
vi.mock("../../src/lib/data-source", () => ({ remoteMode: mocks.remote }));
vi.mock("../../src/lib/read-channel", () => ({
  inReadChannel: mocks.inReadChannel,
}));
vi.mock("../../src/lib/frontend-data", () => ({
  frontendTournaments: mocks.tournaments,
}));
vi.mock("../../src/lib/public-read-models", () => ({
  publicTournamentListModel: mocks.tournaments,
}));
vi.mock("../../src/lib/player-dominance-cache", () => ({
  dominanceSource: mocks.source,
  dominanceSnapshotScopes: mocks.scopes,
  latestPopulatedDominanceSnapshot: mocks.latest,
}));
vi.mock("../../src/lib/player-dominance-projector", () => ({
  projectPlayerDominanceGraph: mocks.project,
}));

import { refreshPlayerDominance } from "../../src/lib/player-dominance-worker";

const graph: DominanceGraph = {
  nodes: [],
  links: [],
  factions: [],
  unavailableEditions: [],
};
const transaction = { execute: mocks.execute, insert: mocks.insert };
const database = { transaction: mocks.transaction };
const allScopes = new Set(["", "one", "two"]);

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.remote.mockReturnValue(false);
  mocks.inReadChannel.mockReturnValue(false);
  mocks.tournaments.mockResolvedValue([{ slug: "one" }, { slug: "two" }]);
  mocks.database.mockReturnValue(database);
  mocks.readOnly.mockImplementation(async (read: () => Promise<unknown>) =>
    read(),
  );
  mocks.transaction.mockImplementation(
    async (write: (tx: typeof transaction) => Promise<unknown>) =>
      write(transaction),
  );
  mocks.execute.mockResolvedValue({ rows: [{ locked: true }] });
  mocks.insert.mockReturnValue({ values: mocks.values });
  mocks.values.mockResolvedValue(undefined);
  mocks.source.mockResolvedValue("source");
  mocks.scopes.mockResolvedValue(new Set());
  mocks.project.mockResolvedValue(graph);
});

describe("dominance background snapshot refresh", () => {
  it("inspects pending work in dry-run mode without locking, projection or writes", async () => {
    expect(await refreshPlayerDominance()).toEqual({
      status: "pending",
      created: false,
      sourceComplete: true,
      selections: 3,
    });
    expect(mocks.readOnly).toHaveBeenCalledTimes(1);
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.execute).not.toHaveBeenCalled();
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("reports dry-run completeness without fetching saved graph results", async () => {
    mocks.scopes.mockResolvedValue(allScopes);
    expect(await refreshPlayerDominance(false)).toMatchObject({
      status: "current",
      sourceComplete: true,
    });
    mocks.source.mockResolvedValue(null);
    mocks.scopes.mockClear();
    expect(await refreshPlayerDominance(false)).toMatchObject({
      status: "pending",
      sourceComplete: false,
    });
    expect(mocks.scopes).not.toHaveBeenCalled();
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("returns busy before reading sources when another job owns the advisory lock", async () => {
    mocks.execute.mockResolvedValue({ rows: [{ locked: false }] });
    expect(await refreshPlayerDominance(true)).toEqual({
      status: "busy",
      created: false,
    });
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.source).not.toHaveBeenCalled();
    expect(mocks.tournaments).not.toHaveBeenCalled();
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("leaves current generations untouched without projecting any selection", async () => {
    mocks.scopes.mockResolvedValue(allScopes);
    expect(await refreshPlayerDominance(true)).toEqual({
      status: "current",
      created: false,
    });
    expect(mocks.source).toHaveBeenNthCalledWith(1, transaction);
    expect(mocks.source).toHaveBeenNthCalledWith(2, database);
    expect(mocks.source).toHaveBeenLastCalledWith(transaction);
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rebuilds only the requested empty scope even when its generation already exists", async () => {
    mocks.scopes.mockResolvedValue(allScopes);
    mocks.latest.mockResolvedValue(null);
    expect(
      await refreshPlayerDominance(true, true, {
        scope: "two",
        onlyIfEmpty: true,
      }),
    ).toEqual({ status: "updated", created: true, selections: 1 });
    expect(mocks.latest).toHaveBeenCalledWith(transaction, "two");
    expect(mocks.project.mock.calls).toEqual([["two", true, true]]);
    expect(mocks.values).toHaveBeenCalledExactlyOnceWith({
      scope: "two",
      sourceHash: "source",
      result: graph,
    });
  });

  it("rechecks after taking the lock so a concurrent completed request is not recalculated", async () => {
    mocks.latest.mockResolvedValue(graph);
    expect(
      await refreshPlayerDominance(true, true, {
        scope: "one",
        onlyIfEmpty: true,
      }),
    ).toEqual({ status: "current", created: false });
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.source).not.toHaveBeenCalled();
  });

  it("does not calculate a requested scope while another worker holds the lock", async () => {
    mocks.execute.mockResolvedValue({ rows: [{ locked: false }] });
    expect(
      await refreshPlayerDominance(true, true, {
        scope: "one",
        onlyIfEmpty: true,
      }),
    ).toEqual({ status: "busy", created: false });
    expect(mocks.latest).not.toHaveBeenCalled();
    expect(mocks.project).not.toHaveBeenCalled();
  });

  it("rejects an unpublished requested scope before projecting", async () => {
    mocks.latest.mockResolvedValue(null);
    await expect(
      refreshPlayerDominance(true, true, {
        scope: "private",
        onlyIfEmpty: true,
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("projects unique missing scopes serially and saves only after every projection succeeds", async () => {
    mocks.tournaments.mockResolvedValue([
      { slug: "one" },
      { slug: "two" },
      { slug: "one" },
    ]);
    const started = deferred();
    const release = deferred();
    mocks.project.mockImplementationOnce(async () => {
      started.resolve();
      await release.promise;
      return graph;
    });
    const refreshing = refreshPlayerDominance(true);
    await started.promise;
    try {
      expect(mocks.project.mock.calls).toEqual([[undefined, true, false]]);
      expect(mocks.insert).not.toHaveBeenCalled();
    } finally {
      release.resolve();
    }
    expect(await refreshing).toEqual({
      status: "updated",
      created: true,
      selections: 3,
    });
    expect(mocks.project.mock.calls).toEqual([
      [undefined, true, false],
      ["one", true, false],
      ["two", true, false],
    ]);
    expect(mocks.values.mock.calls.map(([value]) => value)).toEqual([
      { scope: "", sourceHash: "source", result: graph },
      { scope: "one", sourceHash: "source", result: graph },
      { scope: "two", sourceHash: "source", result: graph },
    ]);
    expect(mocks.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.readOnly).toHaveBeenCalledTimes(1);
  });

  it("projects only missing scopes during a normal refresh", async () => {
    mocks.scopes.mockResolvedValue(new Set(["", "one"]));
    expect(await refreshPlayerDominance(true)).toEqual({
      status: "updated",
      created: true,
      selections: 1,
    });
    expect(mocks.project.mock.calls).toEqual([["two", true, false]]);
    expect(mocks.values).toHaveBeenCalledWith({
      scope: "two",
      sourceHash: "source",
      result: graph,
    });
  });

  it("rebuilds all selections even when every matching generation already exists", async () => {
    mocks.scopes.mockResolvedValue(allScopes);
    expect(await refreshPlayerDominance(true, true)).toEqual({
      status: "updated",
      created: true,
      selections: 3,
    });
    expect(mocks.project.mock.calls).toEqual([
      [undefined, true, false],
      ["one", true, false],
      ["two", true, false],
    ]);
    expect(mocks.values).toHaveBeenCalledTimes(3);
  });

  it("discards work if the read snapshot has a different source before projection", async () => {
    mocks.source
      .mockResolvedValueOnce("source")
      .mockResolvedValueOnce("changed");
    expect(await refreshPlayerDominance(true)).toEqual({
      status: "superseded",
      created: false,
    });
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("discards completed projections if the source changes before saving", async () => {
    mocks.source
      .mockResolvedValueOnce("source")
      .mockResolvedValueOnce("source")
      .mockResolvedValueOnce("changed");
    expect(await refreshPlayerDominance(true)).toEqual({
      status: "superseded",
      created: false,
    });
    expect(mocks.project).toHaveBeenCalledTimes(3);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("rejects incomplete authoritative source metadata without projecting or saving", async () => {
    mocks.source.mockResolvedValue(null);
    await expect(refreshPlayerDominance(true)).rejects.toMatchObject({
      status: 409,
    });
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("does not save partial selections when a later projection fails", async () => {
    mocks.project
      .mockResolvedValueOnce(graph)
      .mockRejectedValueOnce(new Error("projection failed"));
    await expect(refreshPlayerDominance(true)).rejects.toThrow(
      "projection failed",
    );
    expect(mocks.project.mock.calls).toEqual([
      [undefined, true, false],
      ["one", true, false],
    ]);
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("validates projected payloads before attempting any write", async () => {
    mocks.project
      .mockResolvedValueOnce(graph)
      .mockResolvedValueOnce({ nodes: [] });
    await expect(refreshPlayerDominance(true)).rejects.toThrow();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it("preserves a source-read failure instead of storing an empty successful snapshot", async () => {
    mocks.source.mockRejectedValue(new Error("source unavailable"));
    await expect(refreshPlayerDominance(true)).rejects.toThrow(
      "source unavailable",
    );
    expect(mocks.project).not.toHaveBeenCalled();
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it.each(["remote", "read channel"])(
    "rejects apply from the %s before touching the database",
    async (channel) => {
      mocks.remote.mockReturnValue(channel === "remote");
      mocks.inReadChannel.mockReturnValue(channel === "read channel");
      await expect(refreshPlayerDominance(true)).rejects.toMatchObject({
        status: 403,
      });
      expect(mocks.database).not.toHaveBeenCalled();
      expect(mocks.project).not.toHaveBeenCalled();
    },
  );
});
