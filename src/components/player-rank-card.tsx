"use client";

import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { contrastInk } from "@/lib/color-contrast";
import { modColors } from "@/lib/mod-colors";
import {
  classColor,
  classColorVars,
  type BaseClass,
  type PlayerClass,
  type PlayerClassIndices,
} from "@/lib/player-class";
import { playerClassLabels } from "@/lib/player-class-labels";
import {
  APPEARANCE_STOPS,
  bandColor,
  GRAY_STOPS,
  LOSS_STOPS,
  mixColor,
  PERFORMANCE_STOPS,
  TROPHY_STOPS,
  WIN_STOPS,
  type ColorStops,
} from "@/lib/rank-colors";
import { formatStat } from "@/lib/stat-format";
import type { TeamLeaderboardRow } from "@/lib/ranking-snapshot-model";
import { PlayerHoverCard } from "./player-hover-card";
import { SeasonBadge } from "./season-badge";
import { TeamAvatar } from "./team-avatar";
import { Avatar } from "./avatar";
import { observeViewportMotion } from "./observe-viewport";
import { PlacementTrophy } from "./player-trophy";
import { useTextOverflow } from "./use-text-overflow";
import styles from "./player-rank-card.module.css";

/** Ten-step colour anchors for every stat box. */
const STAT_COLOR_STOPS: Record<StatKey, ColorStops> = {
  rws: PERFORMANCE_STOPS,
  wins: WIN_STOPS,
  losses: LOSS_STOPS,
  appearances: APPEARANCE_STOPS,
  winRate: PERFORMANCE_STOPS,
  participation: PERFORMANCE_STOPS,
  nm: GRAY_STOPS,
  mod: {
    min: "#ffffff",
    mid: mixColor("#ffffff", modColors.FM.bg, 0.5),
    max: modColors.FM.bg,
  },
  hd: {
    min: "#ffffff",
    mid: mixColor("#ffffff", modColors.HD.bg, 0.5),
    max: modColors.HD.bg,
  },
  hr: {
    min: "#ffffff",
    mid: mixColor("#ffffff", modColors.HR.bg, 0.5),
    max: modColors.HR.bg,
  },
  dt: {
    min: "#ffffff",
    mid: mixColor("#ffffff", modColors.DT.bg, 0.5),
    max: modColors.DT.bg,
  },
  championships: TROPHY_STOPS.champion,
  runnerUps: TROPHY_STOPS.runnerUp,
  thirdPlaces: TROPHY_STOPS.third,
  seasons: APPEARANCE_STOPS,
  firstPlaces: TROPHY_STOPS.champion,
  secondPlaces: TROPHY_STOPS.runnerUp,
  thirdPlaceMaps: TROPHY_STOPS.third,
  mapsWon: WIN_STOPS,
  mapsLost: LOSS_STOPS,
  mapWinRate: PERFORMANCE_STOPS,
  averageAccuracy: PERFORMANCE_STOPS,
  averageCombo: PERFORMANCE_STOPS,
  longestWinStreak: PERFORMANCE_STOPS,
};

const MRA_COLOR_STOPS = PERFORMANCE_STOPS;

/** Season stats with no valid value when a player never counted an appearance. */
const NO_APPEARANCE_STATS: ReadonlySet<StatKey> = new Set([
  "rws",
  "winRate",
  "participation",
]);

/** The neutral fill that marks a stat as having no valid data. */
const NO_DATA_COLOR = "#ffffff";

function statColor(
  key: StatKey,
  value: number | null,
  position: number | null,
): string {
  if (value === null || !Number.isFinite(value)) return "#aaaaaa";
  if (position === null || !Number.isFinite(position)) return "#aaaaaa";
  return bandColor(STAT_COLOR_STOPS[key], position);
}

export type PlayerRankStats = {
  rws: number | null;
  wins: number;
  losses: number;
  appearances: number;
  winRate: number | null;
  participation: number | null;
  nm: number;
  mod: number;
  hd: number;
  hr: number;
  dt: number;
};

export type RankStatKey = keyof PlayerRankStats;

/** The 12 career values a player card can show instead of the season stats. */
export type PlayerCareerStats = {
  championships: number;
  runnerUps: number;
  thirdPlaces: number;
  seasons: number;
  firstPlaces: number;
  secondPlaces: number;
  thirdPlaceMaps: number;
  mapsWon: number;
  mapsLost: number;
  mapWinRate: number | null;
  averageAccuracy: number | null;
  longestWinStreak: number;
};

export type CareerStatKey = keyof PlayerCareerStats;

/** Every key that owns a colour band in `STAT_COLOR_STOPS`. */
export type StatKey = RankStatKey | CareerStatKey | TeamStatKey;

export type TeamStatKey =
  | "wins"
  | "losses"
  | "appearances"
  | "winRate"
  | "mapsWon"
  | "mapsLost"
  | "mapWinRate"
  | "averageAccuracy"
  | "averageCombo";

export type TeamRankCardData = {
  rank: number;
  team: TeamLeaderboardRow;
  statPositions: Record<TeamStatKey | "mra", number | null>;
  /** The team's own v1 class category, derived from its ERA/DRA ranking. */
  mraClass: BaseClass | null;
  classification?: never;
};

export function teamMraStyle(player: TeamRankCardData) {
  if (player.team.mra === null) {
    const color = classColor("UN");
    return { backgroundColor: color, color: contrastInk(color) };
  }
  if (player.mraClass) {
    const color = classColor(player.mraClass);
    return { backgroundColor: color, color: contrastInk(color) };
  }
  const position = player.statPositions.mra;
  const color =
    position === null ? "#aaaaaa" : bandColor(MRA_COLOR_STOPS, position);
  return { backgroundColor: color, color: contrastInk(color) };
}

export function TeamRoster({
  team,
  compact,
}: {
  team: TeamLeaderboardRow;
  compact?: boolean;
}) {
  return (
    <span
      className={styles.roster}
      style={
        {
          "--members": team.members.length,
          "--size": compact ? "1.375rem" : undefined,
        } as CSSProperties
      }
    >
      {team.members.map(({ osuId, username, tier, vice, avatarUrl }, index) => (
        <span
          key={osuId}
          className={styles.member}
          style={{ zIndex: team.members.length - index }}
        >
          <PlayerHoverCard
            osuId={osuId}
            username={username}
            avatarUrl={avatarUrl ?? undefined}
            captain={osuId === team.captainId}
            vice={vice}
            tier={tier}
          />
        </span>
      ))}
    </span>
  );
}

export type PlayerRankCardData = {
  rank: number;
  osuId: number;
  username: string;
  pp: number | null;
  /** The pp value is the saved BP estimate, not the published osu! pp. */
  ppEstimated?: boolean;
  mra: number;
  stats: PlayerRankStats;
  /** 0-1 position of this player's MRA among all ranked players. */
  mraPosition: number;
  /** 0-1 position of each stat, keyed by the stat name. */
  statPositions: Record<RankStatKey, number | null>;
  classification: PlayerClass | null;
  /** Midrank ERA/DRA/RWS indices drawn by the class badge bars. */
  classIndices: PlayerClassIndices | null;
  avatarUrl: string | null;
  coverUrl: string | null;
};

export type PlayerCareerRankCardData = {
  rank: number;
  osuId: number;
  username: string;
  pp: number | null;
  /** The pp value is the saved BP estimate, not the published osu! pp. */
  ppEstimated?: boolean;
  classification: PlayerClass | null;
  avatarUrl: string | null;
  coverUrl: string | null;
  career: PlayerCareerStats;
  /** 0-1 position of each career stat among all ranked players. */
  careerPositions: Record<CareerStatKey, number | null>;
};

type TrophyTier = "champion" | "runnerUp" | "third";

type StatBoxData = {
  key: StatKey;
  label: string;
  width?: number;
  color: string;
  ink: string;
  text: string;
  integer: string;
  fraction: string;
  trophy?: TrophyTier;
};

function StatBox({ stat }: { stat: StatBoxData }) {
  return (
    <span
      className={styles.statItem}
      style={stat.width === undefined ? undefined : { width: stat.width }}
    >
      <span className={styles.statLabel}>
        {stat.trophy && <PlacementTrophy tier={stat.trophy} />}
        <span className={styles.statLabelText}>{stat.label}</span>
      </span>
      <span
        className={styles.stat}
        style={{ backgroundColor: stat.color, color: stat.ink }}
        title={`${stat.label} ${stat.text}`}
      >
        <span className={styles.statValue}>
          <span className={styles.statInteger}>{stat.integer}</span>
          {stat.fraction && (
            <span className={styles.statFraction}>{stat.fraction}</span>
          )}
        </span>
      </span>
    </span>
  );
}

/**
 * One ranked player's banner card. The left band repeats the player-class
 * colour, the avatar sits over it, and the osu! cover fills the remaining
 * width. Add more cards to the same container as further ranks appear.
 */
export function PlayerRankCard({
  player,
}: {
  player: PlayerRankCardData | PlayerCareerRankCardData | TeamRankCardData;
}) {
  const tr = useAppTranslations();
  const team = "team" in player ? player.team : null;
  const title = "team" in player ? player.team.name : player.username;
  const href =
    "team" in player
      ? `/tournaments/${player.team.slug}/teams/${player.team.id}`
      : `/players/${player.osuId}`;
  const cover = "team" in player ? player.team.coverUrl : player.coverUrl;
  const names = player.classification ? playerClassLabels(tr) : null;
  const {
    viewportRef: nameViewportRef,
    textRef: nameTextRef,
    overflow: nameOverflow,
  } = useTextOverflow<HTMLAnchorElement>(title);
  const positions: Partial<Record<StatKey, number | null>> =
    "career" in player ? player.careerPositions : player.statPositions;
  // A player without a counted appearance has no ranked season data, so the
  // card shows zeroes on a neutral background instead of the null marks.
  const noAppearances = "stats" in player && player.stats.appearances === 0;
  const mraValue =
    "career" in player
      ? null
      : formatStat(
          "team" in player
            ? (player.team.mra ?? 0)
            : noAppearances
              ? 0
              : player.mra,
          2,
        );
  const mraColor =
    "career" in player
      ? "#aaaaaa"
      : "team" in player
        ? teamMraStyle(player).backgroundColor
        : noAppearances
          ? NO_DATA_COLOR
          : bandColor(MRA_COLOR_STOPS, player.mraPosition);
  const mraInk = contrastInk(mraColor);

  const marquee = nameOverflow > 0;
  // Keep a missing season value as 0 once no appearance was counted, so the
  // card never mixes null marks with the zero appearance count beside them.
  const seasonPercent = (value: number | null) =>
    noAppearances ? 0 : value === null ? null : value * 100;
  const box = (
    key: StatKey,
    label: string,
    value: number | null,
    digits: number,
    width: number | undefined,
    suffix = "",
    trophy?: TrophyTier,
  ): StatBoxData => {
    const formatted = formatStat(value, digits, suffix);
    const color =
      noAppearances && NO_APPEARANCE_STATS.has(key)
        ? NO_DATA_COLOR
        : statColor(key, value, positions[key] ?? null);
    return {
      key,
      label,
      width,
      trophy,
      color,
      ink: contrastInk(color),
      ...formatted,
    };
  };
  const careerBoxes =
    "career" in player
      ? [
          box(
            "championships",
            tr("Champion"),
            player.career.championships,
            0,
            undefined,
            "",
            "champion",
          ),
          box(
            "runnerUps",
            tr("Runner-up"),
            player.career.runnerUps,
            0,
            undefined,
            "",
            "runnerUp",
          ),
          box(
            "thirdPlaces",
            tr("Third place"),
            player.career.thirdPlaces,
            0,
            undefined,
            "",
            "third",
          ),
          box(
            "seasons",
            tr("Tournament appearances"),
            player.career.seasons,
            0,
            undefined,
          ),
          box(
            "firstPlaces",
            tr("1st place"),
            player.career.firstPlaces,
            0,
            undefined,
            "",
            "champion",
          ),
          box(
            "secondPlaces",
            tr("2nd place"),
            player.career.secondPlaces,
            0,
            undefined,
            "",
            "runnerUp",
          ),
          box(
            "thirdPlaceMaps",
            tr("3rd place"),
            player.career.thirdPlaceMaps,
            0,
            undefined,
            "",
            "third",
          ),
          box("mapsWon", tr("Maps won"), player.career.mapsWon, 0, undefined),
          box(
            "mapsLost",
            tr("Maps lost"),
            player.career.mapsLost,
            0,
            undefined,
          ),
          box(
            "mapWinRate",
            tr("Map win rate"),
            player.career.mapWinRate === null
              ? null
              : player.career.mapWinRate * 100,
            1,
            undefined,
            "%",
          ),
          box(
            "averageAccuracy",
            tr("Average accuracy"),
            player.career.averageAccuracy === null
              ? null
              : player.career.averageAccuracy * 100,
            2,
            undefined,
            "%",
          ),
          box(
            "longestWinStreak",
            tr("Longest win streak"),
            player.career.longestWinStreak,
            0,
            undefined,
          ),
        ]
      : null;
  const statBoxes =
    "career" in player
      ? []
      : "team" in player
        ? [
            box("wins", tr("Wins"), player.team.wins, 0, undefined),
            box("losses", tr("Losses"), player.team.losses, 0, undefined),
            box(
              "appearances",
              tr("Appearances"),
              player.team.appearances,
              0,
              undefined,
            ),
            box(
              "winRate",
              tr("Win rate"),
              seasonPercent(player.team.winRate),
              1,
              undefined,
              "%",
            ),
            box("mapsWon", tr("Maps won"), player.team.mapsWon, 0, undefined),
            box(
              "mapsLost",
              tr("Maps lost"),
              player.team.mapsLost,
              0,
              undefined,
            ),
            box(
              "mapWinRate",
              tr("Map win rate"),
              seasonPercent(player.team.mapWinRate),
              1,
              undefined,
              "%",
            ),
            box(
              "averageAccuracy",
              tr("Average accuracy"),
              seasonPercent(player.team.averageAccuracy),
              2,
              undefined,
              "%",
            ),
            box(
              "averageCombo",
              tr("Average combo"),
              player.team.averageCombo,
              0,
              undefined,
            ),
          ]
        : [
            box("rws", tr("RWS"), seasonPercent(player.stats.rws), 1, 50),
            box("wins", tr("Wins"), player.stats.wins, 0, 50),
            box("losses", tr("Losses"), player.stats.losses, 0, 50),
            box(
              "appearances",
              tr("Appearances"),
              player.stats.appearances,
              0,
              50,
            ),
            box(
              "winRate",
              tr("Win rate"),
              seasonPercent(player.stats.winRate),
              1,
              65,
              "%",
            ),
            box(
              "participation",
              tr("Participation"),
              seasonPercent(player.stats.participation),
              1,
              65,
              "%",
            ),
            box("nm", tr("NM force"), player.stats.nm, 2, 50),
            box("mod", tr("MOD force"), player.stats.mod, 2, 50),
            box("hd", tr("HD force"), player.stats.hd, 2, 50),
            box("hr", tr("HR force"), player.stats.hr, 2, 50),
            box("dt", tr("DT force"), player.stats.dt, 2, 50),
          ];
  return (
    <section
      className={styles.card}
      data-category={player.classification?.category}
      data-variant={careerBoxes ? "career" : team ? "team" : undefined}
      style={classColorVars(player.classification?.category)}
      aria-label={`#${player.rank} ${title}`}
    >
      {cover && (
        <Image
          className={styles.banner}
          src={cover}
          alt=""
          width={1600}
          height={400}
          sizes="(max-width: 900px) 100vw, 900px"
          unoptimized
        />
      )}
      <span className={styles.typeBand} aria-hidden="true" />
      <Link
        prefetch={false}
        className={styles.avatarFrame}
        href={href}
        aria-label={title}
      >
        {"team" in player ? (
          <TeamAvatar team={player.team} />
        ) : (
          <Avatar
            osuId={player.osuId}
            username={player.username}
            avatarUrl={player.avatarUrl ?? undefined}
          />
        )}
      </Link>
      <span className={styles.rank}>#{player.rank}</span>
      <div className={styles.info}>
        <span
          className={styles.identity}
          ref={marquee ? observeViewportMotion : undefined}
        >
          <span className={styles.nameViewport} ref={nameViewportRef}>
            <span
              className={styles.nameTrack}
              data-marquee={marquee ? "true" : undefined}
              style={
                marquee
                  ? ({
                      "--marquee-offset": `${-nameOverflow}px`,
                      "--marquee-duration": `${Math.max(2, nameOverflow / 32)}s`,
                    } as CSSProperties)
                  : undefined
              }
            >
              <Link
                prefetch={false}
                ref={nameTextRef}
                className={styles.name}
                href={href}
              >
                {title}
              </Link>
            </span>
          </span>
          {team && <SeasonBadge season={team.season} />}
        </span>
        {"team" in player ? (
          <TeamRoster team={player.team} />
        ) : (
          <span className={styles.pp}>
            {player.pp === null ? (
              "—"
            ) : (
              <>
                {Math.round(player.pp).toLocaleString("en-US")}
                {player.ppEstimated && (
                  <span
                    className={styles.ppEstimated}
                    aria-hidden="true"
                    data-estimated="true"
                  >
                    ?
                  </span>
                )}
                {` ${tr("PP")}`}
              </>
            )}
          </span>
        )}
        {player.classification && names && (
          <span className={styles.type}>
            {names[player.classification.code]} ·{" "}
            {player.classification.category}
          </span>
        )}
      </div>
      <div className={styles.stats}>
        {careerBoxes ? (
          careerBoxes.map((stat) => <StatBox key={stat.key} stat={stat} />)
        ) : (
          <>
            {mraValue && (
              <span
                className={styles.statItem}
                style={team ? undefined : { width: 50 }}
              >
                <span className={`${styles.statLabel} ${styles.mraLabel}`}>
                  {team ? tr("standout_mra") : tr("MRA v4")}
                </span>
                <span
                  className={styles.mraBox}
                  style={{ backgroundColor: mraColor, color: mraInk }}
                  title={`${team ? tr("standout_mra") : tr("MRA v4")} ${mraValue.text}`}
                >
                  <span className={styles.mraValue}>
                    <span className={styles.mraInteger}>
                      {mraValue.integer}
                    </span>
                    {mraValue.fraction && (
                      <span className={styles.mraFraction}>
                        {mraValue.fraction}
                      </span>
                    )}
                  </span>
                </span>
              </span>
            )}
            {statBoxes.map((stat) => (
              <StatBox key={stat.key} stat={stat} />
            ))}
          </>
        )}
      </div>
    </section>
  );
}
