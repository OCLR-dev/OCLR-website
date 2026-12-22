import { sealedSeasonSlugs } from "./archive-guard";
import { db, readOnlyData } from "@/db";
import { getPublicEditions } from "./content";
import { historicalPlayerDirectorySeason } from "./historical-player-directory";
import { publicPlayersForEditions } from "./players";

/** Read only released historical directories and public operational identities. */
export async function historicalDirectoryPlayerIds() {
  return readOnlyData(async () => {
    const editions = await getPublicEditions();
    const sealed = await sealedSeasonSlugs(db());
    const { rows } = await publicPlayersForEditions(
      { q: "", edition: "", page: 1 },
      editions.filter(
        ({ slug }) => sealed.has(slug) && !slug.startsWith("dev-"),
      ),
    );
    const ids = new Set(
      editions
        .filter(({ slug }) => historicalPlayerDirectorySeason(slug))
        .flatMap(
          ({ archive }) => archive?.players.map(({ osuId }) => osuId) ?? [],
        ),
    );
    for (const { osuId } of rows) ids.add(osuId);
    return [...ids].sort((a, b) => a - b);
  });
}
/**
 * Every UID released by the public directory or a published archive. Used by
 * background caches that need the full public population, not one page.
 */
export async function publicPlayerIds() {
  const { currentIds, historicalIds } = await publicPlayerIdGroups();
  return [...currentIds, ...historicalIds].sort((a, b) => a - b);
}

export async function publicPlayerIdGroups() {
  return readOnlyData(async () => {
    const editions = (await getPublicEditions()).filter(
      (edition) => !edition.slug.startsWith("dev-"),
    );
    const { rows } = await publicPlayersForEditions(
      { q: "", edition: "", page: 1 },
      editions,
    );
    const sealed = await sealedSeasonSlugs(db());
    const currentEditions = new Set(
      editions
        .filter(({ archive, slug }) => !archive && !sealed.has(slug))
        .map(({ slug }) => slug),
    );
    const currentIds = new Set<number>();
    const historicalIds = new Set<number>();
    for (const { osuId, editionSlug } of rows) {
      const ids = currentEditions.has(editionSlug) ? currentIds : historicalIds;
      ids.add(osuId);
    }
    for (const { archive } of editions) {
      for (const { osuId } of archive?.players ?? []) historicalIds.add(osuId);
      for (const replacement of archive?.rosterReplacements ?? []) {
        for (const player of replacement.people) {
          if (player.osuId !== null) historicalIds.add(player.osuId);
        }
      }
    }
    const validId = (id: number) => Number.isSafeInteger(id) && id > 0;
    return {
      currentIds: [...currentIds].filter(validId).sort((a, b) => a - b),
      historicalIds: [...historicalIds]
        .filter((id) => validId(id) && !currentIds.has(id))
        .sort((a, b) => a - b),
    };
  });
}
