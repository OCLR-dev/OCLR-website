import { remoteMode } from "./data-source";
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

/** Worker projection. Fresh local reads bypass the page's React request cache. */
export async function projectPlayerDominanceGraph(
  edition?: string,
  strict = false,
  fresh = false,
): Promise<DominanceGraph> {
  const freshReads =
    fresh && !remoteMode() ? await import("./public-read-models") : null;
  const publicEditions = await (freshReads
    ? freshReads.publicTournamentListModel()
    : frontendTournaments());
  const selected = publicEditions.filter(
    (entry) => edition === undefined || entry.slug === edition,
  );
  if (edition !== undefined && !selected.length)
    throw new HttpError(404, "Tournament not found.");

  const editions: DominanceEdition[] = [];
  const seen = new Set<string>();
  // Nested saved reads may share a transaction: load resources serially.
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
      const directory = await (freshReads
        ? freshReads.publicPlayerDirectoryModel(entry.slug)
        : frontendPlayers(entry.slug));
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
      const plays = await (freshReads
        ? publicSeasonMapPlays(entry.slug, true)
        : publicSeasonMapPlays(entry.slug));
      if (plays === null) season.unavailable = true;
      else
        season.relationships = mapAllPlayerRelationships(plays, season.players);
    } catch (error) {
      // A worker must retry failed reads rather than persist a transient partial graph.
      if (strict) throw error;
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
      for (const row of relationships.teammates) rows.push(row);
      for (const row of relationships.opponents) rows.push(row);
    }
  const groups = [...rowsBySubject.values()];
  const rows = groups.flat();
  await enrichPlayerRelationshipPp(rows, groups, strict);
  const rankedPp = new Map<number, PlayerRelationshipIdentity>();
  const rank = (player: PlayerRelationshipIdentity) => {
    if (player.pp === null || !Number.isFinite(player.pp) || player.pp <= 0)
      return;
    const previous = rankedPp.get(player.osuId);
    if (
      !previous ||
      (previous.ppEstimated && !player.ppEstimated) ||
      (previous.ppEstimated === player.ppEstimated && player.pp > previous.pp!)
    )
      rankedPp.set(player.osuId, player);
  };
  for (const season of editions)
    for (const player of season.players) rank(player);
  for (const player of rows) rank(player);
  for (const season of editions)
    season.players = season.players.map((player) => {
      const ranked = rankedPp.get(player.osuId);
      return ranked
        ? { ...player, pp: ranked.pp, ppEstimated: ranked.ppEstimated }
        : player;
    });
  return buildPlayerDominanceGraph(editions);
}
