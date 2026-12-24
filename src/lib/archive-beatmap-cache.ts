import { createHash, randomUUID } from "node:crypto";
import { lstat, readdir, rename, unlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { indexBeatmapDifficulties } from "./beatmap-cache-archive";
import { HttpError } from "./http-error";
import { mediaDirectory, mediaRoot } from "./media-directory";
import { REPLAY_BEATMAP_MAX_BYTES } from "./replay-model";
import { readPrivatePlaybackFile } from "./replay-playback-storage";

const indexName = "index.json";
const indexLimit = 4 * 1024 * 1024;
const filenameSchema = z
  .string()
  .regex(/^[^/\\]+\.osz$/i)
  .refine((name) => !/\p{Cc}/u.test(name));
const packageSchema = z.object({
  file: filenameSchema,
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  md5: z.string().regex(/^[a-f0-9]{32}$/),
});
type ArchivePackage = z.infer<typeof packageSchema>;
const indexSchema = z.object({
  source: z.string(),
  maps: z.record(z.string().regex(/^[1-9]\d{0,9}$/), packageSchema),
});
type ArchiveIndex = z.infer<typeof indexSchema>;

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function atomicWrite(directory: string, name: string, bytes: Uint8Array) {
  const temp = join(directory, `${randomUUID()}.tmp`);
  try {
    await writeFile(temp, bytes, { flag: "wx", mode: 0o600, flush: true });
    await rename(temp, join(directory, name));
  } finally {
    await unlink(temp).catch(() => {});
  }
}

async function sourceDirectory() {
  const source = process.env.OCLR_ARCHIVE_OSZ_DIR;
  if (!source)
    throw new Error("Set OCLR_ARCHIVE_OSZ_DIR to the approved OSZ directory.");
  return mediaRoot(source, [process.cwd(), await mediaRoot()]);
}

/** Offline only. Do not scan the library or execute Python on a public request. */
export async function indexArchiveBeatmaps(dryRun = false) {
  const source = await sourceDirectory();
  const maps: ArchiveIndex["maps"] = {};
  const ambiguous = new Set<number>();
  const skipped: string[] = [];
  const files = (await readdir(source, { withFileTypes: true }))
    .filter((file) => file.isFile() && /\.osz$/i.test(file.name))
    .map((file) => file.name)
    .sort();
  for (const file of files) {
    if (!filenameSchema.safeParse(file).success) {
      skipped.push(file);
      continue;
    }
    try {
      const bytes = await readPrivatePlaybackFile(
        source,
        file,
        REPLAY_BEATMAP_MAX_BYTES,
      );
      const rows = await indexBeatmapDifficulties(bytes);
      if (!rows.length) skipped.push(file);
      const sha256 = digest(bytes);
      for (const { beatmapId, md5 } of rows) {
        if (ambiguous.has(beatmapId)) continue;
        const previous = maps[beatmapId];
        if (previous && previous.md5 !== md5) {
          ambiguous.add(beatmapId);
          delete maps[beatmapId];
        } else if (!previous) maps[beatmapId] = { file, sha256, md5 };
      }
    } catch (error) {
      if (!(error instanceof HttpError) || error.status !== 422) throw error;
      skipped.push(file);
    }
  }
  const index = indexSchema.parse({ source, maps });
  const bytes = Buffer.from(JSON.stringify(index));
  if (bytes.length > indexLimit)
    throw new Error("Archive OSZ index exceeds 4 MiB.");
  if (!dryRun)
    await atomicWrite(
      await mediaDirectory("archive-beatmaps"),
      indexName,
      bytes,
    );
  return {
    dryRun,
    files: files.length,
    indexed: Object.keys(maps).length,
    ambiguous: [...ambiguous],
    skipped,
  };
}

async function readIndex() {
  const source = process.env.OCLR_ARCHIVE_OSZ_DIR;
  if (!source) return;
  const directory = await mediaDirectory("archive-beatmaps", false);
  const bytes = await readPrivatePlaybackFile(directory, indexName, indexLimit);
  const index = indexSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  if (index.source === resolve(source)) return index.maps;
}

export async function archiveBeatmapIndex(): Promise<ArchiveIndex["maps"]> {
  try {
    return (await readIndex()) ?? {};
  } catch {
    // Missing or invalid optional media must not take down a historical page.
    return {};
  }
}

/** Offline media cleanup only. A missing index cannot authorize deletion. */
export async function cleanupArchiveBeatmaps(now = Date.now()) {
  const maps = await readIndex().catch((error) => {
    if (error instanceof HttpError && error.status === 404) return undefined;
    throw error;
  });
  if (!maps) return 0;
  const active = new Set(
    Object.values(maps).map((record) => record.sha256 + ".osz"),
  );
  const directory = await mediaDirectory("archive-beatmaps", false);
  let removed = 0;
  for (const name of await readdir(directory)) {
    if (
      active.has(name) ||
      !/^(?:[a-f0-9]{64}\.osz|[a-f0-9-]{36}\.tmp)$/.test(name)
    )
      continue;
    const path = join(directory, name);
    const stat = await lstat(path);
    if (stat.isFile() && now - stat.mtimeMs > 86400000) {
      await unlink(path);
      removed++;
    }
  }
  return removed;
}

const inFlight = new Map<string, Promise<Uint8Array<ArrayBuffer>>>();

async function loadPackage(record: ArchivePackage) {
  const directory = await mediaDirectory("archive-beatmaps", false);
  const name = `${record.sha256}.osz`;
  try {
    const cached = await readPrivatePlaybackFile(
      directory,
      name,
      REPLAY_BEATMAP_MAX_BYTES,
    );
    if (digest(cached) === record.sha256) return cached;
  } catch (error) {
    if (!(error instanceof HttpError) || ![404, 422].includes(error.status))
      throw error;
  }
  const bytes = await readPrivatePlaybackFile(
    await sourceDirectory(),
    record.file,
    REPLAY_BEATMAP_MAX_BYTES,
  );
  if (digest(bytes) !== record.sha256)
    throw new HttpError(
      409,
      "The archive package changed. Refresh the OSZ index.",
    );
  await atomicWrite(directory, name, bytes);
  return bytes;
}

export function cachedArchiveBeatmap(record: ArchivePackage) {
  const pending = inFlight.get(record.sha256);
  if (pending) return pending;
  if (inFlight.size >= 4)
    throw new HttpError(
      429,
      "Beatmap package processing is busy. Retry shortly.",
    );
  const task = loadPackage(record).finally(() =>
    inFlight.delete(record.sha256),
  );
  inFlight.set(record.sha256, task);
  return task;
}
