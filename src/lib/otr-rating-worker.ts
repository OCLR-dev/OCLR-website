import { setTimeout } from "node:timers/promises";
import { and, eq, inArray, lte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { db, getPool } from "@/db";
import { otrRatingCache } from "@/db/schema";
import { remoteMode } from "./data-source";
import { fetchOtrRating, OtrRequestError } from "./otr-rating-provider";
import { publicPlayerIdGroups } from "./public-player-ids";
import {
  pauseRatingRefresh,
  ratingRefreshCooldown,
} from "./rating-refresh-cooldown";
import {
  planRatingRefresh,
  ratingRefreshDay,
  ratingRefreshFailureLimit,
} from "./rating-refresh-policy";

async function pendingPlayers(
  database: Pick<ReturnType<typeof db>, "select">,
  now = new Date(),
) {
  const { currentIds, historicalIds } = await publicPlayerIdGroups();
  const ids = [...currentIds, ...historicalIds];
  if (!ids.length) return { ids, tracked: 0 };
  const rows = await database
    .select({
      osuId: otrRatingCache.osuId,
      attemptedOn: otrRatingCache.attemptedOn,
      rating: otrRatingCache.rating,
      notFoundAt: otrRatingCache.notFoundAt,
      retryAt: otrRatingCache.retryAt,
    })
    .from(otrRatingCache)
    .where(inArray(otrRatingCache.osuId, ids));
  const plan = planRatingRefresh({
    currentIds,
    historicalIds,
    observations: rows.map(({ rating, notFoundAt, ...observation }) => {
      const fetchedAt = rating ? Date.parse(rating.fetchedAt) : NaN;
      return {
        ...observation,
        checkedAt: Number.isFinite(fetchedAt)
          ? new Date(fetchedAt)
          : notFoundAt,
        missing: notFoundAt !== null,
      };
    }),
    now,
  });
  return { ids: plan.ids, tracked: plan.tracked };
}

function nextTaipeiDay(now: Date) {
  const day = 24 * 60 * 60_000;
  const taipeiOffset = 8 * 60 * 60_000;
  return new Date(
    (Math.floor((now.getTime() + taipeiOffset) / day) + 1) * day - taipeiOffset,
  );
}

export async function refreshOtrRatings(apply = false) {
  if (remoteMode())
    throw new Error("o!TR refresh requires an operator database");
  const key = process.env.OTR_API_KEY?.trim();
  const counts = { tracked: 0, pending: 0, saved: 0, missing: 0, failed: 0 };
  if (!key) return { status: "disabled", ...counts };
  if (!apply) {
    const { ids, tracked } = await pendingPlayers(db());
    return { status: "preview", ...counts, tracked, pending: ids.length };
  }

  // The lock and all writes use one session. Losing that connection prevents
  // the next claim (and its request). Each claim and result commits separately.
  const client = await getPool().connect();
  client.on("error", () => {
    console.error("o!TR refresh lost its database connection.");
  });
  try {
    const lock = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(1329810514, 1097) AS locked",
    );
    if (!lock.rows[0].locked) return { status: "busy", ...counts };
    const database = drizzle(client);
    const startedAt = new Date();
    const { ids, tracked } = await pendingPlayers(database, startedAt);
    counts.tracked = tracked;
    counts.pending = ids.length;
    const cooldown = await ratingRefreshCooldown(database, "otr");
    if (cooldown) return { status: "cooldown", ...counts, retryAt: cooldown };
    const attemptedOn = ratingRefreshDay(startedAt);
    let status = "complete";
    let consecutiveFailures = 0;

    for (const osuId of ids) {
      // Wait before the first request too, so consecutive worker runs cannot
      // send requests less than a second apart. Never send requests in parallel.
      await setTimeout(1000);
      const now = new Date();
      const retryAt = nextTaipeiDay(now);
      if (ratingRefreshDay(now) !== attemptedOn) break;
      const [claim] = await database
        .insert(otrRatingCache)
        .values({ osuId, retryAt, attemptedOn })
        .onConflictDoUpdate({
          target: otrRatingCache.osuId,
          set: { retryAt, attemptedOn },
          setWhere: lte(otrRatingCache.retryAt, now),
        })
        .returning({ osuId: otrRatingCache.osuId });
      counts.pending--;
      if (!claim) continue;

      let rating;
      try {
        rating = await fetchOtrRating(osuId, key);
      } catch (error) {
        counts.failed++;
        if (error instanceof OtrRequestError) {
          if (error.status === 429) {
            const retryAt = await pauseRatingRefresh(database, "otr", {
              reason: "rate-limited",
              retryAfter: error.retryAfter,
            });
            return { status: "rate-limited", ...counts, retryAt };
          }
          if (error.status === 401 || error.status === 403) {
            status = "unauthorized";
            break;
          }
        }
        if (++consecutiveFailures >= ratingRefreshFailureLimit) {
          const retryAt = await pauseRatingRefresh(database, "otr", {
            reason: "unavailable",
          });
          return { status: "unavailable", ...counts, retryAt };
        }
        continue;
      }

      consecutiveFailures = 0;
      await database
        .update(otrRatingCache)
        .set({ rating, notFoundAt: rating ? null : new Date() })
        .where(
          and(
            eq(otrRatingCache.osuId, osuId),
            eq(otrRatingCache.retryAt, retryAt),
          ),
        );
      if (rating) counts.saved++;
      else counts.missing++;
    }
    return { status, ...counts };
  } finally {
    // Destroy the session so its advisory lock cannot return to the pool.
    client.release(true);
  }
}
