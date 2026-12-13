"use client";

import { useMemo, useState, type MouseEvent } from "react";
import { useSearchParams } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import type { SeasonAppearance } from "@/lib/preferences";
import type { TeamLeaderboardRow } from "@/lib/ranking-snapshot-model";
import { seasonArtworkPair } from "@/lib/season-artwork";
import { statRankPositions } from "@/lib/stat-rank-positions";
import {
  PlayerLeaderboardCards,
  type LeaderboardColumn,
} from "./player-leaderboard-cards";
import type { TeamRankCardData, TeamStatKey } from "./player-rank-card";
import { SeasonArtworkBackdrop } from "./season-artwork-backdrop";
import styles from "./team-leaderboard-board.module.css";

// Include the backdrop's 8px overscan on each side of the 170px × 80px card.
const cardArtworkBox = { width: 186, height: 96 };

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

function seasonNumber(season: string) {
  const match = /(\d+)/.exec(season);
  return match ? Number(match[1]) : null;
}

/** Use the same short "S10" label the player profile gives its season cards. */
function seasonLabel(season: string) {
  const match = /^(?:S|Season\s*)?0*(\d+)$/i.exec(season.trim());
  return match ? `S${Number(match[1])}` : season.trim() || "—";
}

function TeamSeasonFilter({
  teams,
  appearances,
  selected,
  onSeasonLink,
}: {
  teams: TeamLeaderboardRow[];
  appearances: Record<string, SeasonAppearance | null>;
  selected: string | null;
  onSeasonLink: (
    event: MouseEvent<HTMLAnchorElement>,
    slug: string | null,
  ) => void;
}) {
  const tr = useAppTranslations();
  const seasons = useMemo(() => {
    const grouped = new Map<
      string,
      { slug: string; label: string; count: number; order: number | null }
    >();
    for (const team of teams) {
      const existing = grouped.get(team.slug);
      if (existing) existing.count += 1;
      else
        grouped.set(team.slug, {
          slug: team.slug,
          label: seasonLabel(team.season),
          count: 1,
          order: seasonNumber(team.season),
        });
    }
    return [...grouped.values()].sort(
      (left, right) =>
        (right.order ?? -1) - (left.order ?? -1) ||
        left.slug.localeCompare(right.slug, "en"),
    );
  }, [teams]);
  if (seasons.length < 2) return null;
  const filtered = selected !== null;
  return (
    <section className={styles.filter} aria-labelledby="team-season-filter">
      <div className={styles.titleRow}>
        <h2 id="team-season-filter">{tr("Season")}</h2>
      </div>
      <ul
        className={styles.row}
        data-filtered={filtered || undefined}
        aria-label={tr("Season")}
      >
        <li>
          <a
            className={styles.card}
            href="/ranking/team"
            aria-current={selected === null ? "page" : undefined}
            onClick={(event) => onSeasonLink(event, null)}
          >
            <span className={styles.label}>{tr("All seasons")}</span>
            <span className={styles.meta}>
              {tr("{count} teams", { count: teams.length })}
            </span>
          </a>
        </li>
        {seasons.map((season) => {
          const current = season.slug === selected;
          const artwork = seasonArtworkPair(appearances[season.slug] ?? null);
          return (
            <li key={season.slug}>
              <a
                className={styles.card}
                href={`/ranking/team?season=${encodeURIComponent(season.slug)}`}
                aria-current={current ? "page" : undefined}
                onClick={(event) => onSeasonLink(event, season.slug)}
              >
                {artwork && (
                  <SeasonArtworkBackdrop
                    artwork={artwork}
                    className={styles.art}
                    {...cardArtworkBox}
                  />
                )}
                <span className={styles.label}>{season.label}</span>
                <span className={styles.meta}>
                  {tr("{count} teams", { count: season.count })}
                </span>
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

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
      <TeamSeasonFilter
        teams={teams}
        appearances={appearances}
        selected={selected}
        onSeasonLink={choose}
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
