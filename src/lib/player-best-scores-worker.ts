import { setTimeout as wait } from "node:timers/promises";
import { and, eq, gt, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { db, getPool } from "@/db";
import { playerBestScoreCache, userProfileCache } from "@/db/schema";
import { remoteMode } from "./data-source";
import { getOsuUserProfile } from "./osu-profiles";
import {
  historicalDirectoryPlayerIds,
  publicPlayerIds,
} from "./public-player-ids";
import { fetchPlayerBestScores } from "./player-best-scores-provider";
import { derivePlayerPp } from "./player-best-scores-model";

type Reader = Pick<ReturnType<typeof db>, "select">;

const REQUEST_INTERVAL_MS = 1000;
const FAILURE_RETRY_MS = 5 * 60_000;

function nextTaipeiDay(now: Date) {
  const day = 24 * 60 * 60_000;
  const taipeiOffset = 8 * 60 * 60_000;
  return new Date(
    (Math.floor((now.getTime() + taipeiOffset) / day) + 1) * day - taipeiOffset,
  );
}

async function pendingPlayerIds(reader: Reader) {
  const ids = await publicPlayerIds();
  if (!ids.length) return { tracked: 0, ids };
  const now = new Date();
  const deferred = new Set(
    (
      await reader
        .select({ osuId: playerBestScoreCache.osuId })
        .from(playerBestScoreCache)
        .where(
          and(
            inArray(playerBestScoreCache.osuId, ids),
            gt(playerBestScoreCache.retryAt, now),
          ),
        )
    ).map((row) => row.osuId),
  );
  return {
    tracked: ids.length,
    ids: ids.filter((id) => !deferred.has(id)),
  };
}

async function savedPlayCount(
  reader: Reader,
  osuId: number,
  refreshProfile: boolean,
) {
  const [row] = await reader
    .select({ profile: userProfileCache.profile })
    .from(userProfileCache)
    .where(
      and(eq(userProfileCache.osuId, osuId), eq(userProfileCache.mode, "osu")),
    )
    .limit(1);
  const saved = row?.profile?.statistics?.playCount;
  const savedCount =
    typeof saved === "number" && Number.isSafeInteger(saved) && saved >= 0
      ? saved
      : null;
  if (!refreshProfile && savedCount !== null) return savedCount;
  // The profile also supplies current rank and PP to historical directories.
  // The normal profile freshness and retry checks still govern provider I/O.
  try {
    const snapshot = await getOsuUserProfile(osuId, "osu");
    const fetched = snapshot.profile.statistics.playCount;
    return typeof fetched === "number" && Number.isSafeInteger(fetched)
      ? fetched
      : null;
  } catch {
    return savedCount;
  }
}

export type PlayerBestScoresRefresh = {
  state: "preview" | "complete" | "busy" | "rate-limited" | "unauthorized";
  tracked: number;
  pending: number;
  updated: number;
  missing: number;
  failed: number;
};

/**
 * Background/operator command only. It never runs from a page or API read.
 * One advisory lock serializes runs; each player commits separately so a
 * provider failure keeps the previous saved BP.
 */
export async function refreshPlayerBestScores(
  apply = false,
): Promise<PlayerBestScoresRefresh> {
  if (remoteMode())
    throw new Error("Best-score refresh requires an operator database.");

  const counts: PlayerBestScoresRefresh = {
    state: "preview",
    tracked: 0,
    pending: 0,
    updated: 0,
    missing: 0,
    failed: 0,
  };
  if (!apply) {
    const { ids, tracked } = await pendingPlayerIds(db());
    return { ...counts, tracked, pending: ids.length };
  }

  const client = await getPool().connect();
  const onError = () => {
    console.error("Best-score refresh lost its database connection.");
  };
  client.on("error", onError);
  try {
    const lock = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(1329810514, 1187) AS locked",
    );
    if (!lock.rows[0].locked) return { ...counts, state: "busy" };

    const database = drizzle(client);
    const pending = await pendingPlayerIds(database);
    counts.tracked = pending.tracked;
    counts.pending = pending.ids.length;
    counts.state = "complete";
    const historicalIds = new Set(await historicalDirectoryPlayerIds());

    for (const osuId of pending.ids) {
      // Pace even the first request so a restart cannot burst osu!.
      await wait(REQUEST_INTERVAL_MS);
      const playCount = await savedPlayCount(
        database,
        osuId,
        historicalIds.has(osuId),
      );
      const result = await fetchPlayerBestScores(osuId);
      counts.pending--;

      if (result.kind === "rate-limited" || result.kind === "unauthorized") {
        const now = new Date();
        const errorStatus = result.kind === "rate-limited" ? 429 : 401;
        await database
          .insert(playerBestScoreCache)
          .values({
            osuId,
            retryAt: new Date(now.getTime() + FAILURE_RETRY_MS),
            errorStatus,
          })
          .onConflictDoUpdate({
            target: playerBestScoreCache.osuId,
            set: {
              retryAt: new Date(now.getTime() + FAILURE_RETRY_MS),
              errorStatus,
            },
          });
        counts.failed++;
        counts.state = result.kind;
        break;
      }

      if (result.kind === "not-found") {
        const now = new Date();
        await database
          .insert(playerBestScoreCache)
          .values({
            osuId,
            retryAt: nextTaipeiDay(now),
            notFoundAt: now,
            errorStatus: 404,
          })
          .onConflictDoUpdate({
            target: playerBestScoreCache.osuId,
            set: {
              retryAt: nextTaipeiDay(now),
              notFoundAt: now,
              errorStatus: 404,
            },
          });
        counts.missing++;
        continue;
      }

      if (result.kind === "failed") {
        const now = new Date();
        await database
          .insert(playerBestScoreCache)
          .values({
            osuId,
            retryAt: new Date(now.getTime() + FAILURE_RETRY_MS),
            errorStatus: 502,
          })
          .onConflictDoUpdate({
            target: playerBestScoreCache.osuId,
            set: {
              retryAt: new Date(now.getTime() + FAILURE_RETRY_MS),
              errorStatus: 502,
            },
          });
        counts.failed++;
        continue;
      }

      const now = new Date();
      const { basePp, bonusPp, derivedPp } = derivePlayerPp(
        result.scores,
        playCount,
      );
      const snapshot = {
        scores: result.scores,
        scoreCount: result.scores.length,
        playCount,
        basePp,
        bonusPp,
        derivedPp,
        source: result.source,
        fetchedAt: now,
        retryAt: nextTaipeiDay(now),
        notFoundAt: null,
        errorStatus: null,
      };
      await database
        .insert(playerBestScoreCache)
        .values({ osuId, ...snapshot })
        .onConflictDoUpdate({
          target: playerBestScoreCache.osuId,
          set: snapshot,
        });
      counts.updated++;
    }
    return counts;
  } finally {
    // Destroy the session when it owns the lock so no other process inherits it.
    client.release(true);
    client.off("error", onError);
  }
}
