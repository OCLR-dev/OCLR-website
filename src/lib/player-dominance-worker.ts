import { sql } from "drizzle-orm";
import { db, readOnlyData } from "@/db";
import { dominanceSnapshots } from "@/db/schema";
import { remoteMode } from "./data-source";
import { frontendTournaments } from "./frontend-data";
import { HttpError } from "./http-error";
import { inReadChannel } from "./read-channel";
import {
  dominanceSource,
  dominanceSnapshotScopes,
} from "./player-dominance-cache";
import { projectPlayerDominanceGraph } from "./player-dominance-projector";
import { dominanceSnapshot } from "./player-dominance-snapshot";

/** Same operator/timer flow and advisory lock as the other saved rankings.
 * All selections commit together; failures and superseded work retain evidence. */
export async function refreshPlayerDominance(apply = false, rebuild = false) {
  if (remoteMode() || (apply && inReadChannel()))
    throw new HttpError(
      403,
      "Background calculation requires an operator database.",
    );
  const inspect = async () => {
    const sourceHash = await dominanceSource(db());
    const scopes = [
      "",
      ...new Set((await frontendTournaments()).map((edition) => edition.slug)),
    ];
    const saved = sourceHash
      ? await dominanceSnapshotScopes(db(), sourceHash)
      : new Set<string>();
    return {
      sourceHash,
      scopes,
      missing: scopes.filter((scope) => !saved.has(scope)),
    };
  };
  if (!apply)
    return readOnlyData(async () => {
      const work = await inspect();
      return {
        status: work.sourceHash && !work.missing.length ? "current" : "pending",
        created: false,
        sourceComplete: work.sourceHash !== null,
        selections: work.scopes.length,
      };
    });
  return db().transaction(async (tx) => {
    const lock = await tx.execute<{ locked: boolean }>(
      sql`SELECT pg_try_advisory_xact_lock(1329810514, 916) AS locked`,
    );
    if (!lock.rows[0].locked) return { status: "busy", created: false };
    const sourceHash = await dominanceSource(tx);
    if (!sourceHash)
      throw new HttpError(
        409,
        "Historical source metadata is incomplete; run the reviewed normalization first.",
      );
    const calculated = await readOnlyData(async () => {
      const work = await inspect();
      if (work.sourceHash !== sourceHash) return null;
      const scopes = rebuild ? work.scopes : work.missing;
      const results: (typeof dominanceSnapshots.$inferInsert)[] = [];
      // Release the previous selection's map/relationship intermediates before
      // starting the next. Never fan projections out with Promise.all.
      for (const scope of scopes) {
        const result = dominanceSnapshot.parse(
          await projectPlayerDominanceGraph(scope || undefined, true),
        );
        results.push({ scope, sourceHash, result });
      }
      return results;
    });
    if (!calculated || (await dominanceSource(tx)) !== sourceHash)
      return { status: "superseded", created: false };
    if (!calculated.length) return { status: "current", created: false };
    for (const result of calculated)
      await tx.insert(dominanceSnapshots).values(result);
    return { status: "updated", created: true, selections: calculated.length };
  });
}
