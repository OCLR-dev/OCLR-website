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
  classGradient,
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
const NO_DATA_COLOR = "#9ca3af";

export function statBandColor(
  key: StatKey,
  value: number | null,
  position: number | null,
): string {
  if (value === null || !Number.isFinite(value)) return "#9ca3af";
  if (position === null || !Number.isFinite(position)) return "#9ca3af";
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
    return {
      background: classGradient("UN"),
      backgroundColor: color,
      color: contrastInk(color),
    };
  }
  if (player.mraClass) {
    const color = classColor(player.mraClass);
    return {
      background: classGradient(player.mraClass),
      backgroundColor: color,
      color: contrastInk(color),
    };
  }
  const position = player.statPositions.mra;
  const color =
    position === null ? "#aaaaaa" : bandColor(MRA_COLOR_STOPS, position);
  return {
    background: color,
    backgroundColor: color,
    color: contrastInk(color),
  };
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
  color: string;
  text: string;
  integer: string;
  fraction: string;
  trophy?: TrophyTier;
};

function podiumRank(rank: number) {
  return rank === 1 ? "1" : rank === 2 ? "2" : rank === 3 ? "3" : undefined;
}

function StatTile({
  stat,
  sorted,
}: {
  stat: StatBoxData;
  sorted: boolean;
}) {
  const zero = stat.text === "0" || stat.text === "0%";
  return (
    <span
      className={styles.statTile}
      style={{ "--stat-color": stat.color } as CSSProperties}
      data-sorted={sorted ? "true" : undefined}
      data-zero={zero ? "true" : undefined}
      title={`${stat.label} ${stat.text}`}
    >
      <span className={styles.statLabel}>
        {stat.trophy && <PlacementTrophy tier={stat.trophy} />}
        <span className={styles.statLabelText}>{stat.label}</span>
      </span>
      <span className={styles.statValue}>
        <span className={styles.statInteger}>{stat.integer}</span>
        {stat.fraction && (
          <span className={styles.statFraction}>{stat.fraction}</span>
        )}
      </span>
    </span>
  );
}

/**
 * Refined-focus leaderboard banner card shared across performance, team and
 * career rankings. Uses a responsive grid so the avatar and identity zone stay
 * anchored while secondary metrics adapt cleanly across widths.
 */
export function PlayerRankCard({
  player,
  activeSortKey,
}: {
  player: PlayerRankCardData | PlayerCareerRankCardData | TeamRankCardData;
  activeSortKey?: string;
}) {
  const tr = useAppTranslations();
  const team = "team" in player ? player.team : null;
  const career = "career" in player ? player.career : null;
  const title = team ? team.name : (player as PlayerRankCardData).username;
  const href = team
    ? `/tournaments/${team.slug}/teams/${team.id}`
    : `/players/${(player as PlayerRankCardData).osuId}`;
  const cover = team ? team.coverUrl : (player as PlayerRankCardData).coverUrl;
  const names = player.classification ? playerClassLabels(tr) : null;
  const {
    viewportRef: nameViewportRef,
    textRef: nameTextRef,
    overflow: nameOverflow,
  } = useTextOverflow<HTMLAnchorElement>(title);
  const positions: Partial<Record<StatKey, number | null>> = career
    ? (player as PlayerCareerRankCardData).careerPositions
    : (player as PlayerRankCardData | TeamRankCardData).statPositions;

  // A player without a counted appearance has no ranked season data, so the
  // card shows zeroes on a neutral accent instead of null marks.
  const noAppearances = "stats" in player && player.stats.appearances === 0;

  const mraValue = career
    ? null
    : formatStat(
        team
          ? (team.mra ?? 0)
          : noAppearances
            ? 0
            : (player as PlayerRankCardData).mra,
        2,
      );

  const heroStyle: CSSProperties | undefined = (() => {
    if (career) return undefined;
    if (team) {
      const mra = teamMraStyle(player as TeamRankCardData);
      return {
        "--hero-bg": mra.background,
        "--hero-fg": mra.color,
      } as CSSProperties;
    }
    const perf = player as PlayerRankCardData;
    if (noAppearances) {
      return {
        "--hero-bg": NO_DATA_COLOR,
        "--hero-fg": contrastInk(NO_DATA_COLOR),
      } as CSSProperties;
    }
    if (perf.classification) {
      const base = classColor(perf.classification.category);
      return {
        "--hero-bg": classGradient(perf.classification.category),
        "--hero-fg": contrastInk(base),
      } as CSSProperties;
    }
    const color = bandColor(MRA_COLOR_STOPS, perf.mraPosition);
    return {
      "--hero-bg": color,
      "--hero-fg": contrastInk(color),
    } as CSSProperties;
  })();

  const cardVars: CSSProperties | undefined = team
    ? classColorVars((player as TeamRankCardData).mraClass)
    : classColorVars(player.classification?.category);

  const marquee = nameOverflow > 0;
  const seasonPercent = (value: number | null) =>
    noAppearances ? 0 : value === null ? null : value * 100;

  const box = (
    key: StatKey,
    label: string,
    value: number | null,
    digits: number,
    suffix = "",
    trophy?: TrophyTier,
  ): StatBoxData => {
    const formatted = formatStat(value, digits, suffix);
    const color =
      noAppearances && NO_APPEARANCE_STATS.has(key)
        ? NO_DATA_COLOR
        : statBandColor(key, value, positions[key] ?? null);
    return {
      key,
      label,
      trophy,
      color,
      ...formatted,
    };
  };

  const rwsText =
    "stats" in player
      ? formatStat(seasonPercent(player.stats.rws), 1).text
      : null;

  const statBoxes: StatBoxData[] =
    "career" in player
      ? [
          box("seasons", tr("Tournament appearances"), player.career.seasons, 0),
          box(
            "firstPlaces",
            tr("1st place"),
            player.career.firstPlaces,
            0,
            "",
            "champion",
          ),
          box(
            "secondPlaces",
            tr("2nd place"),
            player.career.secondPlaces,
            0,
            "",
            "runnerUp",
          ),
          box(
            "thirdPlaceMaps",
            tr("3rd place"),
            player.career.thirdPlaceMaps,
            0,
            "",
            "third",
          ),
          box("mapsWon", tr("Maps won"), player.career.mapsWon, 0),
          box("mapsLost", tr("Maps lost"), player.career.mapsLost, 0),
          box(
            "mapWinRate",
            tr("Map win rate"),
            player.career.mapWinRate === null
              ? null
              : player.career.mapWinRate * 100,
            1,
            "%",
          ),
          box(
            "averageAccuracy",
            tr("Average accuracy"),
            player.career.averageAccuracy === null
              ? null
              : player.career.averageAccuracy * 100,
            2,
            "%",
          ),
          box(
            "longestWinStreak",
            tr("Longest win streak"),
            player.career.longestWinStreak,
            0,
          ),
        ]
      : "team" in player
        ? [
            box("wins", tr("Wins"), player.team.wins, 0),
            box("losses", tr("Losses"), player.team.losses, 0),
            box("appearances", tr("Appearances"), player.team.appearances, 0),
            box(
              "winRate",
              tr("Win rate"),
              seasonPercent(player.team.winRate),
              1,
              "%",
            ),
            box("mapsWon", tr("Maps won"), player.team.mapsWon, 0),
            box("mapsLost", tr("Maps lost"), player.team.mapsLost, 0),
            box(
              "mapWinRate",
              tr("Map win rate"),
              seasonPercent(player.team.mapWinRate),
              1,
              "%",
            ),
            box(
              "averageAccuracy",
              tr("Average accuracy"),
              seasonPercent(player.team.averageAccuracy),
              2,
              "%",
            ),
            box("averageCombo", tr("Average combo"), player.team.averageCombo, 0),
          ]
        : [
            box("wins", tr("Wins"), player.stats.wins, 0),
            box("losses", tr("Losses"), player.stats.losses, 0),
            box("appearances", tr("Appearances"), player.stats.appearances, 0),
            box(
              "winRate",
              tr("Win rate"),
              seasonPercent(player.stats.winRate),
              1,
              "%",
            ),
            box(
              "participation",
              tr("Participation"),
              seasonPercent(player.stats.participation),
              1,
              "%",
            ),
            box("nm", tr("NM force"), player.stats.nm, 2),
            box("mod", tr("MOD force"), player.stats.mod, 2),
            box("hd", tr("HD force"), player.stats.hd, 2),
            box("hr", tr("HR force"), player.stats.hr, 2),
            box("dt", tr("DT force"), player.stats.dt, 2),
          ];

  const teamPlacement =
    team && team.placement && team.placement !== "0"
      ? `#${team.placement}`
      : null;

  return (
    <section
      className={styles.card}
      data-category={
        team
          ? ((player as TeamRankCardData).mraClass ?? undefined)
          : player.classification?.category
      }
      data-variant={career ? "career" : team ? "team" : "performance"}
      style={cardVars}
      aria-label={`#${player.rank} ${title}`}
    >
      {cover && (
        <Image
          className={styles.banner}
          src={cover}
          alt=""
          width={1600}
          height={400}
          sizes="(max-width: 900px) 100vw, 1240px"
          unoptimized
        />
      )}
      <span className={styles.scrim} aria-hidden="true" />
      <span className={styles.typeBand} aria-hidden="true" />

      <div className={styles.idZone}>
        <div className={styles.avatarWrap}>
          <Link
            prefetch={false}
            className={styles.avatarFrame}
            href={href}
            aria-label={title}
          >
            {team ? (
              <TeamAvatar team={team} />
            ) : (
              <Avatar
                osuId={(player as PlayerRankCardData).osuId}
                username={(player as PlayerRankCardData).username}
                avatarUrl={(player as PlayerRankCardData).avatarUrl ?? undefined}
              />
            )}
          </Link>
          <span className={styles.rank} data-podium={podiumRank(player.rank)}>
            #{player.rank}
          </span>
        </div>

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

          {team ? (
            <TeamRoster team={team} />
          ) : (
            <div className={styles.subLine}>
              <span className={styles.pp}>
                {(player as PlayerRankCardData).pp === null ? (
                  "—"
                ) : (
                  <>
                    {Math.round(
                      (player as PlayerRankCardData).pp!,
                    ).toLocaleString("en-US")}
                    {(player as PlayerRankCardData).ppEstimated && (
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
              {player.classification && names && (
                <span className={styles.classPill}>
                  {names[player.classification.code]} ·{" "}
                  {player.classification.category}
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      <div className={styles.metricsZone}>
        {career ? (
          <div className={styles.careerPodiumHero}>
            {(
              [
                {
                  key: "championships",
                  tier: "champion" as const,
                  label: tr("Champion"),
                  value: career.championships,
                },
                {
                  key: "runnerUps",
                  tier: "runnerUp" as const,
                  label: tr("Runner-up"),
                  value: career.runnerUps,
                },
                {
                  key: "thirdPlaces",
                  tier: "third" as const,
                  label: tr("Third place"),
                  value: career.thirdPlaces,
                },
              ] as const
            ).map((podium) => (
              <span
                key={podium.key}
                className={styles.podiumCell}
                data-tier={podium.tier}
                data-zero={podium.value === 0 ? "true" : undefined}
                data-sorted={activeSortKey === podium.key ? "true" : undefined}
                title={`${podium.label} ${podium.value}`}
              >
                <span className={styles.podiumLabel}>
                  <PlacementTrophy tier={podium.tier} />
                  <span>{podium.label}</span>
                </span>
                <span className={styles.podiumValue}>{podium.value}</span>
              </span>
            ))}
          </div>
        ) : (
          mraValue && (
            <div
              className={styles.heroKpi}
              style={heroStyle}
              data-sorted={
                activeSortKey === "mra" ||
                activeSortKey === "rws" ||
                activeSortKey === "placement"
                  ? "true"
                  : undefined
              }
              title={`${team ? tr("standout_mra") : tr("MRA v4")} ${mraValue.text}`}
            >
              <span className={styles.heroLabel}>
                {team ? tr("standout_mra") : tr("MRA v4")}
              </span>
              <span className={styles.heroValue}>
                <span className={styles.heroInteger}>{mraValue.integer}</span>
                {mraValue.fraction && (
                  <span className={styles.heroFraction}>
                    {mraValue.fraction}
                  </span>
                )}
              </span>
              {rwsText !== null && (
                <span
                  className={styles.heroSub}
                  data-sorted={activeSortKey === "rws" ? "true" : undefined}
                  title={`${tr("RWS")} ${rwsText}`}
                >
                  {tr("RWS")} {rwsText}
                </span>
              )}
              {team && (
                <span
                  className={styles.heroSub}
                  data-sorted={
                    activeSortKey === "placement" ? "true" : undefined
                  }
                >
                  {teamPlacement ?? "—"}
                </span>
              )}
            </div>
          )
        )}

        <div className={styles.statGrid}>
          {statBoxes.map((stat) => (
            <StatTile
              key={stat.key}
              stat={stat}
              sorted={activeSortKey === stat.key}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
