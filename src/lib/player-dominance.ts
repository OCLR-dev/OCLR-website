import { frontendPlayers, frontendTournaments } from "./frontend-data";
import { HttpError } from "./http-error";
import {
  buildPlayerDominanceGraph,
  type DominanceEdition,
  type DominanceGraph,
} from "./player-dominance-model";
import { publicSeasonMapPlays } from "./player-map-performance";
import { enrichPlayerRelationshipPp } from "./player-relationships";
import {
  mapAllPlayerRelationships,
  type PlayerRelationshipIdentity,
} from "./player-relationships-model";

export * from "./player-dominance-model";

/** Public playing population; no profile walk, external provider or business write. */
export async function playerDominanceGraph(
  edition?: string,
): Promise<DominanceGraph> {
  const publicEditions = await frontendTournaments();
  const selected = publicEditions.filter(
    (entry) => edition === undefined || entry.slug === edition,
  );
  if (edition !== undefined && !selected.length)
    throw new HttpError(404, "Tournament not found.");

  const editions: DominanceEdition[] = [];
  const seen = new Set<string>();
  // Nested saved reads may share a transaction: load seasons and resources serially.
  for (const entry of selected) {
    if (seen.has(entry.slug)) continue;
    seen.add(entry.slug);
    const season: DominanceEdition = {
      editionSlug: entry.slug,
      editionName: entry.name,
      players: [],
      relationships: new Map(),
      unavailable: false,
    };
    try {
      const directory = await frontendPlayers(entry.slug);
      // Coaches are not part of this season's playing roster.
      season.players = directory.rows
        .filter(
          (player) =>
            player.participation !== "coach" && player.role !== "coach",
        )
        .map((player) => ({
          osuId: player.osuId,
          username: player.username,
          pp:
            player.statistics.pp !== null &&
            Number.isFinite(player.statistics.pp) &&
            player.statistics.pp >= 0
              ? player.statistics.pp
              : null,
          ppEstimated: false,
        }));
      const plays = await publicSeasonMapPlays(entry.slug);
      if (plays === null) season.unavailable = true;
      else
        season.relationships = mapAllPlayerRelationships(plays, season.players);
    } catch {
      // Retain only identities already released by a successful public directory.
      // Never produce edges from partial or unavailable map data.
      season.unavailable = true;
      season.relationships = new Map();
    }
    editions.push(season);
  }

  const rowsBySubject = new Map<number, PlayerRelationshipIdentity[]>();
  for (const season of editions)
    for (const [id, relationships] of season.relationships) {
      let rows = rowsBySubject.get(id);
      if (!rows) rowsBySubject.set(id, (rows = []));
      rows.push(...relationships.teammates, ...relationships.opponents);
    }
  const groups = [...rowsBySubject.values()];
  // Same cache and BP rules as the individual rankings, batched across subjects.
  await enrichPlayerRelationshipPp(groups.flat(), groups);
  // Make the same saved/estimated pp available to faction-core ranking.
  const rankedPp = new Map<number, PlayerRelationshipIdentity>();
  for (const player of [
    ...editions.flatMap((season) => season.players),
    ...groups.flat(),
  ]) {
    if (player.pp === null || !Number.isFinite(player.pp) || player.pp <= 0)
      continue;
    const previous = rankedPp.get(player.osuId);
    if (
      !previous ||
      (previous.ppEstimated && !player.ppEstimated) ||
      (previous.ppEstimated === player.ppEstimated && player.pp > previous.pp!)
    )
      rankedPp.set(player.osuId, player);
  }
  for (const season of editions)
    season.players = season.players.map((player) => {
      const ranked = rankedPp.get(player.osuId);
      return ranked
        ? { ...player, pp: ranked.pp, ppEstimated: ranked.ppEstimated }
        : player;
    });
  return buildPlayerDominanceGraph(editions);
}
