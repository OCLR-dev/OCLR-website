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
import { closeDb, db } from "../../src/db";
import {
  otrRatingCache,
  ratingRefreshCooldowns,
  registrations,
  users,
} from "../../src/db/schema";
import { getDirectoryOtrRatings, getOtrRating } from "../../src/lib/otr-rating";
import { refreshOtrRatings } from "../../src/lib/otr-rating-worker";
import { assertTestDatabase } from "../database";
import { edition } from "../fixtures/edition";
import { seedEditions } from "../fixtures/editions";

vi.mock("server-only", () => ({}));

const url = process.env.TEST_DATABASE_URL;
const [saved, missing, failed, limited, remaining, pending, hidden, demo] = [
  301060, 301061, 301062, 301063, 301064, 301065, 301066, 301067,
];
const rating = {
  value: 1572.48,
  fetchedAt: "2026-11-14T00:00:00.000Z",
  profileUrl: "https://otr.stagec.net/players/321?ruleset=0",
};

describe.skipIf(!url)("daily o!TR rating cache", () => {
  beforeAll(async () => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url);
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedEditions([
      edition,
      { ...edition, slug: "otr-hidden-test", published: false },
      { ...edition, slug: "dev-otr-test" },
    ]);
    await db()
      .insert(users)
      .values(
        [saved, missing, failed, limited, remaining, pending, hidden, demo].map(
          (osuId) => ({ osuId, username: `Synthetic ${osuId}` }),
        ),
      );
    await db()
      .insert(registrations)
      .values(
        [saved, missing, failed, limited, remaining, pending, hidden, demo].map(
          (userId) => ({
            editionSlug:
              userId === hidden
                ? "otr-hidden-test"
                : userId === demo
                  ? "dev-otr-test"
                  : edition.slug,
            userId,
            status:
              userId === pending ? ("pending" as const) : ("accepted" as const),
            rulesVersion: "test-v1",
            answers: {},
          }),
        ),
      );
  });

  beforeEach(async () => {
    await db().delete(otrRatingCache);
    await db()
      .delete(ratingRefreshCooldowns)
      .where(eq(ratingRefreshCooldowns.provider, "otr"));
    await db()
      .insert(otrRatingCache)
      .values(
        [missing, failed].map((osuId) => ({
          osuId,
          rating,
          retryAt: new Date(0),
        })),
      );
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    if (url && process.env.DATABASE_URL === url) {
      assertTestDatabase(url);
      await db()
        .delete(ratingRefreshCooldowns)
        .where(eq(ratingRefreshCooldowns.provider, "otr"));
    }
    await closeDb();
    vi.unstubAllEnvs();
  });

  it("serves stale values and cache misses without fetching or writing", async () => {
    vi.stubEnv("OTR_API_KEY", "");
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const before = await db().select().from(otrRatingCache);
    expect(await getOtrRating(failed)).toEqual(rating);
    expect(await getOtrRating(saved)).toBeNull();
    expect(await getDirectoryOtrRatings([failed, saved, failed])).toEqual({
      [failed]: rating.value,
    });
    expect(await refreshOtrRatings(true)).toMatchObject({ status: "disabled" });
    expect(await db().select().from(otrRatingCache)).toEqual(before);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("paces public refreshes and keeps the provider paused across workers after 429", async () => {
    const now = new Date("2026-12-11T04:00:00.000Z");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(now);
    vi.stubEnv("OTR_API_KEY", "synthetic-key");
    const starts: number[] = [];
    const fetch = vi.fn(async (url: URL) => {
      starts.push(performance.now());
      const id = Number(url.pathname.split("/")[3]);
      if (id === saved || id === remaining) {
        if (id === saved)
          await expect(refreshOtrRatings(true)).resolves.toMatchObject({
            status: "busy",
          });
        return Response.json({
          playerInfo: { id: 321, osuId: id },
          ruleset: 0,
          rating: { ruleset: 0, rating: 1630 },
        });
      }
      if (id === limited)
        return new Response(null, {
          status: 429,
          headers: { "Retry-After": "7200" },
        });
      return new Response(null, { status: id === missing ? 404 : 503 });
    });
    vi.stubGlobal("fetch", fetch);

    expect(await refreshOtrRatings()).toMatchObject({
      status: "preview",
      tracked: 5,
      pending: 5,
    });
    expect(fetch).not.toHaveBeenCalled();
    expect(await refreshOtrRatings(true)).toEqual({
      status: "rate-limited",
      tracked: 5,
      pending: 1,
      saved: 1,
      missing: 1,
      failed: 2,
      retryAt: new Date("2026-12-11T06:00:00.000Z"),
    });
    expect(fetch.mock.calls.map(([url]) => url.pathname)).toEqual(
      [saved, missing, failed, limited].map((id) => `/api/players/${id}/stats`),
    );
    for (let i = 1; i < starts.length; i++)
      expect(starts[i] - starts[i - 1]).toBeGreaterThanOrEqual(1000);

    await closeDb();
    expect(await getOtrRating(saved)).toMatchObject({ value: 1630 });
    expect(await getOtrRating(missing)).toBeNull();
    expect(await getOtrRating(failed)).toEqual(rating);
    expect(await getDirectoryOtrRatings([saved, missing, failed])).toEqual({
      [saved]: 1630,
      [failed]: rating.value,
    });
    expect(await refreshOtrRatings()).toMatchObject({
      status: "preview",
      tracked: 5,
      pending: 1,
    });
    expect(await refreshOtrRatings(true)).toMatchObject({
      status: "cooldown",
      pending: 1,
      retryAt: new Date("2026-12-11T06:00:00.000Z"),
    });
    expect(fetch).toHaveBeenCalledTimes(4);
    vi.setSystemTime(new Date("2026-12-11T06:00:00.000Z"));
    expect(await refreshOtrRatings(true)).toMatchObject({
      status: "complete",
      pending: 0,
      saved: 1,
    });
    expect(fetch.mock.lastCall?.[0].pathname).toBe(
      `/api/players/${remaining}/stats`,
    );
    vi.setSystemTime(new Date("2026-12-12T04:00:00.000Z"));
    expect(await refreshOtrRatings()).toMatchObject({
      status: "preview",
      pending: 4,
    });
  });

  it("pauses after three consecutive provider failures", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-11T04:00:00.000Z"));
    vi.stubEnv("OTR_API_KEY", "synthetic-key");
    const fetch = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetch);

    expect(await refreshOtrRatings(true)).toMatchObject({
      status: "unavailable",
      pending: 2,
      failed: 3,
    });
    expect(await getOtrRating(failed)).toEqual(rating);
    expect(await refreshOtrRatings(true)).toMatchObject({
      status: "cooldown",
      retryAt: new Date("2026-12-11T04:15:00.000Z"),
    });
    expect(fetch).toHaveBeenCalledTimes(3);
  });
});
