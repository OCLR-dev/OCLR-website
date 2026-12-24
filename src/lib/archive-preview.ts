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
} from "./archive-mirror";
import { remoteMode } from "./data-source";
import { editionSlugSchema } from "./editions";
import type { HistoricalArchive } from "./historical-archive";
import { HttpError } from "./http-error";
import { readPlaybackSkin } from "./replay-playback-storage";

type Preview = { assetsUrl: string; beatmapMd5: string | null };
type Maps = HistoricalArchive["pools"][number]["maps"];
type Local = Awaited<ReturnType<typeof archiveBeatmapIndex>>[string];
type Target =
  | { local: Local; mirror?: never; checksum: string }
  | { local?: never; mirror: ArchiveMirrorApproval; checksum?: string };

async function targets(edition: string, maps: Maps) {
  const [index, sets] = await Promise.all([
    archiveBeatmapIndex(),
    archiveMirrorApprovals(),
  ]);
  const matches = new Map<number, Target>();
  // A BID may appear in several stages. Resolve all known identities together.
  for (const [bid, entries] of Map.groupBy(maps, (map) => map.beatmapId)) {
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
      matches.set(bid, { local, checksum: local.md5 });
      continue;
    }
    if (!sets?.size) continue;
    const ids = new Set(
      entries.flatMap((map) => archiveBeatmapSetId(edition, map) ?? []),
    );
    const [setId] = ids;
    const mirror = ids.size === 1 && sets.get(setId);
    if (mirror) matches.set(bid, { mirror, checksum });
  }
  return matches;
}

function version(target: Target) {
  return target.local ? target.local.md5 : target.mirror.sha256;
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
    !/^(?:[a-f0-9]{32}){1,2}$/.test(hash) ||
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
      current.checksum !== record.checksum ||
      current.local?.sha256 !== record.local?.sha256 ||
      current.mirror?.setId !== record.mirror?.setId
    )
      throw missing();
  }
  const result =
    asset === "skin.osk"
      ? { bytes: await readPlaybackSkin(), md5: undefined }
      : record.local
        ? {
            bytes: await cachedArchiveBeatmap(record.local),
            md5: record.local.md5,
          }
        : await archiveMirrorBeatmap(
            record.mirror,
            Number(beatmapId),
            record.checksum,
            recheck,
          );
  await recheck();
  return result;
}
