import { publicArchiveStatistics } from "./archive-statistics-reads";
import { projectBeatmapLeaderboard } from "./beatmap-leaderboard";
import { getPublicEdition } from "./content";
import { projectCareerLeaderboard } from "./player-career";
import { decoratePlayerLeaderboard } from "./player-leaderboard";
import { projectPlayerLeaderboard } from "./player-leaderboard-projector";
import type { PlayerLeaderboard } from "./player-leaderboard-model";
import type {
  BeatmapLeaderboard,
  CareerLeaderboard,
} from "./ranking-snapshot-model";

const emptyPerformance = (): PlayerLeaderboard => ({
  players: [],
  editions: 0,
  unavailableEditions: 0,
  maps: 0,
  skippedMaps: 0,
  art: new Map(),
  state: "pending",
  calculatedAt: null,
});

/**
 * One published edition is a complete calculation window: the same projectors
 * that build the saved leaderboards run again with only that edition's public
 * statistics. This keeps season views season-scoped without a saved snapshot
 * per season and works through the public remote reads as well.
 */
export async function seasonPlayerLeaderboard(
  slug: string,
): Promise<PlayerLeaderboard> {
  const edition = await getPublicEdition(slug);
  if (!edition) return emptyPerformance();
  const core = await projectPlayerLeaderboard(
    [edition],
    publicArchiveStatistics,
    false,
  );
  const decorated = await decoratePlayerLeaderboard(core);
  return {
    ...decorated,
    art: new Map(
      Object.entries(decorated.art).map(([id, art]) => [Number(id), art]),
    ),
    state: "ready",
    calculatedAt: null,
  };
}

export async function seasonCareerLeaderboard(
  slug: string,
): Promise<CareerLeaderboard> {
  const edition = await getPublicEdition(slug);
  if (!edition)
    return {
      players: [],
      editions: 0,
      unavailableEditions: [],
      state: "pending",
      calculatedAt: null,
    };
  const performance = await seasonPlayerLeaderboard(slug);
  const byOsuId = new Map(
    performance.players.map((player) => [player.osuId, player]),
  );
  const snapshot = await projectCareerLeaderboard(
    [edition],
    performance.players.map((player) => player.osuId),
    publicArchiveStatistics,
  );
  return {
    ...snapshot,
    players: snapshot.players.map(({ osuId, career }) => {
      const player = byOsuId.get(osuId);
      const art = performance.art.get(osuId);
      return {
        osuId,
        career,
        username: player?.username ?? "",
        pp: player?.pp ?? null,
        classification: player?.classification ?? null,
        avatarUrl: art?.avatarUrl ?? null,
        coverUrl: art?.coverUrl ?? null,
      };
    }),
    state: "ready",
    calculatedAt: null,
  };
}

export async function seasonBeatmapLeaderboard(
  slug: string,
): Promise<BeatmapLeaderboard> {
  const edition = await getPublicEdition(slug);
  if (!edition)
    return {
      maps: [],
      editions: 0,
      unavailableEditions: [],
      state: "pending",
      calculatedAt: null,
    };
  const snapshot = await projectBeatmapLeaderboard(
    [edition],
    publicArchiveStatistics,
  );
  return { ...snapshot, state: "ready", calculatedAt: null };
}
