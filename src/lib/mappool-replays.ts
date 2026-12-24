import { db } from "@/db";
import {
  editionState,
  mappoolBeatmapCache,
  mappoolEntries,
  mappoolEvents,
  mappoolReplays,
  mappools,
} from "@/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { createHash, randomUUID } from "node:crypto";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import {
  assertCapability,
  assertReadCapability,
  assertUserWriteChannel,
} from "./auth/staff";
import { remoteMode } from "./data-source";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { assertRemoteSubject, frontendResource } from "./frontend-resource";
import { HttpError } from "./http-error";
import {
  REPLAY_ENTRY_LIMIT,
  REPLAY_MAX_BYTES,
  type ReplaySummary,
} from "./replay-model";
import { parseReplay, readSavedReplaySummary } from "./replay-parser";
import {
  autoPreviewEligible,
  cachedBeatmapForReplay,
} from "./mappool-beatmap-cache";
import {
  deleteReplayWrite,
  preferredReplayWrite,
  replayDescription,
  replayWriteCommand,
  type PreferredReplayReceipt,
  type ReplayDeleteReceipt,
  type ReplayUploadReceipt,
} from "./replay-write-contract";
import { readCachedBeatmapPackage } from "./beatmap-cache-storage";
import { readReplay, removeReplayFile, storeReplay } from "./replay-storage";
import {
  readReplayPlaybackAsset,
  type ReplayPlaybackAsset,
} from "./replay-playback-storage";
type Reader = Pick<ReturnType<typeof db>, "select">;
type ReplayList = ExplicitReadData<"replayList">;
export type ReplayItem = ReplayList[number] & {
  preferred?: boolean;
};
function validId(id: string) {
  if (!deleteReplayWrite.parameters.replayId.safeParse(id).success)
    throw new HttpError(404, "Replay target not found.");
}
async function target(
  actor: User,
  slug: string,
  entryId: string,
  reader: Reader = db(),
) {
  await assertReadCapability(actor, "view_replays", slug, reader);
  validId(entryId);
  const [row] = await reader
    .select({ pool: mappools, entry: mappoolEntries })
    .from(mappoolEntries)
    .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
    .where(and(eq(mappoolEntries.id, entryId), eq(mappools.editionSlug, slug)));
  if (!row) throw new HttpError(404, "Replay target not found.");
  return row;
}
function validateMatch(
  summary: ReplaySummary,
  metadata: typeof mappoolEntries.$inferSelect.metadata,
) {
  if (
    (metadata.checksum &&
      metadata.checksum.toLowerCase() !== summary.beatmapMd5) ||
    (metadata.mode && metadata.mode !== summary.mode)
  )
    throw new HttpError(
      409,
      "Replay does not match this beatmap checksum or ruleset. Choose the correct map.",
    );
}
async function databaseReplayList(
  actor: User,
  slug: string,
  entryId: string,
  includePreference: boolean,
): Promise<ReplayItem[]> {
  const { entry } = await target(actor, slug, entryId);
  const rows = await db()
    .select({
      id: mappoolReplays.id,
      entryId: mappoolReplays.entryId,
      sha256: mappoolReplays.sha256,
      filename: mappoolReplays.filename,
      size: mappoolReplays.size,
      description: mappoolReplays.description,
      preferred: mappoolReplays.preferred,
      uploaderId: mappoolReplays.uploaderId,
      uploaderName: mappoolReplays.uploaderName,
      summary: mappoolReplays.summary,
      createdAt: mappoolReplays.createdAt,
    })
    .from(mappoolReplays)
    .where(eq(mappoolReplays.entryId, entryId))
    .orderBy(mappoolReplays.createdAt, mappoolReplays.id);
  const items: ReplayItem[] = [];
  for (const { preferred, ...row } of rows) {
    let summary = row.summary;
    if (summary.performance?.maxCombo === undefined) {
      try {
        const bytes = await readReplay(row.id, row.size, row.sha256);
        const { performance } = readSavedReplaySummary(bytes);
        summary = { ...summary, performance };
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        // Keep unavailable attachments visible so staff can restore or remove them.
      }
    }
    items.push({
      ...row,
      ...(includePreference ? { preferred } : {}),
      summary,
      verification:
        entry.metadata.checksum &&
        entry.metadata.checksum.toLowerCase() === summary.beatmapMd5
          ? "matched"
          : "unverified",
    });
  }
  return items;
}
export async function replayList(
  actor: User,
  slug: string,
  entryId: string,
  { includePreference = false } = {},
): Promise<ReplayItem[]> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    return frontendResource<ReplayList>("replayList", { slug, entryId });
  }
  return databaseReplayList(actor, slug, entryId, includePreference);
}

export async function authorizeReplayUpload(
  actor: User,
  slug: string,
  entryId: string,
) {
  await assertCapability(actor, "manage_replays", slug);
  await target(actor, slug, entryId);
}
export async function uploadMappoolReplay(
  actor: User,
  slug: string,
  entryId: string,
  input: unknown,
  filename: string,
  description: string,
  bytes: Buffer,
): Promise<ReplayUploadReceipt> {
  await authorizeReplayUpload(actor, slug, entryId);
  const parsed = replayWriteCommand.safeParse(input);
  if (!parsed.success)
    throw new HttpError(
      400,
      "Confirm the current pool version before changing replays.",
    );
  if (
    !filename ||
    filename.length > 180 ||
    !/\.osr$/i.test(filename) ||
    /[\\/\p{Cc}\p{Cf}]/u.test(filename) ||
    !replayDescription.safeParse(description).success
  )
    throw new HttpError(
      400,
      "Choose an .osr filename up to 180 characters and a description up to 500 characters.",
    );
  if (bytes.length > REPLAY_MAX_BYTES)
    throw new HttpError(413, "Choose a stable .osr replay up to 8 MiB.");
  const summary = await parseReplay(bytes),
    sha256 = createHash("sha256").update(bytes).digest("hex");
  const key = randomUUID();
  let wrote = false;
  try {
    return await db().transaction(async (tx) => {
      // Same order as mappoolCommand. Capacity is global across editions/processes.
      await tx
        .select()
        .from(editionState)
        .where(eq(editionState.slug, slug))
        .for("update");
      await tx.execute(sql`SELECT pg_advisory_xact_lock(18501)`);
      await assertCapability(actor, "manage_replays", slug, tx);
      await assertOperationalEdition(slug, tx);
      const { pool, entry } = await target(actor, slug, entryId, tx);
      validateMatch(summary, entry.metadata);
      const existing = await tx
        .select()
        .from(mappoolReplays)
        .where(eq(mappoolReplays.entryId, entryId));
      const duplicate = existing.find((r) => r.sha256 === sha256);
      if (duplicate) {
        await readReplay(duplicate.id, duplicate.size, duplicate.sha256);
        return { duplicate: true, id: duplicate.id, version: pool.version };
      }
      if (pool.version !== parsed.data.expectedVersion)
        throw new HttpError(
          409,
          "This pool changed. Refresh before confirming.",
        );
      if (existing.length >= REPLAY_ENTRY_LIMIT)
        throw new HttpError(
          409,
          "This map already has 10 replays. Remove one before uploading.",
        );
      await storeReplay(key, bytes);
      wrote = true;
      const [row] = await tx
        .insert(mappoolReplays)
        .values({
          id: key,
          entryId,
          filename,
          description,
          sha256,
          size: bytes.length,
          summary,
          uploaderId: actor.osuId,
          uploaderName: actor.username,
        })
        .returning();
      await tx
        .update(mappools)
        .set({ version: pool.version + 1, updatedAt: new Date() })
        .where(eq(mappools.id, pool.id));
      await tx.insert(mappoolEvents).values({
        editionSlug: slug,
        poolId: pool.id,
        actorId: actor.osuId,
        action: "replay_upload",
        before: null,
        after: {
          replay: row,
          beatmapId: entry.beatmapId,
          category: entry.category,
          position: entry.position,
        },
      });
      return { duplicate: false, id: row.id, version: pool.version + 1 };
    });
  } catch (error) {
    if (wrote) {
      // A lost COMMIT acknowledgement is ambiguous: never delete a possibly referenced file.
      try {
        const live = await db()
          .select({ id: mappoolReplays.id })
          .from(mappoolReplays)
          .where(eq(mappoolReplays.id, key));
        if (!live.length) await removeReplayFile(key);
      } catch {
        /* Retain for offline cleanup when the database is unavailable. */
      }
    }
    throw error;
  }
}
async function findMappoolReplay(
  actor: User,
  slug: string,
  entryId: string,
  replayId: string,
) {
  await target(actor, slug, entryId);
  validId(replayId);
  const [row] = await db()
    .select()
    .from(mappoolReplays)
    .where(
      and(eq(mappoolReplays.id, replayId), eq(mappoolReplays.entryId, entryId)),
    );
  if (!row) throw new HttpError(404, "Replay not found.");
  return row;
}
export async function downloadMappoolReplay(
  actor: User,
  slug: string,
  entryId: string,
  replayId: string,
) {
  const row = await findMappoolReplay(actor, slug, entryId, replayId);
  const bytes = await readReplay(row.id, row.size, row.sha256);
  await assertReadCapability(actor, "view_replays", slug);
  return { filename: row.filename, bytes };
}

async function staffPreviewTarget(actor: User, slug: string, entryId: string) {
  if (remoteMode()) return;
  await assertReadCapability(actor, "view_replays", slug);
  validId(entryId);
  const [cache] = await db()
    .select({
      fileKey: mappoolBeatmapCache.fileKey,
      size: mappoolBeatmapCache.size,
      sha256: mappoolBeatmapCache.sha256,
      beatmapMd5: mappoolBeatmapCache.beatmapMd5,
    })
    .from(mappoolBeatmapCache)
    .innerJoin(
      mappoolEntries,
      eq(mappoolEntries.id, mappoolBeatmapCache.entryId),
    )
    .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
    .where(
      and(
        eq(mappools.editionSlug, slug),
        eq(mappoolEntries.id, entryId),
        autoPreviewEligible,
        sql`not exists (select 1 from ${mappoolReplays} where ${mappoolReplays.entryId} = ${entryId})`,
      ),
    );
  return cache;
}

export async function staffAutoPreviewHash(
  actor: User,
  slug: string,
  entryId: string,
) {
  return (await staffPreviewTarget(actor, slug, entryId))?.beatmapMd5;
}

export async function loadMappoolReplayPlaybackAsset(
  actor: User,
  slug: string,
  entryId: string,
  replayId: string,
  asset: ReplayPlaybackAsset,
) {
  if (replayId === "auto") {
    const missing = () =>
      new HttpError(404, "The replay playback asset is missing.");
    const cache = await staffPreviewTarget(actor, slug, entryId);
    if (!cache) throw missing();
    const bytes =
      asset === "beatmap.osz"
        ? await readCachedBeatmapPackage(
            cache.fileKey,
            cache.size,
            cache.sha256,
          )
        : await readReplayPlaybackAsset(entryId, cache.beatmapMd5, asset);
    if (
      (await staffPreviewTarget(actor, slug, entryId))?.fileKey !==
      cache.fileKey
    )
      throw missing();
    return bytes;
  }
  const row = await findMappoolReplay(actor, slug, entryId, replayId);
  if (row.summary.mode !== "osu")
    throw new HttpError(404, "Replay playback is available for osu!standard.");
  const bytes =
    (asset === "beatmap.osz" &&
      (await cachedBeatmapForReplay(entryId, row.summary.beatmapMd5))) ||
    (await readReplayPlaybackAsset(entryId, row.summary.beatmapMd5, asset));
  await assertReadCapability(actor, "view_replays", slug);
  return bytes;
}

export async function deleteMappoolReplay(
  actor: User,
  slug: string,
  entryId: string,
  replayId: string,
  input: unknown,
): Promise<ReplayDeleteReceipt> {
  await assertCapability(actor, "manage_replays", slug);
  validId(entryId);
  validId(replayId);
  const parsed = replayWriteCommand.safeParse(input);
  if (!parsed.success)
    throw new HttpError(
      400,
      "Confirm the current pool version before changing replays.",
    );
  const removed = await db().transaction(async (tx) => {
    await tx
      .select()
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    await tx.execute(sql`SELECT pg_advisory_xact_lock(18501)`);
    await assertCapability(actor, "manage_replays", slug, tx);
    await assertOperationalEdition(slug, tx);
    const { pool, entry } = await target(actor, slug, entryId, tx);
    const [row] = await tx
      .select()
      .from(mappoolReplays)
      .where(
        and(
          eq(mappoolReplays.id, replayId),
          eq(mappoolReplays.entryId, entryId),
        ),
      );
    if (!row) return { removed: false, version: pool.version }; // Idempotent retry of a committed deletion.
    if (pool.version !== parsed.data.expectedVersion)
      throw new HttpError(409, "This pool changed. Refresh before confirming.");
    await tx.delete(mappoolReplays).where(eq(mappoolReplays.id, replayId));
    await tx
      .update(mappools)
      .set({ version: pool.version + 1, updatedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    await tx.insert(mappoolEvents).values({
      editionSlug: slug,
      poolId: pool.id,
      actorId: actor.osuId,
      action: "replay_delete",
      before: { replay: row },
      after: { replayId, entryId, beatmapId: entry.beatmapId },
    });
    return { removed: true, version: pool.version + 1 };
  });
  if (removed.removed) await removeReplayFile(replayId).catch(() => {}); // Safe orphan, reclaimed by offline cleanup.
  return removed;
}

export async function setPreferredMappoolReplay(
  actor: User,
  slug: string,
  entryId: string,
  replayId: string,
  input: unknown,
): Promise<PreferredReplayReceipt> {
  assertUserWriteChannel();
  await assertCapability(actor, "manage_replays", slug);
  validId(entryId);
  validId(replayId);
  const parsed = preferredReplayWrite.request.safeParse(input);
  if (!parsed.success)
    throw new HttpError(
      400,
      "Confirm the current pool version before changing replays.",
    );
  const { preferred, expectedVersion } = parsed.data;
  return db().transaction(async (tx) => {
    await tx
      .select()
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    await assertCapability(actor, "manage_replays", slug, tx);
    await assertOperationalEdition(slug, tx);
    const { pool, entry } = await target(actor, slug, entryId, tx);
    const replays = await tx
      .select({
        id: mappoolReplays.id,
        preferred: mappoolReplays.preferred,
        summary: mappoolReplays.summary,
      })
      .from(mappoolReplays)
      .where(eq(mappoolReplays.entryId, entryId));
    const replay = replays.find(({ id }) => id === replayId);
    if (!replay) throw new HttpError(404, "Replay not found.");
    if (preferred && replay.summary.mode !== "osu")
      throw new HttpError(
        422,
        "Replay playback is available for osu!standard.",
      );
    const previousId = replays.find((row) => row.preferred)?.id ?? null;
    if (preferred === replay.preferred)
      return { preferredReplayId: previousId, version: pool.version };
    if (pool.version !== expectedVersion)
      throw new HttpError(409, "This pool changed. Refresh before confirming.");
    const preferredReplayId = preferred ? replayId : null;
    if (previousId && previousId !== preferredReplayId)
      await tx
        .update(mappoolReplays)
        .set({ preferred: false, publicPlayback: false })
        .where(eq(mappoolReplays.id, previousId));
    if (preferredReplayId)
      await tx
        .update(mappoolReplays)
        .set({ preferred: true })
        .where(eq(mappoolReplays.id, preferredReplayId));
    const version = pool.version + 1;
    await tx
      .update(mappools)
      .set({ version, updatedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    await tx.insert(mappoolEvents).values({
      editionSlug: slug,
      poolId: pool.id,
      actorId: actor.osuId,
      action: "replay_preference",
      before: { entryId, preferredReplayId: previousId },
      after: {
        entryId,
        beatmapId: entry.beatmapId,
        preferredReplayId,
      },
    });
    return { preferredReplayId, version };
  });
}
