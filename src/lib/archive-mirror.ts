import { createHash } from "node:crypto";
import { readdir } from "node:fs/promises";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { indexBeatmapDifficulties } from "./beatmap-cache-archive";
import {
  cacheMirrorOptions,
  downloadBeatmapMirror,
} from "./beatmap-cache-mirror";
import {
  cleanupMirrorPackages,
  storeArchiveMirrorPackage,
} from "./beatmap-cache-storage";
import { HttpError } from "./http-error";
import { mediaDirectory, mediaRoot } from "./media-directory";
import { REPLAY_BEATMAP_MAX_BYTES } from "./replay-model";
import { readPrivatePlaybackFile } from "./replay-playback-storage";

// Private operator attestations, independent of tournament data and browser links.
// Approval must cover every file and every difficulty in the set. A supplied digest additionally pins one release.
const approval = z.strictObject({
  setId: z.int().positive().max(2147483647),
  sha256: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
  publicDomainAudio: z.literal(true),
  publicDistribution: z.literal(true),
});
export type ArchiveMirrorApproval = z.infer<typeof approval>;

async function readApprovals() {
  if (!process.env.OCLR_MEDIA_DIR) return;
  const bytes = await readPrivatePlaybackFile(
    await mediaRoot(),
    "archive-mirror-approvals.json",
    1024 * 1024,
  );
  const rows = z
    .array(approval)
    .parse(JSON.parse(new TextDecoder().decode(bytes)));
  const sets = new Map(rows.map((row) => [row.setId, row]));
  const pins = rows.flatMap((row) => row.sha256 ?? []);
  if (sets.size !== rows.length || new Set(pins).size !== pins.length)
    throw new Error("Duplicate archive mirror approval.");
  return sets;
}

export async function archiveMirrorApprovals() {
  try {
    return await readApprovals();
  } catch {
    // Missing or malformed optional approvals must never enable a download.
    return undefined;
  }
}

export async function cleanupArchiveMirrors(now = Date.now()) {
  const sets = await readApprovals().catch((error) => {
    if (error instanceof HttpError && error.status === 404) return;
    throw error;
  });
  if (!sets) return 0;
  return cleanupMirrorPackages(
    new Set(Array.from(sets.values(), archiveMirrorVersion)),
    now,
  );
}

export function archiveMirrorVersion(record: ArchiveMirrorApproval) {
  return record.sha256 ?? `set-${record.setId}`;
}

// One atomic rename publishes both the bytes and their first observed digest.
// Never choose between conflicting versions or silently adopt a changed file.
async function storedDigest(directory: string, record: ArchiveMirrorApproval) {
  if (record.sha256) return record.sha256;
  const prefix = archiveMirrorVersion(record) + "-";
  const names = await readdir(directory).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return [];
      throw error;
    },
  );
  const matches = names.filter(
    (name) =>
      name.startsWith(prefix) &&
      /^[a-f0-9]{64}\.osz$/.test(name.slice(prefix.length)),
  );
  if (matches.length > 1)
    throw new HttpError(409, "The mirror returned a different package.");
  return matches[0]?.slice(prefix.length, -4);
}

type Difficulty = { beatmapId: number; md5: string };
type Package = { bytes: Uint8Array<ArrayBuffer>; maps: Difficulty[] };
const inFlight = new Map<string, Promise<Package>>();
// Reuse validated difficulty metadata across requests. Bytes are always checked
// against the stored digest, including after a process restart or disk repair.
const verified = new Map<string, Difficulty[]>();

export function selectArchiveDifficulty(
  maps: Difficulty[],
  bid: number,
  expected?: string,
) {
  const matches = maps.filter((map) => map.beatmapId === bid);
  if (matches.length !== 1 || (expected && matches[0].md5 !== expected))
    throw new HttpError(
      409,
      "The package has no unique difficulty matching this map.",
    );
  return matches[0].md5;
}

function digest(bytes: Uint8Array) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function loadSet(
  record: ArchiveMirrorApproval,
  bid: number,
  expected: string | undefined,
  recheck: () => Promise<void>,
): Promise<Package> {
  const { setId } = record;
  const directory = await mediaDirectory("archive-mirrors", false);
  const saved = await storedDigest(directory, record);
  if (saved) {
    const filename = record.sha256
      ? saved + ".osz"
      : `set-${setId}-${saved}.osz`;
    const cached = await readPrivatePlaybackFile(
      directory,
      filename,
      REPLAY_BEATMAP_MAX_BYTES,
    ).catch((error) => {
      if (error instanceof HttpError && [404, 422].includes(error.status))
        return;
      throw error;
    });
    if (cached && digest(cached) === saved) {
      return { bytes: cached, maps: await inspect(cached, setId, saved) };
    }
  }

  // Only built-in set URLs. A historical download link is not a server grant.
  const [first, ...other] = cacheMirrorOptions(setId, null);
  if (!first) throw new HttpError(404, "The replay playback asset is missing.");
  await recheck();
  const bytes = await downloadBeatmapMirror(
    first.url,
    AbortSignal.timeout(60000),
    other.map((option) => option.url),
  );
  const sha256 = digest(bytes);
  if (saved && saved !== sha256)
    throw new HttpError(409, "The mirror returned a different package.");
  const maps = await inspect(bytes, setId, sha256);
  selectArchiveDifficulty(maps, bid, expected);
  await recheck();
  // The archive has its own quota. Do not hold a DB lock during mirror I/O.
  await db().transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(243100)`);
    // Another process may have finished the same set while we downloaded.
    const current = await storedDigest(directory, record);
    if (current && current !== sha256)
      throw new HttpError(409, "The mirror returned a different package.");
    await storeArchiveMirrorPackage(
      sha256,
      bytes,
      record.sha256 ? undefined : setId,
    );
  });
  return {
    bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
    maps,
  };
}

async function inspect(bytes: Uint8Array, setId: number, sha256: string) {
  const key = setId + "/" + sha256;
  const known = verified.get(key);
  if (known) return known;
  const maps = await indexBeatmapDifficulties(bytes, setId);
  if (verified.size >= 128) verified.delete(verified.keys().next().value!);
  verified.set(key, maps);
  return maps;
}

export async function archiveMirrorBeatmap(
  record: ArchiveMirrorApproval,
  bid: number,
  expected: string | undefined,
  recheck: () => Promise<void>,
) {
  const key = record.setId + "/" + archiveMirrorVersion(record);
  let pending = inFlight.get(key);
  if (!pending) {
    if (inFlight.size >= 2)
      throw new HttpError(
        429,
        "Beatmap package processing is busy. Retry shortly.",
      );
    pending = loadSet(record, bid, expected, recheck).finally(() =>
      inFlight.delete(key),
    );
    inFlight.set(key, pending);
  }
  const { bytes, maps } = await pending;
  return { bytes, md5: selectArchiveDifficulty(maps, bid, expected) };
}
