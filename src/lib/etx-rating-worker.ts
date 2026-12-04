import { setTimeout } from "node:timers/promises";
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { db, getPool, readOnlyData } from "@/db";
import { etxRatingCache } from "@/db/schema";
import { fetchEtxRating } from "./etx-provider";
import { importedRatingsEdition } from "./player-rating-import-contract";
import { publicPlayerFilters, publicPlayersForEditions } from "./players";
import { historicalDirectoryPlayerIds } from "./public-player-ids";
import { readTournament } from "./tournament-reads";

const requestIntervalMs = 1000;
const taipeiDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Taipei",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export async function refreshEtxRatings() {
  const client = await getPool().connect();
  try {
    // Hold one lock for the provider across manual and scheduled processes.
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(1329810514, 1176704) AS locked",
    );
    if (!rows[0].locked) return { state: "busy" } as const;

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

    const database = drizzle(client);
    const attemptedOn = taipeiDate.format(new Date());
    const { current, historicalIds } = directory;
    const attempts = new Map(
      (
        await database
          .select({
            osuId: etxRatingCache.osuId,
            day: etxRatingCache.attemptedOn,
          })
          .from(etxRatingCache)
          .where(
            inArray(etxRatingCache.osuId, [
              ...new Set([...current, ...historicalIds]),
            ]),
          )
      ).map(({ osuId, day }) => [osuId, day]),
    );
    const historical = historicalIds.filter((id) => !current.has(id));
    // Rotate the archived list so an interrupted refresh can reach old misses.
    historical.sort((a, b) =>
      (attempts.get(a) ?? "").localeCompare(attempts.get(b) ?? ""),
    );
    const ids = [...current, ...historical];
    const result = {
      state: "complete" as "complete" | "throttled",
      updated: 0,
      missing: 0,
      failed: 0,
      skipped: 0,
    };
    for (const osuId of ids) {
      if ((attempts.get(osuId) ?? "") >= attemptedOn) {
        result.skipped++;
        continue;
      }
      // Pace even the first call so a new worker cannot burst after a restart.
      await setTimeout(requestIntervalMs);
      await database
        .insert(etxRatingCache)
        .values({ osuId, attemptedOn })
        .onConflictDoUpdate({
          target: etxRatingCache.osuId,
          set: { attemptedOn },
        });

      let rating;
      try {
        rating = await fetchEtxRating(osuId);
      } catch {
        // Keep the last confirmed response when the provider fails.
        result.failed++;
        continue;
      }
      if (rating === "throttled") {
        result.state = "throttled";
        result.failed++;
        break;
      }
      await database
        .update(etxRatingCache)
        .set({ rating, fetchedAt: new Date() })
        .where(eq(etxRatingCache.osuId, osuId));
      if (rating) result.updated++;
      else result.missing++;
    }
    return result;
  } finally {
    // Closing the dedicated session releases the advisory lock on every exit.
    client.release(true);
  }
}
