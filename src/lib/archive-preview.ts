import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { editionState } from "@/db/schema";
import {
  archiveBeatmapIndex,
  cachedArchiveBeatmap,
} from "./archive-beatmap-cache";
import { archiveBeatmapSetId } from "./archive-map-metadata";
import {
  type ArchiveMirrorApproval,
  archiveMirrorApprovals,
  archiveMirrorBeatmap,
  archiveMirrorVersion,
} from "./archive-mirror";
import { readCachedBeatmapPackage } from "./beatmap-cache-storage";
import { publicBeatmapCaches } from "./public-mappool-replays";
import { remoteMode } from "./data-source";
import { editionSlugSchema } from "./editions";
import type { HistoricalArchive } from "./historical-archive";
import { HttpError } from "./http-error";
import { readPlaybackSkin } from "./replay-playback-storage";

type Preview = { assetsUrl: string; beatmapMd5: string | null };
type Maps = HistoricalArchive["pools"][number]["maps"];
type Local = Awaited<ReturnType<typeof archiveBeatmapIndex>>[string];
type Shared = Awaited<ReturnType<typeof publicBeatmapCaches>>[number];
type Target =
  | { kind: "local"; source: Local; checksum: string }
  | { kind: "shared"; source: Shared; checksum: string }
  | { kind: "mirror"; source: ArchiveMirrorApproval; checksum?: string };

async function targets(edition: string, maps: Maps) {
  const grouped = Map.groupBy(maps, (map) => map.beatmapId);
  const bids = Array.from(grouped.keys()).filter((bid) => bid !== null);
  const [index, sets, shared] = await Promise.all([
    archiveBeatmapIndex(),
    archiveMirrorApprovals(),
    publicBeatmapCaches(bids),
  ]);
  const byBid = Map.groupBy(shared, (row) => row.bid);
  const matches = new Map<number, Target>();
  // A BID may appear in several stages. Resolve all known identities together.
  for (const [bid, entries] of grouped) {
    if (!bid) continue;
    const snapshots = entries.flatMap((map) => map.difficultySnapshot ?? []);
    if (
      snapshots.some(
        (snapshot) => snapshot.beatmapId !== bid || snapshot.ruleset !== "osu",
      )
    )
      continue;
    const checksums = new Set(
      snapshots.flatMap((snapshot) => snapshot.checksum?.toLowerCase() ?? []),
    );
    if (checksums.size > 1) continue;
    const [checksum] = checksums;
    const local = index[bid];
    if (local && (!checksum || checksum === local.md5)) {
      matches.set(bid, { kind: "local", source: local, checksum: local.md5 });
      continue;
    }
    if (!sets?.size && !byBid.has(bid)) continue;
    const ids = new Set(
      entries.flatMap((map) => archiveBeatmapSetId(edition, map) ?? []),
    );
    const [setId] = ids;
    if (ids.size > 1) continue;
    const candidates = byBid
      .get(bid)
      ?.filter(
        (row) =>
          (!checksum || row.md5 === checksum) &&
          (!setId || row.setId === setId),
      );
    // Without an archived checksum, do not guess between distinct versions.
    if (
      candidates?.length &&
      new Set(candidates.map((row) => row.md5)).size === 1
    ) {
      const [source] = candidates;
      matches.set(bid, { kind: "shared", source, checksum: source.md5 });
      continue;
    }
    const mirror = setId && sets?.get(setId);
    if (mirror) matches.set(bid, { kind: "mirror", source: mirror, checksum });
  }
  return matches;
}

function version(target: Target) {
  switch (target.kind) {
    case "local":
      return target.source.md5;
    case "shared":
      return "cache-" + target.source.sha256;
    case "mirror":
      return archiveMirrorVersion(target.source);
  }
}

export async function archivePreviews(
  archive: HistoricalArchive,
): Promise<Record<number, Preview>> {
  if (remoteMode()) return {};
  const matches = await targets(
    archive.editionSlug,
    archive.pools.flatMap((pool) => pool.maps),
  );
  return Object.fromEntries(
    Array.from(matches, ([bid, target]) => [
      bid,
      {
        assetsUrl: `/api/tournaments/${encodeURIComponent(archive.editionSlug)}/mappools/archive-preview/${bid}/${version(target)}`,
        beatmapMd5: target.checksum ?? null,
      },
    ]),
  );
}

export async function loadArchivePreview({
  edition,
  beatmapId,
  hash,
  asset,
}: {
  edition: string;
  beatmapId: string;
  hash: string;
  asset: string;
}) {
  const missing = () =>
    new HttpError(404, "The replay playback asset is missing.");
  if (
    remoteMode() ||
    !editionSlugSchema.safeParse(edition).success ||
    !/^[1-9]\d{0,9}$/.test(beatmapId) ||
    !/^(?:[a-f0-9]{32}|(?:cache-)?[a-f0-9]{64}|set-[1-9]\d{0,9})$/.test(hash) ||
    (asset !== "beatmap.osz" && asset !== "skin.osk")
  )
    throw missing();

  async function authorize() {
    // Query the authoritative saved archive on both sides of file I/O.
    // Only return matching pool entries, even for seasons with large match logs.
    const configuration = editionState.configuration;
    const [published] = await db()
      .select({
        maps: sql<Maps>`jsonb_path_query_array(
          ${configuration}, '$.archive.pools[*].maps[*] ? (@.beatmapId == $bid)',
          jsonb_build_object('bid', ${Number(beatmapId)}::bigint)
        )`,
      })
      .from(editionState)
      .where(
        and(
          eq(editionState.slug, edition),
          sql`${configuration}->>'published' = 'true'`,
          sql`${configuration} #>> '{archive,editionSlug}' = ${edition}`,
        ),
      );
    const target =
      published &&
      (await targets(edition, published.maps)).get(Number(beatmapId));
    if (!target || version(target) !== hash) throw missing();
    return target;
  }

  const record = await authorize();
  async function recheck() {
    const current = await authorize();
    if (
      current.kind !== record.kind ||
      current.checksum !== record.checksum ||
      current.source.sha256 !== record.source.sha256 ||
      (current.kind === "shared" &&
        record.kind === "shared" &&
        current.source.fileKey !== record.source.fileKey) ||
      (current.kind === "mirror" &&
        record.kind === "mirror" &&
        current.source.setId !== record.source.setId)
    )
      throw missing();
  }

  async function readAsset() {
    if (asset === "skin.osk")
      return { bytes: await readPlaybackSkin(), md5: undefined };
    switch (record.kind) {
      case "local":
        return {
          bytes: await cachedArchiveBeatmap(record.source),
          md5: record.checksum,
        };
      case "shared": {
        const { fileKey, size, sha256 } = record.source;
        return {
          bytes: await readCachedBeatmapPackage(fileKey, size, sha256),
          md5: record.checksum,
        };
      }
      case "mirror":
        return archiveMirrorBeatmap(
          record.source,
          Number(beatmapId),
          record.checksum,
          recheck,
        );
    }
  }
  const result = await readAsset();
  await recheck();
  return result;
}
