import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { playerBestScoreCache } from "@/db/schema";
import {
  playerBestScoresSchema,
  type PlayerBestScore,
} from "./player-best-scores-model";

export type PlayerBestScoresSnapshot = {
  scores: PlayerBestScore[];
  scoreCount: number;
  playCount: number | null;
  basePp: number | null;
  bonusPp: number | null;
  /** Weighted top-100 pp plus the playcount bonus; null without a play count. */
  derivedPp: number | null;
  source: "api" | "web" | null;
  fetchedAt: string | null;
  notFoundAt: string | null;
};

/**
 * Saved BP only. This helper never calls osu!, so a page read cannot turn into
 * a provider request. Callers decide whether a derived pp is displayable.
 */
export async function readPlayerBestScores(osuIds: number[]) {
  const ids = [...new Set(osuIds)].filter(
    (id) => Number.isSafeInteger(id) && id > 0,
  );
  const snapshots = new Map<number, PlayerBestScoresSnapshot>();
  if (!ids.length || !process.env.DATABASE_URL) return snapshots;

  const rows = await db()
    .select()
    .from(playerBestScoreCache)
    .where(inArray(playerBestScoreCache.osuId, ids));
  for (const row of rows) {
    const parsed = row.scores
      ? playerBestScoresSchema.safeParse(row.scores)
      : null;
    snapshots.set(row.osuId, {
      scores: parsed?.success ? parsed.data : [],
      scoreCount: row.scoreCount,
      playCount: row.playCount,
      basePp: row.basePp,
      bonusPp: row.bonusPp,
      derivedPp: row.derivedPp,
      source: row.source,
      fetchedAt: row.fetchedAt?.toISOString() ?? null,
      notFoundAt: row.notFoundAt?.toISOString() ?? null,
    });
  }
  return snapshots;
}

/** Convenience map for a caller that only needs the estimated pp. */
export async function readDerivedPlayerPp(osuIds: number[]) {
  return new Map(
    [...(await readPlayerBestScores(osuIds))].map(([osuId, snapshot]) => [
      osuId,
      snapshot.derivedPp,
    ]),
  );
}
