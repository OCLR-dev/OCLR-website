import { db, getPool, readOnlyData } from "@/db";
import { registrations, sipRatingCache } from "@/db/schema";
import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { setTimeout as wait } from "node:timers/promises";
import { eventPreview } from "./event-preview";
import { importedRatingsEdition as edition } from "./player-rating-import-contract";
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
import { fetchSipRating } from "./sip-provider";
import type { SipSnapshot } from "./sip-rating-model";
import { readTournament } from "./tournament-reads";

function hasSipRating(value: number | null, snapshot: SipSnapshot | null) {
  return (
    value !== null ||
    Boolean(snapshot?.rating) ||
    Object.keys(snapshot?.modifications ?? {}).length > 0 ||
    Object.keys(snapshot?.skillsets ?? {}).length > 0
  );
}

async function pendingPlayers(now: Date) {
  return readOnlyData(async () => {
    const tournament = await readTournament(edition, db(), true);
    const accepted =
      tournament && !tournament.edition.archive && !eventPreview(edition)
        ? await db()
            .select({ osuId: registrations.userId })
            .from(registrations)
            .where(
              and(
                eq(registrations.editionSlug, edition),
                eq(registrations.status, "accepted"),
              ),
            )
            .orderBy(asc(registrations.userId))
        : [];
    const currentIds = accepted.map(({ osuId }) => osuId);
    const historicalIds = await historicalDirectoryPlayerIds();
    const ids = [...new Set([...currentIds, ...historicalIds])];
    if (!ids.length) return [];
    const saved = await db()
      .select({
        osuId: sipRatingCache.osuId,
        attemptedOn: sipRatingCache.attemptedOn,
        fetchedAt: sipRatingCache.fetchedAt,
        notFoundAt: sipRatingCache.notFoundAt,
        value: sipRatingCache.value,
        snapshot: sipRatingCache.snapshot,
      })
      .from(sipRatingCache)
      .where(inArray(sipRatingCache.osuId, ids));
    const observations = saved.map(
      ({ osuId, attemptedOn, fetchedAt, notFoundAt, value, snapshot }) => {
        const rated = hasSipRating(value, snapshot);
        const lastMissingAt =
          notFoundAt && notFoundAt >= fetchedAt ? notFoundAt : null;
        const confirmed = snapshot !== null || rated;
        const checkedAt = lastMissingAt ?? (confirmed ? fetchedAt : null);
        return {
          osuId,
          // Legacy rows used an observation timestamp for same-day deduplication.
          attemptedOn: attemptedOn ?? ratingRefreshDay(checkedAt ?? fetchedAt),
          checkedAt,
          missing: lastMissingAt !== null || (confirmed && !rated),
        };
      },
    );
    return planRatingRefresh({ currentIds, historicalIds, observations, now })
      .ids;
  });
}

export async function refreshSipRatings(apply: boolean) {
  const summary = {
    pending: 0,
    updated: 0,
    missing: 0,
    failed: 0,
    stopped: null as
      | "busy"
      | "unauthorized"
      | "rate-limited"
      | "cooldown"
      | "unavailable"
      | null,
  };
  if (!apply)
    return { ...summary, pending: (await pendingPlayers(new Date())).length };

  const token = process.env.SIP_API_TOKEN?.trim();
  if (!token) throw new Error("SIP_API_TOKEN is required.");

  // Serialize across worker processes on the same database. Keep the session
  // lock for the run, without holding a transaction open during provider I/O.
  const client = await getPool().connect();
  let locked = false;
  let connectionLost = false;
  const onError = () => {
    connectionLost = true;
  };
  client.on("error", onError);
  try {
    const result = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(1329810514, 1170) AS locked",
    );
    locked = result.rows[0].locked;
    if (!locked) return { ...summary, stopped: "busy" };

    const writer = drizzle(client);
    const now = new Date();
    const cooldown = await ratingRefreshCooldown(writer, "sip", now);
    if (cooldown)
      return { ...summary, stopped: "cooldown", retryAt: cooldown } as const;

    const pending = await pendingPlayers(now);
    summary.pending = pending.length;
    const attemptedOn = ratingRefreshDay(now);
    let consecutiveFailures = 0;
    for (const osuId of pending) {
      // Also pace the first call so consecutive runs cannot send a burst.
      await wait(1_000);
      if (connectionLost)
        throw new Error("SIP refresh lost its database lock.");
      const attempt = new Date();
      if (ratingRefreshDay(attempt) !== attemptedOn) break;
      await writer
        .insert(sipRatingCache)
        .values({ osuId, attemptedOn, fetchedAt: attempt })
        .onConflictDoUpdate({
          target: sipRatingCache.osuId,
          set: { attemptedOn },
        });

      let rating: Awaited<ReturnType<typeof fetchSipRating>>;
      try {
        rating = await fetchSipRating(osuId, token);
      } catch {
        // Keep the last good value on a timeout, invalid response or 5xx.
        summary.failed++;
        consecutiveFailures++;
        if (consecutiveFailures >= ratingRefreshFailureLimit) {
          const retryAt = await pauseRatingRefresh(writer, "sip", {
            reason: "unavailable",
          });
          return { ...summary, stopped: "unavailable", retryAt } as const;
        }
        continue;
      }
      consecutiveFailures = 0;
      if (rating.kind === "not-found") {
        const notFoundAt = new Date();
        // Preserve any last verified snapshot and its original fetch time.
        await writer
          .update(sipRatingCache)
          .set({ notFoundAt })
          .where(eq(sipRatingCache.osuId, osuId));
        summary.missing++;
        continue;
      }
      if (rating.kind === "rate-limited") {
        const retryAt = await pauseRatingRefresh(writer, "sip", {
          reason: rating.kind,
          retryAfter: rating.retryAfter,
        });
        return { ...summary, stopped: "rate-limited", retryAt } as const;
      }
      if (rating.kind === "unauthorized")
        return { ...summary, stopped: "unauthorized" } as const;
      const snapshot = {
        value: rating.value,
        snapshot: rating.snapshot,
        fetchedAt: new Date(),
        notFoundAt: null,
      };
      await writer
        .update(sipRatingCache)
        .set(snapshot)
        .where(eq(sipRatingCache.osuId, osuId));
      if (hasSipRating(rating.value, rating.snapshot)) {
        summary.updated++;
      } else {
        summary.missing++;
      }
    }
    return summary;
  } finally {
    // Destroy the connection when it owns the lock so nothing can inherit it.
    client.release(locked || connectionLost);
    client.off("error", onError);
  }
}
