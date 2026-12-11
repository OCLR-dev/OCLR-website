import { closeDb, db } from "../../src/db";
import {
  importedPlayerRatings,
  ratingRefreshCooldowns,
  registrations,
  sipRatingCache,
  users,
} from "../../src/db/schema";
import { eq, sql } from "drizzle-orm";
import { sipResponse } from "../fixtures/sip-response";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { publicPlayerDirectoryModel } from "../../src/lib/public-read-models";
import { refreshSipRatings } from "../../src/lib/sip-rating-worker";
import { assertTestDatabase } from "../database";
import { edition } from "../fixtures/edition";
import { historicalArchive } from "../fixtures/historical-archive";
import { seedEditions } from "../fixtures/editions";

const url = process.env.TEST_DATABASE_URL;
const slug = "s11";
const firstRefresh = new Date("2026-01-01T12:00:00Z");
const dayMs = 86_400_000;
const ids = [90401, 90402, 90403, 90404, 90405, 90406, 90407, 90408, 90409];
const [
  updated,
  modOnly,
  skillOnly,
  unrated,
  missing,
  failed,
  limited,
  deferred,
  pending,
] = ids;

describe.skipIf(!url)("Daily S11 SIP cache", () => {
  beforeAll(async () => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("SIP_API_TOKEN", "synthetic-worker-token");
    await db().execute(
      sql`TRUNCATE edition_state, users, sip_rating_cache CASCADE`,
    );
    await db()
      .delete(ratingRefreshCooldowns)
      .where(eq(ratingRefreshCooldowns.provider, "sip"));
    await seedEditions([{ ...edition, slug }, edition]);
    await db()
      .insert(users)
      .values(ids.map((osuId) => ({ osuId, username: `Synthetic ${osuId}` })));
    await db()
      .insert(registrations)
      .values(
        ids.map((userId) => ({
          editionSlug: slug,
          userId,
          status:
            userId === pending ? ("pending" as const) : ("accepted" as const),
          rulesVersion: "test-v1",
          answers: {},
        })),
      );
    await db().insert(importedPlayerRatings).values({
      editionSlug: slug,
      userId: deferred,
      source: "sip",
      value: 9876,
    });
    await db()
      .insert(sipRatingCache)
      .values([
        { osuId: failed, value: 2920, fetchedAt: new Date("2025-01-01") },
        {
          osuId: missing,
          value: 0,
          fetchedAt: new Date("2025-01-01"),
          snapshot: {
            rating: sipResponse(missing, 0).rating,
            modifications: null,
            skillsets: null,
          },
        },
      ]);
  });
  afterAll(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await closeDb();
  });
  afterEach(() => vi.useRealTimers());

  it("paces provider calls, excludes private players and serves only verified saved totals", async () => {
    vi.setSystemTime(firstRefresh);
    const calls: { id: number; at: number }[] = [];
    vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
      const id = Number(input.split("/").at(-1));
      calls.push({ id, at: performance.now() });
      expect(input).toBe(`https://skillissue.app/ratings/${id}`);
      expect(new Headers(init.headers).get("source")).toBe(
        "synthetic-worker-token",
      );
      expect(init.redirect).toBe("error");
      if (id === updated) {
        expect((await refreshSipRatings(true)).stopped).toBe("busy");
        return Response.json(sipResponse(id, 4567));
      }
      if (id === modOnly || id === skillOnly || id === unrated) {
        const sample = sipResponse(id, 0);
        return Response.json({
          ...sample,
          rating: null,
          modifications: id === modOnly ? sample.modifications : {},
          skillsets: id === skillOnly ? sample.skillsets : null,
        });
      }
      if (id === missing) return new Response(null, { status: 404 });
      if (id === failed) return Response.json(sipResponse(id + 1, 9999));
      return new Response(null, {
        status: 429,
        headers: { "Retry-After": "900" },
      });
    });

    expect((await refreshSipRatings(false)).pending).toBe(8);
    expect(calls).toHaveLength(0);
    expect(await refreshSipRatings(true)).toEqual({
      pending: 8,
      updated: 3,
      missing: 2,
      failed: 1,
      stopped: "rate-limited",
      retryAt: new Date(firstRefresh.getTime() + 900_000),
    });
    expect(calls.map(({ id }) => id)).toEqual([
      updated,
      modOnly,
      skillOnly,
      unrated,
      missing,
      failed,
      limited,
    ]);
    for (let i = 1; i < calls.length; i++)
      expect(calls[i].at - calls[i - 1].at).toBeGreaterThanOrEqual(990);

    // A manual refresh cannot retry claimed players or bypass the provider's pause.
    expect((await refreshSipRatings(false)).pending).toBe(1);
    const [cooldown] = await db()
      .select({ resumeAt: ratingRefreshCooldowns.resumeAt })
      .from(ratingRefreshCooldowns)
      .where(eq(ratingRefreshCooldowns.provider, "sip"));
    expect(cooldown.resumeAt).toEqual(
      new Date(firstRefresh.getTime() + 900_000),
    );
    vi.setSystemTime(firstRefresh.getTime() + 300_000);
    expect((await refreshSipRatings(true)).stopped).toBe("cooldown");
    expect(calls).toHaveLength(7);

    // Confirmed no-rating responses have a longer lifetime than active ratings.
    vi.setSystemTime(firstRefresh.getTime() + dayMs);
    expect((await refreshSipRatings(false)).pending).toBe(6);
    const { rows } = await publicPlayerDirectoryModel(slug);
    expect(rows.find((row) => row.osuId === updated)?.importedRatings).toEqual({
      sip: 4567,
    });
    expect(rows.find((row) => row.osuId === failed)?.importedRatings).toEqual({
      sip: 2920,
    });
    expect(rows.find((row) => row.osuId === missing)?.importedRatings).toEqual({
      sip: 0,
    });
    const [retained] = await db()
      .select()
      .from(sipRatingCache)
      .where(eq(sipRatingCache.osuId, missing));
    expect(retained).toMatchObject({
      value: 0,
      fetchedAt: new Date("2025-01-01"),
      notFoundAt: expect.any(Date),
      snapshot: {
        rating: sipResponse(missing, 0).rating,
        modifications: null,
        skillsets: null,
      },
    });
    const [fresh] = await db()
      .select()
      .from(sipRatingCache)
      .where(eq(sipRatingCache.osuId, updated));
    expect(fresh.snapshot).toEqual({
      rating: sipResponse(updated, 4567).rating,
      modifications: sipResponse(updated, 4567).modifications,
      skillsets: sipResponse(updated, 4567).skillsets,
    });
    expect(
      rows.find((row) => row.osuId === deferred)?.importedRatings,
    ).toBeUndefined();
    expect(rows.some((row) => row.osuId === pending)).toBe(false);
    expect(calls).toHaveLength(7);
  });

  it("looks up unvisited and stale historical players without website accounts", async () => {
    vi.setSystemTime(firstRefresh.getTime() + dayMs);
    await seedEditions([
      { ...edition, slug, published: false },
      {
        ...edition,
        slug: "s10",
        status: "completed",
        registration: null,
        archive: { ...historicalArchive, editionSlug: "s10" },
      },
    ]);
    const [player, recentlyRated, staleRating, recentlyMissing] =
      historicalArchive.players;
    const seenAgo = (days: number) => new Date(Date.now() - days * dayMs);
    await db()
      .insert(sipRatingCache)
      .values([
        { osuId: recentlyRated.osuId, value: 2, fetchedAt: seenAgo(2) },
        { osuId: staleRating.osuId, value: 3, fetchedAt: seenAgo(8) },
        {
          osuId: recentlyMissing.osuId,
          fetchedAt: seenAgo(15),
          notFoundAt: seenAgo(15),
        },
      ]);
    const fetchRating = vi.fn(async (input: string) => {
      const osuId = Number(input.split("/").at(-1));
      return Response.json(sipResponse(osuId, 123));
    });
    vi.stubGlobal("fetch", fetchRating);
    expect(await refreshSipRatings(true)).toMatchObject({
      pending: 1,
      updated: 1,
      failed: 0,
    });
    expect((await refreshSipRatings(false)).pending).toBe(0);
    vi.setSystemTime(firstRefresh.getTime() + 2 * dayMs);
    expect(await refreshSipRatings(true)).toMatchObject({
      pending: 1,
      updated: 1,
      failed: 0,
    });
    expect(fetchRating.mock.calls.map(([input]) => input)).toEqual([
      `https://skillissue.app/ratings/${player.osuId}`,
      `https://skillissue.app/ratings/${staleRating.osuId}`,
    ]);
  });

  it("pauses after consecutive failures without refreshing the saved result", async () => {
    vi.setSystemTime(firstRefresh.getTime() + 3 * dayMs);
    await seedEditions([{ ...edition, slug }]);
    const savedRating = { value: 3210, fetchedAt: firstRefresh };
    await db()
      .insert(sipRatingCache)
      .values({ osuId: updated, ...savedRating })
      .onConflictDoUpdate({
        target: sipRatingCache.osuId,
        set: { ...savedRating, snapshot: null, notFoundAt: null },
      });
    const fetchRating = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchRating);

    expect(await refreshSipRatings(true)).toMatchObject({
      updated: 0,
      failed: 3,
      stopped: "unavailable",
    });
    expect((await refreshSipRatings(true)).stopped).toBe("cooldown");
    expect(fetchRating).toHaveBeenCalledTimes(3);
    const [retained] = await db()
      .select()
      .from(sipRatingCache)
      .where(eq(sipRatingCache.osuId, updated));
    expect(retained).toMatchObject(savedRating);
  });
});
