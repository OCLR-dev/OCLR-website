"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import type { SeasonAppearance } from "@/lib/preferences";
import type { TeamLeaderboardRow } from "@/lib/ranking-snapshot-model";
import {
  seasonLabel,
  sortSeasonOptions,
  type SeasonFilterOption,
} from "@/lib/season-filter";
import { statRankPositions } from "@/lib/stat-rank-positions";
import {
  PlayerLeaderboardCards,
  type LeaderboardColumn,
} from "./player-leaderboard-cards";
import type { TeamRankCardData, TeamStatKey } from "./player-rank-card";
import { SeasonFilter } from "./season-filter";

const STAT_KEYS = [
  "mra",
  "wins",
  "losses",
  "appearances",
  "winRate",
  "mapsWon",
  "mapsLost",
  "mapWinRate",
  "averageAccuracy",
  "averageCombo",
] as const satisfies readonly (TeamStatKey | "mra")[];

/**
 * The cross-season board keeps every team row on the client so a season card
 * can narrow the list without another ranking read. Ranks and stat colours are
 * recomputed for the visible teams, matching the all-season order.
 */
export function TeamLeaderboardBoard({
  teams,
  appearances,
  ariaLabel,
}: {
  teams: TeamLeaderboardRow[];
  appearances: Record<string, SeasonAppearance | null>;
  ariaLabel?: string;
}) {
  const tr = useAppTranslations();
  const query = useSearchParams();
  const urlSeason = query?.get("season") ?? null;
  const validSeason = (slug: string | null) =>
    slug !== null && teams.some((team) => team.slug === slug);
  const [selected, setSelected] = useState<string | null>(
    validSeason(urlSeason) ? urlSeason : null,
  );
  const [previousSeason, setPreviousSeason] = useState(urlSeason);
  const options = useMemo(() => {
    const grouped = new Map<
      string,
      { slug: string; season: string; count: number }
    >();
    for (const team of teams) {
      const existing = grouped.get(team.slug);
      if (existing) existing.count += 1;
      else
        grouped.set(team.slug, {
          slug: team.slug,
          season: team.season,
          count: 1,
        });
    }
    return sortSeasonOptions(
      [...grouped.values()].map(({ slug, season, count }) => ({
        slug,
        label: seasonLabel(season),
        count,
        appearance: appearances[slug] ?? null,
      })),
    );
  }, [appearances, teams]);

  if (previousSeason !== urlSeason) {
    setPreviousSeason(urlSeason);
    setSelected(validSeason(urlSeason) ? urlSeason : null);
  }

  const select = (slug: string | null) => {
    if (slug === selected) return true;
    if (slug !== null && !validSeason(slug)) return false;
    setSelected(slug);
    window.history.pushState(
      null,
      "",
      slug
        ? `/ranking/team?season=${encodeURIComponent(slug)}`
        : "/ranking/team",
    );
    return true;
  };

  const choose = (
    event: MouseEvent<HTMLAnchorElement>,
    slug: string | null,
  ) => {
    if (event.defaultPrevented) return;
    if (
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    if (select(slug)) event.preventDefault();
  };

  const rows = useMemo(
    () => (selected ? teams.filter((team) => team.slug === selected) : teams),
    [selected, teams],
  );
  const cards = useMemo(() => {
    const ranked: TeamRankCardData[] = rows.map((team, index) => ({
      team,
      rank: index + 1,
      mraClass: team.mra === null ? "UN" : (team.classCategory ?? null),
      statPositions: {} as TeamRankCardData["statPositions"],
    }));
    for (const key of STAT_KEYS) {
      const positions = statRankPositions(
        ranked,
        (card) => card.rank,
        (card) => card.team[key],
      );
      for (const card of ranked)
        card.statPositions[key] = positions.get(card.rank) ?? null;
    }
    return ranked;
  }, [rows]);

  const columns: LeaderboardColumn[] = [
    { key: "player", label: tr("Team") },
    { key: "mra", label: tr("standout_mra") },
    { key: "placement", label: tr("Rank") },
    { key: "wins", label: tr("Wins") },
    { key: "losses", label: tr("Losses") },
    { key: "appearances", label: tr("Appearances") },
    { key: "winRate", label: tr("Win rate") },
    { key: "mapsWon", label: tr("Maps won") },
    { key: "mapsLost", label: tr("Maps lost") },
    { key: "mapWinRate", label: tr("Map win rate") },
    { key: "averageAccuracy", label: tr("Average accuracy") },
    { key: "averageCombo", label: tr("Average combo") },
  ];

  return (
    <>
      <SeasonFilter
        options={options}
        totalCount={teams.length}
        selected={selected}
        basePath="/ranking/team"
        countUnit="teams"
        onSelect={choose}
      />
      <PlayerLeaderboardCards
        players={cards}
        columns={columns}
        centerStatsFromType
        ariaLabel={ariaLabel ?? tr("Team leaderboard")}
      />
    </>
  );
}
