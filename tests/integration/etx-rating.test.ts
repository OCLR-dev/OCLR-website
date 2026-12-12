import { eq, sql } from "drizzle-orm";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { closeDb, db, getPool } from "@/db";
import {
  editionState,
  etxRatingCache,
  ratingRefreshCooldowns,
  registrations,
  users,
} from "@/db/schema";
import {
  readDirectoryEtxRatings,
  readEtxRatingSnapshots,
} from "@/lib/etx-rating";
import { refreshEtxRatings } from "@/lib/etx-rating-worker";
import { assertTestDatabase } from "../database";
import { edition } from "../fixtures/edition";
import { historicalArchive } from "../fixtures/historical-archive";
import { seedEditions } from "../fixtures/editions";

const url = process.env.TEST_DATABASE_URL;
const slug = "s11";
const participants = [
  { osuId: 92101, username: "ETX A" },
  { osuId: 92102, username: "ETX B" },
  { osuId: 92103, username: "ETX C" },
  { osuId: 92104, username: "ETX Private" },
];
const ids = participants.map(({ osuId }) => osuId);

function providerRating(osuId: number) {
  return Response.json({
    osuUserId: String(osuId),
    duelRating: {
      osuDuelStarRating: "4.96954251",
      osuNoModDuelStarRating: "0",
      osuHiddenDuelStarRating: "5.25",
      osuDuelProvisional: true,
      osuDuelOutdated: false,
    },
  });
}

describe.skipIf(!url)("S11 ETX refresh", () => {
  let isolatedDatabaseReady = false;
  beforeAll(async () => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("OCLR_ETX_PROXY_URL", "");
    isolatedDatabaseReady = true;
    await db().execute(
      sql`TRUNCATE edition_state, users, etx_rating_cache CASCADE`,
    );
    await seedEditions([{ ...edition, slug }]);
    await db().insert(users).values(participants);
    await db()
      .insert(registrations)
      .values(
        participants.map(({ osuId }, index) => ({
          editionSlug: slug,
          userId: osuId,
          status: index === 3 ? ("pending" as const) : ("accepted" as const),
          rulesVersion: "test-v1",
          answers: {},
        })),
      );
  });
  beforeEach(async () => {
    // Stay clear of the Taipei day boundary while keeping request timers real.
    vi.useFakeTimers({
      toFake: ["Date"],
      now: new Date("2026-12-11T04:00:00Z"),
    });
    await db()
      .delete(ratingRefreshCooldowns)
      .where(eq(ratingRefreshCooldowns.provider, "etx"));
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    if (isolatedDatabaseReady)
      await db()
        .delete(ratingRefreshCooldowns)
        .where(eq(ratingRefreshCooldowns.provider, "etx"));
    await closeDb();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("paces public lookups, caches confirmed results and preserves them on failure", async () => {
    vi.stubEnv("OCLR_ETX_PROXY_URL", "http://user:secret@proxy.example/path");
    await expect(refreshEtxRatings()).rejects.toThrow(
      /^Invalid OCLR_ETX_PROXY_URL$/,
    );
    vi.stubEnv("OCLR_ETX_PROXY_URL", "");
    const starts: number[] = [];
    const fetchRating = vi
      .fn<(url: URL) => Promise<Response>>()
      .mockImplementation(async (uri) => {
        starts.push(performance.now());
        switch (uri.searchParams.get("u")) {
          case String(ids[0]):
            expect(await refreshEtxRatings()).toEqual({ state: "busy" });
            return providerRating(ids[0]);
          case String(ids[1]):
            return new Response(
              "No duel rating found for the specified osu! user id",
              { status: 404 },
            );
          default:
            return new Response(null, { status: 502 });
        }
      });
    vi.stubGlobal("fetch", fetchRating);
    expect(await refreshEtxRatings()).toEqual({
      state: "complete",
      updated: 1,
      missing: 1,
      failed: 1,
      skipped: 0,
    });
    expect(
      fetchRating.mock.calls.map(([uri]) => uri.searchParams.get("u")),
    ).toEqual(ids.slice(0, 3).map(String));
    expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1000);
    expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(1000);
    const saved = new Map([
      [ids[0], { value: 4.96954251, provisional: true, outdated: false }],
      [ids[1], null],
    ]);
    expect(await readDirectoryEtxRatings(ids)).toEqual(saved);
    const observation = (await readEtxRatingSnapshots(ids)).get(ids[0])!;
    expect(observation).toMatchObject({
      rating: { value: 4.96954251, mods: { NM: 0, HD: 5.25 } },
      fetchedAt: expect.any(Date),
    });
    expect(await refreshEtxRatings()).toMatchObject({ skipped: 3 });
    expect(fetchRating).toHaveBeenCalledTimes(3);

    vi.setSystemTime(Date.now() + 24 * 60 * 60_000);
    fetchRating
      .mockReset()
      .mockResolvedValueOnce(providerRating(ids[3]))
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "Retry-After": "1200" } }),
      );
    const result = await refreshEtxRatings();
    expect(result).toMatchObject({
      state: "throttled",
      updated: 0,
      failed: 2,
      retryAt: new Date(Date.now() + 1_200_000),
    });
    expect(fetchRating).toHaveBeenCalledTimes(2);
    expect(
      fetchRating.mock.calls.map(([uri]) => uri.searchParams.get("u")),
    ).not.toContain(String(ids[1]));
    expect(await readDirectoryEtxRatings(ids)).toEqual(saved);
    expect((await readEtxRatingSnapshots(ids)).get(ids[0])).toEqual(
      observation,
    );

    fetchRating.mockClear();
    await db()
      .update(etxRatingCache)
      .set({ attemptedOn: "2000-01-01" })
      .where(eq(etxRatingCache.osuId, ids[2]));
    expect(await refreshEtxRatings()).toEqual({
      state: "cooldown",
      retryAt: new Date(Date.now() + 1_200_000),
    });
    expect(fetchRating).not.toHaveBeenCalled();

    vi.setSystemTime(Date.now() + 1_200_000);
    fetchRating.mockResolvedValueOnce(providerRating(ids[2]));
    expect(await refreshEtxRatings()).toMatchObject({
      state: "complete",
      updated: 1,
    });
    expect(fetchRating).toHaveBeenCalledTimes(1);
  });

  it("pauses the provider after three consecutive transient failures", async () => {
    await db().delete(etxRatingCache);
    await db()
      .update(registrations)
      .set({ status: "accepted" })
      .where(eq(registrations.userId, ids[3]));
    const fetchRating = vi.fn(async () => new Response(null, { status: 502 }));
    vi.stubGlobal("fetch", fetchRating);

    // Keep the first backend alive until the retry finishes, as can happen
    // while the pool is still closing its socket.
    const pool = getPool();
    const session = await pool.connect();
    const checkout = vi
      .spyOn(pool, "connect")
      .mockImplementationOnce(async () => session);
    const release = vi
      .spyOn(session, "release")
      .mockImplementationOnce(() => {});
    try {
      const retryAt = new Date(Date.now() + 15 * 60_000);
      expect(await refreshEtxRatings()).toMatchObject({
        state: "provider-unavailable",
        failed: 3,
        retryAt,
      });
      expect(fetchRating).toHaveBeenCalledTimes(3);
      expect(await refreshEtxRatings()).toEqual({ state: "cooldown", retryAt });
      expect(fetchRating).toHaveBeenCalledTimes(3);
    } finally {
      checkout.mockRestore();
      release.mockRestore();
      session.release(true);
    }
  });

  it("includes stale ratings in a published archive after S11 is unpublished", async () => {
    const fetchRating = vi.fn(async (url: URL) => {
      const osuId = Number(url.searchParams.get("u"));
      return providerRating(osuId);
    });
    vi.stubGlobal("fetch", fetchRating);
    await db()
      .update(editionState)
      .set({ configuration: { ...edition, published: false } })
      .where(eq(editionState.slug, slug));
    expect(await refreshEtxRatings()).toEqual({ state: "unavailable" });
    expect(fetchRating).not.toHaveBeenCalled();

    for (const [season, published] of [
      ["s10", true],
      ["s9", false],
    ] as const) {
      await seedEditions([
        {
          ...edition,
          slug: season,
          published,
          status: "completed",
          registration: null,
          archive: {
            ...historicalArchive,
            editionSlug: season,
            players: historicalArchive.players.map((player) =>
              published ? player : { ...player, osuId: player.osuId + 100 },
            ),
            picks: historicalArchive.picks.map((pick) =>
              published ? pick : { ...pick, osuId: pick.osuId + 100 },
            ),
          },
        },
      ]);
    }
    const staleRating = { value: 1.5, provisional: false, outdated: false };
    const dayMs = 24 * 60 * 60_000;
    const [recentMissing, recentRated, staleRated, attemptedToday] =
      historicalArchive.players;
    await db()
      .insert(etxRatingCache)
      .values([
        {
          osuId: recentMissing.osuId,
          attemptedOn: "2000-01-01",
          fetchedAt: new Date(Date.now() - 15 * dayMs),
        },
        {
          osuId: recentRated.osuId,
          attemptedOn: "2000-01-02",
          fetchedAt: new Date(Date.now() - 2 * dayMs),
          rating: staleRating,
        },
        {
          osuId: staleRated.osuId,
          attemptedOn: "2000-01-03",
          fetchedAt: new Date(Date.now() - 8 * dayMs),
          rating: staleRating,
        },
        { osuId: attemptedToday.osuId, attemptedOn: "2099-01-01" },
      ]);
    expect(await refreshEtxRatings()).toMatchObject({ updated: 1, failed: 0 });
    expect(fetchRating).toHaveBeenCalledTimes(1);
    expect(fetchRating.mock.calls[0][0].searchParams.get("u")).toBe(
      String(staleRated.osuId),
    );
  });
});
