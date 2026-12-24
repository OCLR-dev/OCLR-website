import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { editionState } from "@/db/schema";
import {
  archiveBeatmapIndex,
  cachedArchiveBeatmap,
} from "./archive-beatmap-cache";
import { remoteMode } from "./data-source";
import { editionSlugSchema } from "./editions";
import type { HistoricalArchive } from "./historical-archive";
import { HttpError } from "./http-error";
import { readPlaybackSkin } from "./replay-playback-storage";

type Preview = { assetsUrl: string; beatmapMd5: string };

type Maps = HistoricalArchive["pools"][number]["maps"];

function matchingMaps(
  maps: Maps,
  index: Awaited<ReturnType<typeof archiveBeatmapIndex>>,
) {
  const matches: typeof index = {};
  const conflicts = new Set<number>();
  for (const { beatmapId, difficultySnapshot: snapshot } of maps) {
    if (!beatmapId || !index[beatmapId] || conflicts.has(beatmapId)) continue;
    const record = index[beatmapId];
    if (
      snapshot &&
      (snapshot.beatmapId !== beatmapId ||
        snapshot.ruleset !== "osu" ||
        (snapshot.checksum && snapshot.checksum.toLowerCase() !== record.md5))
    ) {
      // A BID may occur in several stages. Never guess between versions.
      conflicts.add(beatmapId);
      delete matches[beatmapId];
    } else matches[beatmapId] = record;
  }
  return matches;
}

export async function archivePreviews(
  archive: HistoricalArchive,
): Promise<Record<number, Preview>> {
  if (remoteMode()) return {};
  const index = await archiveBeatmapIndex();
  if (!Object.keys(index).length) return {};
  const matches = matchingMaps(
    archive.pools.flatMap((pool) => pool.maps),
    index,
  );
  return Object.fromEntries(
    Object.entries(matches).map(([bid, { md5 }]) => [
      bid,
      {
        assetsUrl: `/api/tournaments/${encodeURIComponent(archive.editionSlug)}/mappools/archive-preview/${bid}/${md5}`,
        beatmapMd5: md5,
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
    !/^[a-f0-9]{32}$/.test(hash) ||
    (asset !== "beatmap.osz" && asset !== "skin.osk")
  )
    throw missing();

  async function authorize() {
    const index = await archiveBeatmapIndex();
    if (index[beatmapId]?.md5 !== hash) throw missing();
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
    if (!published || !matchingMaps(published.maps, index)[beatmapId])
      throw missing();
    return index[beatmapId];
  }

  const record = await authorize();
  const bytes =
    asset === "skin.osk"
      ? await readPlaybackSkin()
      : await cachedArchiveBeatmap(record);
  if ((await authorize()).sha256 !== record.sha256) throw missing();
  return bytes;
}
