import { readOnlyData } from "@/db";
import { getPublicEditions } from "./content";
import { historicalPlayerDirectorySeason } from "./historical-player-directory";

/** IDs released in the official S1–S10 historical player directories. */
export async function historicalDirectoryPlayerIds() {
  const editions = await getPublicEditions();
  return [
    ...new Set(
      editions
        .filter(({ slug }) => historicalPlayerDirectorySeason(slug))
        .flatMap(
          ({ archive }) => archive?.players.map(({ osuId }) => osuId) ?? [],
        ),
    ),
  ].sort((a, b) => a - b);
}
import { publicPlayersForEditions } from "./players";

/**
 * Every UID released by the public directory or a published archive. Used by
 * background caches that need the full public population, not one page.
 */
export async function publicPlayerIds() {
  return readOnlyData(async () => {
    const editions = (await getPublicEditions()).filter(
      (edition) => !edition.slug.startsWith("dev-"),
    );
    const { rows } = await publicPlayersForEditions(
      { q: "", edition: "", page: 1 },
      editions,
    );
    const ids = new Set(rows.map((player) => player.osuId));
    for (const { archive } of editions) {
      for (const player of archive?.players ?? []) ids.add(player.osuId);
      for (const replacement of archive?.rosterReplacements ?? []) {
        for (const player of replacement.people) {
          if (player.osuId !== null) ids.add(player.osuId);
        }
      }
    }
    return [...ids]
      .filter((id) => Number.isSafeInteger(id) && id > 0)
      .sort((a, b) => a - b);
  });
}
