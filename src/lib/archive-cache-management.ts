import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  archiveBeatmapCache as cache,
  editionEvents,
  editionState,
} from "@/db/schema";
import {
  archiveMapIdentity,
  publishedArchiveMaps,
  type ArchiveReader,
} from "./archive-cache-target";
import {
  archiveMirrorApprovals,
  selectArchiveDifficulty,
} from "./archive-mirror";
import type { User } from "./auth/sessions";
import { assertCapability, assertUserWriteChannel } from "./auth/staff";
import { indexBeatmapDifficulties } from "./beatmap-cache-archive";
import {
  archiveBeatmapCacheWrite,
  type BeatmapCacheCommand,
  type BeatmapCacheStatus,
} from "./beatmap-cache-contract";
import {
  cacheMirrorOptions,
  downloadBeatmapMirror,
} from "./beatmap-cache-mirror";
import {
  removeCachedBeatmapPackage,
  storeBeatmapPackage,
} from "./beatmap-cache-storage";
import { editionSlugSchema } from "./editions";
import { HttpError } from "./http-error";

async function target(
  actor: User,
  slug: string,
  id: string,
  reader: ArchiveReader = db(),
) {
  assertUserWriteChannel();
  await assertCapability(actor, "manage_mappools", slug, reader);
  if (
    !editionSlugSchema.safeParse(slug).success ||
    !archiveBeatmapCacheWrite.parameters.beatmapId.safeParse(id).success
  )
    throw new HttpError(404, "Replay target not found.");
  const bid = Number(id);
  const identity = archiveMapIdentity(
    slug,
    bid,
    await publishedArchiveMaps(slug, bid, reader),
  );
  if (!identity) throw new HttpError(404, "Replay target not found.");
  const [row] = await reader
    .select()
    .from(cache)
    .where(and(eq(cache.editionSlug, slug), eq(cache.beatmapId, bid)));
  const approval = identity.setId
    ? (await archiveMirrorApprovals())?.get(identity.setId)
    : undefined;
  const mirrors = approval
    ? cacheMirrorOptions(approval.setId, null).sort(
        (a, b) => Number(b.id === "catboy") - Number(a.id === "catboy"),
      )
    : [];
  return {
    ...identity,
    bid,
    approval,
    mirrors,
    version: row?.version ?? 0,
    package: row?.package ?? null,
  };
}
type Target = Awaited<ReturnType<typeof target>>;

function status(entry: Target): BeatmapCacheStatus {
  const saved = entry.package;
  return {
    version: entry.version,
    mirrors: entry.mirrors.map(({ id, name }) => ({ id, name })),
    package: saved
      ? { source: saved.source, cachedAt: saved.cachedAt, size: saved.size }
      : null,
  };
}

export async function archiveBeatmapCacheStatus(
  actor: User,
  slug: string,
  id: string,
) {
  return status(await target(actor, slug, id));
}

function checkVersion(expected: number, entry: Target, signal: AbortSignal) {
  if (signal.aborted)
    throw new HttpError(504, "The beatmap package operation was interrupted.");
  if (expected !== entry.version)
    throw new HttpError(409, "This pool changed. Refresh before confirming.");
}

async function prepare(
  entry: Target,
  command: BeatmapCacheCommand,
  signal: AbortSignal,
) {
  if (command.action === "remove") return;
  let bytes: Buffer;
  if (command.action === "sync") {
    const mirror = entry.mirrors.find((option) => option.id === command.mirror);
    if (!mirror || !entry.approval)
      throw new HttpError(
        409,
        "This direct beatmap mirror is no longer available.",
      );
    bytes = await downloadBeatmapMirror(mirror.url, signal);
  } else {
    if (!/\.osz$/i.test(command.file.name))
      throw new HttpError(422, "Choose an .osz beatmap package.");
    bytes = Buffer.from(await command.file.arrayBuffer());
  }
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (
    command.action === "sync" &&
    entry.approval?.sha256 &&
    entry.approval.sha256 !== sha256
  )
    throw new HttpError(409, "The mirror returned a different package.");
  const maps = await indexBeatmapDifficulties(bytes, entry.setId);
  const md5 = selectArchiveDifficulty(maps, entry.bid, entry.checksum);
  const record: NonNullable<Target["package"]> = {
    fileKey: randomUUID(),
    size: bytes.length,
    source: command.action === "sync" ? "mirror" : "upload",
    md5,
    sha256,
    setId: entry.setId,
    cachedAt: new Date().toISOString(),
  };
  return { bytes, record };
}

let processing = 0;
export async function changeArchiveBeatmapCache(
  actor: User,
  slug: string,
  id: string,
  readCommand: () => Promise<BeatmapCacheCommand>,
  signal: AbortSignal,
) {
  const before = await target(actor, slug, id);
  if (processing >= 2)
    throw new HttpError(
      429,
      "Beatmap package processing is busy. Retry shortly.",
    );
  processing++;
  try {
    const command = await readCommand();
    checkVersion(command.expectedVersion, before, signal);
    const prepared = await prepare(before, command, signal);
    const result = await db().transaction(async (tx) => {
      // Serialize even the first write, without holding a lock during download.
      await tx
        .select({ slug: editionState.slug })
        .from(editionState)
        .where(eq(editionState.slug, slug))
        .for("update");
      if (prepared) await tx.execute(sql`SELECT pg_advisory_xact_lock(122400)`);
      const current = await target(actor, slug, id, tx);
      checkVersion(command.expectedVersion, current, signal);
      if (
        current.setId !== before.setId ||
        current.checksum !== before.checksum
      )
        throw new HttpError(
          409,
          "This pool changed. Refresh before confirming.",
        );
      if (
        command.action === "sync" &&
        (!current.approval ||
          current.approval.sha256 !== before.approval?.sha256)
      )
        throw new HttpError(
          409,
          "This direct beatmap mirror is no longer available.",
        );
      if (!prepared && !current.package) return status(current);
      if (prepared)
        await storeBeatmapPackage(prepared.record.fileKey, prepared.bytes);
      checkVersion(command.expectedVersion, current, signal);
      const update = {
        version: current.version + 1,
        package: prepared?.record ?? null,
      };
      await tx
        .insert(cache)
        .values({ editionSlug: slug, beatmapId: current.bid, ...update })
        .onConflictDoUpdate({
          target: [cache.editionSlug, cache.beatmapId],
          set: update,
        });
      await tx
        .insert(editionEvents)
        .values({
          editionSlug: slug,
          actorId: actor.osuId,
          kind: "archive_beatmap_cache",
          detail: {
            beatmapId: current.bid,
            action: command.action,
            mirror: command.action === "sync" ? command.mirror : undefined,
            version: update.version,
            before: current.package?.sha256,
            after: update.package?.sha256,
          },
        });
      return status({ ...current, ...update });
    });
    if (before.package)
      await removeCachedBeatmapPackage(before.package.fileKey).catch(() => {});
    return result;
  } finally {
    processing--;
  }
}
