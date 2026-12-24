import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { editionState } from "@/db/schema";
import { archiveBeatmapSetId } from "./archive-map-metadata";
import type { HistoricalArchive } from "./historical-archive";

type Maps = HistoricalArchive["pools"][number]["maps"];
export type ArchiveReader = Pick<ReturnType<typeof db>, "select">;

export async function publishedArchiveMaps(
  edition: string,
  bid: number,
  reader: ArchiveReader = db(),
) {
  // Query the authoritative saved archive on both sides of file I/O.
  // Only return matching pool entries, even for seasons with large match logs.
  const configuration = editionState.configuration;
  const [published] = await reader
    .select({
      maps: sql<Maps>`jsonb_path_query_array(
          ${configuration}, '$.archive.pools[*].maps[*] ? (@.beatmapId == $bid)',
          jsonb_build_object('bid', ${bid}::bigint)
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
  return published?.maps ?? [];
}

// Resolve the same BID across all stages before choosing a package.
export function archiveMapIdentity(
  edition: string,
  bid: number,
  entries: Maps,
) {
  if (!entries.length) return;
  const snapshots = entries.flatMap((map) => map.difficultySnapshot ?? []);
  if (
    snapshots.some(
      (snapshot) => snapshot.beatmapId !== bid || snapshot.ruleset !== "osu",
    )
  )
    return;
  const checksums = new Set(
    snapshots.flatMap((snapshot) => snapshot.checksum?.toLowerCase() ?? []),
  );
  if (checksums.size > 1) return;
  const [checksum] = checksums;
  const ids = new Set(
    entries.flatMap((map) => archiveBeatmapSetId(edition, map) ?? []),
  );
  const [setId] = ids;
  if (ids.size > 1) return;
  return { checksum, setId };
}
