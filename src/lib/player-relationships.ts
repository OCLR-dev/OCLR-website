import { db } from "@/db";
import { remoteMode } from "./data-source";
import { frontendPlayers } from "./frontend-data";
import { cachedDirectoryStatistics } from "./osu-profiles";
import { readDerivedPlayerPp } from "./player-best-scores";
import { publicSeasonMapPlays } from "./player-map-performance";
import {
  mapPlayerRelationships,
  type PlayerRelationshipEdition,
  type PlayerRelationshipIdentity,
} from "./player-relationships-model";
import type { PublishedPlayer } from "./players";

export * from "./player-relationships-model";

/**
 * Load each season's complete pair counts, ready for client-side season selection.
 * Only the edition-public directory and reviewed public map plays supply identity
 * and participation. Never fetch an external API or walk individual profiles.
 */
export async function playerRelationships(
  participation: readonly PublishedPlayer[],
): Promise<PlayerRelationshipEdition[]> {
  const osuId = participation[0]?.osuId;
  if (osuId === undefined) return [];
  const groups = new Map<string, string>();
  for (const player of participation)
    if (player.osuId === osuId)
      groups.set(player.editionSlug, player.editionName);

  // Saved reads can share a transaction connection: keep nested reads serial.
  const editions: PlayerRelationshipEdition[] = [];
  for (const [slug, name] of groups) {
    const base: PlayerRelationshipEdition = {
      editionSlug: slug,
      editionName: name,
      teammates: [],
      opponents: [],
      unavailable: false,
    };
    try {
      const plays = await publicSeasonMapPlays(slug);
      if (plays === null) {
        editions.push({ ...base, unavailable: true });
        continue;
      }
      if (!plays.length) {
        editions.push(base);
        continue;
      }
      const directory = await frontendPlayers(slug);
      const identities: PlayerRelationshipIdentity[] = directory.rows.map(
        (player) => ({
          osuId: player.osuId,
          username: player.username,
          pp: validPp(player.statistics.pp),
          ppEstimated: false,
        }),
      );
      editions.push({
        ...base,
        ...mapPlayerRelationships(plays, osuId, identities),
      });
    } catch {
      // A withdrawn edition or unavailable projection cannot leak partial rows.
      editions.push({ ...base, unavailable: true });
    }
  }

  await enrichPlayerRelationshipPp(
    editions.flatMap((edition) => [...edition.teammates, ...edition.opponents]),
  );
  return editions;
}

/** Mutates only already-public identities, with one saved-cache and one BP batch. */
export async function enrichPlayerRelationshipPp(
  rows: readonly PlayerRelationshipIdentity[],
  groups: readonly (readonly PlayerRelationshipIdentity[])[] = [rows],
  strict = false,
): Promise<void> {
  // Remote directories already provide all permitted pp. Saved BP estimates
  // have no public remote bulk resource, so never fall back to a local database.
  if (remoteMode() || !process.env.DATABASE_URL) return;
  const ids = [...new Set(rows.map((row) => row.osuId))];
  if (!ids.length) return;

  // Historical directories intentionally omit current pp. Read the same saved
  // directory cache once for already-public related UIDs, plus one BP batch.
  // Savepoints isolate optional cache failures from an enclosing read snapshot.
  const saved = await db()
    .transaction(() => cachedDirectoryStatistics(ids))
    .then((result) => result.statistics)
    .catch((error) => {
      if (strict) throw error;
      return new Map<number, { pp: number | null }>();
    });
  // Keep the published-pp fallback scoped to each subject's own seasons. A
  // global graph must not borrow another subject's unrelated historical pp.
  const officialGroups = groups.map((group) => {
    const officialById = new Map<number, number | null>();
    for (const row of group) {
      const current = validPp(saved.get(row.osuId)?.pp);
      const published = validPp(row.pp);
      const previous = officialById.get(row.osuId);
      officialById.set(
        row.osuId,
        (current ?? 0) > 0
          ? current
          : (published ?? 0) > 0
            ? published
            : (previous ?? current ?? published),
      );
    }
    return { group, officialById };
  });
  const missing = new Set<number>();
  for (const { officialById } of officialGroups)
    for (const [id, pp] of officialById) if ((pp ?? 0) <= 0) missing.add(id);
  const missingPpIds = ids.filter((id) => missing.has(id));
  const derived = missingPpIds.length
    ? await db()
        .transaction(() => readDerivedPlayerPp(missingPpIds))
        .catch((error) => {
          if (strict) throw error;
          return new Map<number, number | null>();
        })
    : new Map<number, number | null>();
  for (const { group, officialById } of officialGroups)
    for (const row of group) {
      const official = officialById.get(row.osuId) ?? null;
      const estimate = validPp(derived.get(row.osuId));
      const estimated = (official ?? 0) <= 0 && (estimate ?? 0) > 0;
      row.pp = estimated ? estimate : official;
      row.ppEstimated = estimated;
    }
}

function validPp(value: number | null | undefined): number | null {
  return value != null && Number.isFinite(value) && value >= 0 ? value : null;
}
