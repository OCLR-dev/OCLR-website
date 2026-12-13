import { seasonAppearanceFor } from "./player-timeline";
import type { TeamLeaderboardRow } from "./ranking-snapshot-model";
import {
  seasonLabel,
  seasonSlug,
  sortSeasonOptions,
  type SeasonFilterOption,
} from "./season-filter";

export type SeasonPlayers = Map<
  string,
  { season: string; players: Set<number> }
>;

/** Every rostered player per published team season. */
export function playerSeasonMembership(
  teams: readonly TeamLeaderboardRow[],
): SeasonPlayers {
  const seasons: SeasonPlayers = new Map();
  for (const team of teams) {
    let season = seasons.get(team.slug);
    if (!season) {
      season = { season: team.season, players: new Set() };
      seasons.set(team.slug, season);
    }
    for (const member of team.members) season.players.add(member.osuId);
  }
  return seasons;
}

export function playerSeasonOptions(
  seasons: SeasonPlayers,
): SeasonFilterOption[] {
  return sortSeasonOptions(
    [...seasons].map(([slug, { season, players }]) => ({
      slug,
      label: seasonLabel(season),
      count: players.size,
      appearance: seasonAppearanceFor(season),
    })),
  );
}

/** Beatmap rows belong to the season of their newest pooled appearance. */
export function beatmapSeasonOptions(
  rows: readonly { season: string | null }[],
): SeasonFilterOption[] {
  const seasons = new Map<string, { season: string; count: number }>();
  for (const row of rows) {
    const slug = seasonSlug(row.season);
    if (!slug || !row.season) continue;
    const existing = seasons.get(slug);
    if (existing) existing.count += 1;
    else seasons.set(slug, { season: row.season, count: 1 });
  }
  return sortSeasonOptions(
    [...seasons].map(([slug, { season, count }]) => ({
      slug,
      label: seasonLabel(season),
      count,
      appearance: seasonAppearanceFor(season),
    })),
  );
}
