import { setTimeout } from "node:timers/promises";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { db, getPool, readOnlyData } from "@/db";
import { etxRatingCache } from "@/db/schema";
import { etxRatingTransport, fetchEtxRating } from "./etx-provider";
import { importedRatingsEdition } from "./player-rating-import-contract";
import { publicPlayerFilters, publicPlayersForEditions } from "./players";
import { historicalDirectoryPlayerIds } from "./public-player-ids";
import {
  pauseRatingRefresh,
  ratingRefreshCooldown,
} from "./rating-refresh-cooldown";
import {
  planRatingRefresh,
  ratingRefreshDay,
  ratingRefreshFailureLimit,
} from "./rating-refresh-policy";
import { readTournament } from "./tournament-reads";

const requestIntervalMs = 1000;
const etxLockKey = [1329810514, 1176704];

export async function refreshEtxRatings() {
  // Validate the operator's proxy before claiming any player attempts.
  const send = etxRatingTransport();
  const client = await getPool().connect();
  let locked = false;
  try {
    // Hold one lock for the provider across manual and scheduled processes.
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock($1, $2) AS locked",
      etxLockKey,
    );
    locked = rows[0].locked;
    if (!locked) return { state: "busy" } as const;

    const database = drizzle(client);
    const cooldown = await ratingRefreshCooldown(database, "etx");
    if (cooldown) return { state: "cooldown", retryAt: cooldown } as const;

    const directory = await readOnlyData(async () => {
      const tournament = await readTournament(
        importedRatingsEdition,
        db(),
        true,
      );
      const current =
        tournament && !tournament.edition.archive
          ? await publicPlayersForEditions(
              publicPlayerFilters({ edition: importedRatingsEdition }),
              [tournament.edition],
            )
          : null;
      const historicalIds = await historicalDirectoryPlayerIds();
      if (!current && !historicalIds.length) return null;
      return {
        current: new Set(current?.rows.map(({ osuId }) => osuId)),
        historicalIds,
      };
    });
    if (!directory) return { state: "unavailable" } as const;

    const { current, historicalIds } = directory;
    const observations = await database
      .select({
        osuId: etxRatingCache.osuId,
        attemptedOn: etxRatingCache.attemptedOn,
        checkedAt: etxRatingCache.fetchedAt,
        missing: sql<boolean>`${etxRatingCache.fetchedAt} IS NOT NULL AND ${etxRatingCache.rating} IS NULL`,
      })
      .from(etxRatingCache)
      .where(
        inArray(etxRatingCache.osuId, [
          ...new Set([...current, ...historicalIds]),
        ]),
      );
    const now = new Date();
    const { ids, skipped } = planRatingRefresh({
      currentIds: current,
      historicalIds,
      observations,
      now,
    });
    const result = {
      state: "complete" as const,
      updated: 0,
      missing: 0,
      failed: 0,
      skipped,
    };
    const attemptedOn = ratingRefreshDay(now);
    let consecutiveFailures = 0;
    for (const osuId of ids) {
      // Pace even the first call so a new worker cannot burst after a restart.
      await setTimeout(requestIntervalMs);
      if (ratingRefreshDay() !== attemptedOn) break;
      await database
        .insert(etxRatingCache)
        .values({ osuId, attemptedOn })
        .onConflictDoUpdate({
          target: etxRatingCache.osuId,
          set: { attemptedOn },
        });

      let rating;
      try {
        rating = await fetchEtxRating(osuId, send);
      } catch {
        // Keep the last confirmed response when the provider fails.
        result.failed++;
        consecutiveFailures++;
        if (consecutiveFailures >= ratingRefreshFailureLimit) {
          const retryAt = await pauseRatingRefresh(database, "etx", {
            reason: "unavailable",
          });
          return { ...result, state: "provider-unavailable", retryAt } as const;
        }
        continue;
      }
      if (rating && "kind" in rating) {
        result.failed++;
        const retryAt = await pauseRatingRefresh(database, "etx", {
          reason: "rate-limited",
          retryAfter: rating.retryAfter,
        });
        return { ...result, state: "throttled", retryAt } as const;
      }
      consecutiveFailures = 0;
      await database
        .update(etxRatingCache)
        .set({ rating, fetchedAt: new Date() })
        .where(eq(etxRatingCache.osuId, osuId));
      if (rating) result.updated++;
      else result.missing++;
    }
    return result;
  } finally {
    // Pool disposal starts closing the socket but can return before PostgreSQL
    // releases the lock. An immediate retry must see the saved cooldown.
    try {
      if (locked)
        await client.query("SELECT pg_advisory_unlock($1, $2)", etxLockKey);
    } finally {
      client.release(true);
    }
  }
}
