import { db, getPool, readOnlyData } from "@/db";
import { registrations, sipRatingCache } from "@/db/schema";
import { and, asc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { setTimeout as wait } from "node:timers/promises";
import { eventPreview } from "./event-preview";
import { importedRatingsEdition as edition } from "./player-rating-import-contract";
import { historicalDirectoryPlayerIds } from "./public-player-ids";
import { fetchSipRating } from "./sip-provider";
import { readTournament } from "./tournament-reads";

async function pendingPlayers() {
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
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
    const current = new Set(accepted.map(({ osuId }) => osuId));
    const historical = (await historicalDirectoryPlayerIds()).filter(
      (id) => !current.has(id),
    );
    const ids = [...current, ...historical];
    if (!ids.length) return [];
    const attempts = new Map(
      (
        await db()
          .select({
            osuId: sipRatingCache.osuId,
            fetchedAt: sipRatingCache.fetchedAt,
            notFoundAt: sipRatingCache.notFoundAt,
          })
          .from(sipRatingCache)
          .where(inArray(sipRatingCache.osuId, ids))
      ).map(({ osuId, fetchedAt, notFoundAt }) => [
        osuId,
        Math.max(fetchedAt.getTime(), notFoundAt?.getTime() ?? 0),
      ]),
    );
    // Give unvisited archive IDs priority when the provider stops a run early.
    historical.sort((a, b) => (attempts.get(a) ?? 0) - (attempts.get(b) ?? 0));
    return [...current, ...historical].filter(
      (id) => (attempts.get(id) ?? 0) < day.getTime(),
    );
  });
}

export async function refreshSipRatings(apply: boolean) {
  const summary = {
    pending: 0,
    updated: 0,
    missing: 0,
    failed: 0,
    stopped: null as "busy" | "unauthorized" | "rate-limited" | null,
  };
  if (!apply) return { ...summary, pending: (await pendingPlayers()).length };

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

    const pending = await pendingPlayers();
    summary.pending = pending.length;
    const writer = drizzle(client);
    for (const osuId of pending) {
      // Also pace the first call so consecutive runs cannot send a burst.
      await wait(1_000);
      if (connectionLost)
        throw new Error("SIP refresh lost its database lock.");
      let rating: Awaited<ReturnType<typeof fetchSipRating>>;
      try {
        rating = await fetchSipRating(osuId, token);
      } catch {
        // Keep the last good value on a timeout, invalid response or 5xx.
        summary.failed++;
        continue;
      }
      if (rating.kind === "not-found") {
        const notFoundAt = new Date();
        // On a cache miss this is a negative-cache row, not a snapshot. On a
        // hit, keep even a pre-breakdown total and its original fetch time.
        await writer
          .insert(sipRatingCache)
          .values({ osuId, fetchedAt: notFoundAt, notFoundAt })
          .onConflictDoUpdate({
            target: sipRatingCache.osuId,
            set: { notFoundAt },
          });
        summary.missing++;
        continue;
      }
      if (rating.kind !== "rating") {
        summary.stopped = rating.kind;
        break;
      }
      const snapshot = {
        value: rating.value,
        snapshot: rating.snapshot,
        fetchedAt: new Date(),
        notFoundAt: null,
      };
      await writer
        .insert(sipRatingCache)
        .values({ osuId, ...snapshot })
        .onConflictDoUpdate({ target: sipRatingCache.osuId, set: snapshot });
      const { modifications, skillsets } = rating.snapshot;
      if (
        rating.value !== null ||
        Object.keys(modifications ?? {}).length > 0 ||
        Object.keys(skillsets ?? {}).length > 0
      ) {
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
