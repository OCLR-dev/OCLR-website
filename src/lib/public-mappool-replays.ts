import { db } from "@/db";
import {
  editionState,
  mappoolBeatmapCache,
  mappoolEntries,
  mappoolReplays,
  mappools,
} from "@/db/schema";
import { and, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { getPublicEdition } from "./content";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import { readCachedBeatmapPackage } from "./beatmap-cache-storage";
import {
  readReplayPlaybackAsset,
  type ReplayPlaybackAsset,
} from "./replay-playback-storage";
import { autoPreviewEligible } from "./mappool-beatmap-cache";
import { readReplay } from "./replay-storage";

/** A historical page can reuse the published OSZ only. Never select an OSR. */
export async function publicBeatmapCaches(bids: number[]) {
  if (
    !bids.length ||
    remoteMode() ||
    !process.env.DATABASE_URL ||
    !process.env.OCLR_MEDIA_DIR
  )
    return [];
  return db()
    .select({
      bid: mappoolEntries.beatmapId,
      setId: sql<number>`${mappoolEntries.metadata}->'setId'`,
      md5: mappoolBeatmapCache.beatmapMd5,
      sha256: mappoolBeatmapCache.sha256,
      size: mappoolBeatmapCache.size,
      fileKey: mappoolBeatmapCache.fileKey,
    })
    .from(mappoolBeatmapCache)
    .innerJoin(
      mappoolEntries,
      eq(mappoolEntries.id, mappoolBeatmapCache.entryId),
    )
    .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
    .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
    .where(
      and(
        inArray(mappoolEntries.beatmapId, bids),
        sql`${editionState.configuration}->>'published' = 'true'`,
        isNotNull(mappools.publishedAt),
        autoPreviewEligible,
      ),
    )
    .orderBy(mappoolBeatmapCache.fileKey);
}

async function publicReplayRows(
  slug: string,
  poolId?: string,
  entryId?: string,
) {
  if (remoteMode() || !(await getPublicEdition(slug))) return [];
  return db()
    .select({
      entryId: mappoolEntries.id,
      replayId: mappoolReplays.id,
      replaySize: mappoolReplays.size,
      replayHash: mappoolReplays.sha256,
      playerName: sql<string | null>`${mappoolReplays.summary}->>'playerName'`,
      beatmapMd5: mappoolBeatmapCache.beatmapMd5,
      cacheKey: mappoolBeatmapCache.fileKey,
      cacheSize: mappoolBeatmapCache.size,
      cacheHash: mappoolBeatmapCache.sha256,
    })
    .from(mappoolEntries)
    .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
    .innerJoin(
      mappoolBeatmapCache,
      eq(mappoolBeatmapCache.entryId, mappoolEntries.id),
    )
    .leftJoin(
      mappoolReplays,
      and(
        eq(mappoolReplays.entryId, mappoolEntries.id),
        eq(mappoolReplays.preferred, true),
        sql`${mappoolReplays.summary}->>'mode' = 'osu'`,
        sql`${mappoolBeatmapCache.beatmapMd5} = ${mappoolReplays.summary}->>'beatmapMd5'`,
      ),
    )
    .where(
      and(
        eq(mappools.editionSlug, slug),
        isNotNull(mappools.publishedAt),
        or(isNotNull(mappoolReplays.id), autoPreviewEligible),
        poolId ? eq(mappools.id, poolId) : undefined,
        entryId ? eq(mappoolEntries.id, entryId) : undefined,
      ),
    );
}

export type PublicMappoolReplay = {
  /** null selects Auto when no matching preferred replay is public. */
  replayId: string | null;
  beatmapMd5: string;
  playerName?: string;
};
export type PublicMappoolReplays = Partial<Record<string, PublicMappoolReplay>>;

export async function publicMappoolReplays(
  slug: string,
  poolId?: string,
): Promise<PublicMappoolReplays> {
  const rows = await publicReplayRows(slug, poolId);
  return Object.fromEntries(
    rows.map(({ entryId, replayId, beatmapMd5, playerName }) => {
      const normalized = playerName?.trim();
      return [
        entryId,
        {
          replayId,
          beatmapMd5,
          ...(normalized ? { playerName: normalized } : {}),
        },
      ];
    }),
  );
}

export async function loadPublicMappoolReplay(
  slug: string,
  poolId: string,
  entryId: string,
  replayId: string,
  asset: "replay.osr" | ReplayPlaybackAsset,
) {
  const missing = () =>
    new HttpError(404, "The replay playback asset is missing.");
  const auto = replayId === "auto";
  if (
    !z.uuid().safeParse(poolId).success ||
    !z.uuid().safeParse(entryId).success ||
    (auto ? asset === "replay.osr" : !z.uuid().safeParse(replayId).success)
  )
    throw missing();

  const authorized = async () => {
    const [row] = await publicReplayRows(slug, poolId, entryId);
    if (!row || row.replayId !== (auto ? null : replayId)) throw missing();
    return row;
  };
  const row = await authorized();
  let bytes;
  if (asset === "replay.osr") {
    if (!row.replayId || !row.replaySize || !row.replayHash) throw missing();
    bytes = await readReplay(row.replayId, row.replaySize, row.replayHash);
  } else {
    bytes =
      asset === "beatmap.osz"
        ? await readCachedBeatmapPackage(
            row.cacheKey,
            row.cacheSize,
            row.cacheHash,
          )
        : await readReplayPlaybackAsset(entryId, row.beatmapMd5, asset);
  }
  // Check publication, playback selection and the cache again after storage I/O.
  if ((await authorized()).cacheKey !== row.cacheKey) throw missing();
  return bytes;
}
