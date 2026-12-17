"use client";
import { cachedImageUrl } from "@/lib/osu-image-urls";

import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { AppTranslator } from "@/i18n/translate";
import { appearanceLabel } from "@/i18n/appearance";
import { beatmapCoverUrl, beatmapListCoverUrl } from "@/lib/beatmap-artwork";
import { starColor } from "@/lib/beatmap-star-color";
import { contrastInk } from "@/lib/color-contrast";
import { mappoolDisplayName } from "@/lib/mappool-label";
import { slotModInfo } from "@/lib/mod-colors";
import { seasonAppearances, type Appearance } from "@/lib/preferences";
import {
  APPEARANCE_STOPS,
  bandColor,
  LOSS_STOPS,
  PERFORMANCE_STOPS,
  WIN_STOPS,
  type ColorStops,
} from "@/lib/rank-colors";
import { formatStat } from "@/lib/stat-format";
import styles from "./beatmap-rank-card.module.css";

/** Stats that receive a rank-band colour on a beatmap card. */
export type BeatmapStatKey =
  | "picks"
  | "bans"
  | "plays"
  | "averageAccuracy"
  | "averageCombo";

const BEATMAP_STAT_STOPS: Record<BeatmapStatKey, ColorStops> = {
  picks: WIN_STOPS,
  bans: LOSS_STOPS,
  plays: APPEARANCE_STOPS,
  averageAccuracy: PERFORMANCE_STOPS,
  averageCombo: PERFORMANCE_STOPS,
};

export function beatmapStatBandColor(
  key: BeatmapStatKey,
  value: number | null,
  position: number | null,
): string {
  if (value === null || !Number.isFinite(value)) return "#9ca3af";
  if (position === null || !Number.isFinite(position)) return "#9ca3af";
  return bandColor(BEATMAP_STAT_STOPS[key], position);
}

export type BeatmapRankCardData = {
  rank: number;
  beatmapId: number;
  beatmapSetId: number | null;
  title: string;
  artist?: string | null;
  difficulty: string | null;
  slot: string;
  /** Season of the edition whose pool owns the slot. */
  season: string | null;
  /** Edition name used when the season has no theme label. */
  editionName: string;
  /** Season theme the owning edition configures, if any. */
  appearance: Appearance | null;
  /** Round (live pool) or pool name (archive) that owns the slot. */
  round: string;
  /** Whether `round` is a stored archive pool name or a live round name. */
  archive: boolean;
  /** Stored pool id for archive rows, empty for live rounds. */
  roundId: string;
  stars: number | null;
  fittedStars: number | null;
  /** Signed fitted-difficulty correction, or null when the map has no rating. */
  fittedOffset: number | null;
  /** Precomputed cell colour for the offset: 0 white, max positive red, min negative green. */
  offsetColor: string | null;
  picks: number | null;
  bans: number | null;
  plays: number;
  averageAccuracy: number | null;
  averageCombo: number | null;
  /** 0-1 position of each stat among all ranked beatmaps. */
  statPositions: Record<BeatmapStatKey, number | null>;
};

type StatBoxData = {
  key: string;
  label: string;
  color: string;
  text: string;
  integer: string;
  fraction: string;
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
      <span className={styles.statLabel}>{stat.label}</span>
      <span className={styles.statValue}>
        <span className={styles.statInteger}>{stat.integer}</span>
        {stat.fraction && (
          <span className={styles.statFraction}>{stat.fraction}</span>
        )}
      </span>
    </span>
  );
}

/** Signed offset so an easier-than-rated map reads `+0.18` and `0` stays plain. */
function offsetStat(value: number | null) {
  if (value === null || !Number.isFinite(value))
    return { text: "—", integer: "—", fraction: "" };
  if (Math.abs(value) < 0.005)
    return { text: "0", integer: "0", fraction: "" };
  const formatted = formatStat(Math.abs(value), 2);
  const sign = value > 0 ? "+" : "−";
  return {
    text: `${sign}${formatted.text}`,
    integer: `${sign}${formatted.integer}`,
    fraction: formatted.fraction,
  };
}

function starStat(value: number | null): string {
  return value === null || !Number.isFinite(value)
    ? "#9ca3af"
    : starColor(value);
}

/** Registered theme labels read `S8 · 樱花折线`, carrying their own season. */
const themeLabel = /^S(\d+)\s*·\s*(.+)$/;

/**
 * Theme name of a season. The owning edition's configured theme wins; a season
 * without one still has its registered theme, so look it up by season number.
 */
function seasonTheme(
  season: number,
  appearance: Appearance | null,
  tr: (message: string) => string,
): string | null {
  const configured = appearance
    ? themeLabel.exec(appearanceLabel(appearance, tr))
    : null;
  if (configured) return configured[2].trim();
  for (const candidate of seasonAppearances) {
    const label = themeLabel.exec(appearanceLabel(candidate, tr));
    if (label && Number(label[1]) === season) return label[2].trim();
  }
  return null;
}

/** Season label such as `S8 樱花折线`, falling back to the edition name. */
function seasonLabel(
  season: string | null,
  editionName: string,
  appearance: Appearance | null,
  tr: (message: string) => string,
) {
  const name = editionName.trim();
  const match = /(\d+)/.exec(season?.trim() ?? "");
  if (!match) return name;
  const number = Number(match[1]);
  const theme = seasonTheme(number, appearance, tr);
  if (theme) return `S${number} ${theme}`;
  // An edition named "OCLR Season 8" already states its season, so only add
  // the prefixed form when the name never mentions that number.
  const marker = new RegExp(
    `(?:^|[^0-9A-Za-z])(?:S|Season\\s*|第\\s*)0*${number}(?![0-9])`,
    "i",
  );
  if (marker.test(name)) return name;
  return name ? `S${number} ${name}` : `S${number}`;
}

function beatmapOriginLabel(map: BeatmapRankCardData, tr: AppTranslator) {
  return [
    seasonLabel(map.season, map.editionName, map.appearance, tr),
    map.archive ? mappoolDisplayName(tr, map.round, map.roundId) : map.round,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Shared source label for the card and compact leaderboard row. */
export function beatmapRankPoolLabel(
  map: BeatmapRankCardData,
  tr: AppTranslator,
) {
  const origin = beatmapOriginLabel(map, tr);
  return origin ? `${map.slot} · ${origin}` : map.slot;
}

/**
 * Refined-focus beatmap ranking card matching the player/team/career banner
 * family: mod rail, anchored cover thumbnail, fitted-star hero KPI and
 * frosted percentile-bar tiles.
 */
export function BeatmapRankCard({
  map,
  activeSortKey,
}: {
  map: BeatmapRankCardData;
  activeSortKey?: string;
}) {
  const tr = useAppTranslations();
  const mod = slotModInfo(map.slot);
  const [coverFailed, setCoverFailed] = useState(false);
  const [listFailed, setListFailed] = useState(false);
  const coverSrc = beatmapCoverUrl(map.beatmapSetId);
  const listSrc = beatmapListCoverUrl(map.beatmapSetId);
  const coverUrl = coverSrc && !coverFailed ? cachedImageUrl(coverSrc) : null;
  const listUrl = listSrc && !listFailed ? cachedImageUrl(listSrc) : null;

  const fittedColor = starStat(map.fittedStars);
  const fittedInkColor = contrastInk(fittedColor);
  const starsColor = starStat(map.stars);
  const positions = map.statPositions;
  const poolOrigin = beatmapOriginLabel(map, tr);
  const poolLine = beatmapRankPoolLabel(map, tr);

  const fittedFormatted = formatStat(map.fittedStars, 2);
  const offsetColor = map.offsetColor ?? "#9ca3af";
  const offset = offsetStat(map.fittedOffset);

  const box = (
    key: string,
    label: string,
    value: number | null,
    digits: number,
    color: string,
    suffix = "",
  ): StatBoxData => {
    const formatted = formatStat(value, digits, suffix);
    return {
      key,
      label,
      color,
      ...formatted,
    };
  };

  const boxes: StatBoxData[] = [
    box("stars", tr("Beatmap difficulty"), map.stars, 2, starsColor),
    {
      key: "fittedOffset",
      label: tr("Offset"),
      color: offsetColor,
      ...offset,
    },
    box(
      "picks",
      tr("Picks"),
      map.picks,
      0,
      beatmapStatBandColor("picks", map.picks, positions.picks),
    ),
    box(
      "bans",
      tr("Bans"),
      map.bans,
      0,
      beatmapStatBandColor("bans", map.bans, positions.bans),
    ),
    box(
      "plays",
      tr("Plays"),
      map.plays,
      0,
      beatmapStatBandColor("plays", map.plays, positions.plays),
    ),
    box(
      "averageAccuracy",
      tr("Average accuracy"),
      map.averageAccuracy === null ? null : map.averageAccuracy * 100,
      2,
      beatmapStatBandColor(
        "averageAccuracy",
        map.averageAccuracy,
        positions.averageAccuracy,
      ),
      "%",
    ),
    box(
      "averageCombo",
      tr("Average combo"),
      map.averageCombo === null ? null : Math.round(map.averageCombo),
      0,
      beatmapStatBandColor(
        "averageCombo",
        map.averageCombo,
        positions.averageCombo,
      ),
    ),
  ];

  const metaLine = [map.artist, map.difficulty ? `[${map.difficulty}]` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <section
      className={styles.card}
      style={
        {
          "--rank-type-color": mod.bg,
          "--rank-type-ink": mod.color,
        } as CSSProperties
      }
      data-cover={coverUrl ? "true" : undefined}
      aria-label={`#${map.rank} ${map.title}`}
    >
      {coverUrl && (
        <Image
          className={styles.banner}
          src={coverUrl}
          alt=""
          fill
          unoptimized
          sizes="(max-width: 760px) 100vw, 1240px"
          onError={() => setCoverFailed(true)}
        />
      )}
      <span className={styles.scrim} aria-hidden="true" />
      <span className={styles.typeBand} aria-hidden="true" />

      <div className={styles.idZone}>
        <div className={styles.avatarWrap}>
          {listUrl ? (
            <Image
              className={styles.avatarImage}
              src={listUrl}
              alt=""
              width={120}
              height={90}
              unoptimized
              onError={() => setListFailed(true)}
            />
          ) : (
            <span className={styles.avatarFallback} aria-hidden="true">
              {map.slot}
            </span>
          )}
          <span className={styles.rank} data-podium={podiumRank(map.rank)}>
            #{map.rank}
          </span>
        </div>

        <div className={styles.info}>
          <a
            className={styles.name}
            href={`https://osu.ppy.sh/beatmaps/${map.beatmapId}`}
            target="_blank"
            rel="noreferrer"
            title={map.title}
          >
            {map.title}
          </a>
          <span className={styles.difficulty} title={metaLine || undefined}>
            {metaLine || "—"}
          </span>
          <span className={styles.poolRow} title={poolLine}>
            <span className={styles.modPill}>{map.slot}</span>
            {poolOrigin && (
              <span className={styles.poolOrigin}>{poolOrigin}</span>
            )}
          </span>
        </div>
      </div>

      <div className={styles.metricsZone}>
        <div
          className={styles.heroKpi}
          style={
            {
              "--hero-bg": fittedColor,
              "--hero-fg": fittedInkColor,
            } as CSSProperties
          }
          data-sorted={activeSortKey === "fittedStars" ? "true" : undefined}
          title={`${tr("Fitted difficulty")} ${fittedFormatted.text}`}
        >
          <span className={styles.heroLabel}>{tr("Fitted difficulty")}</span>
          <span className={styles.heroValue}>
            <span className={styles.heroInteger}>
              {fittedFormatted.integer}
            </span>
            {fittedFormatted.fraction && (
              <span className={styles.heroFraction}>
                {fittedFormatted.fraction}
              </span>
            )}
            {map.fittedStars !== null && (
              <span className={styles.heroStar} aria-hidden="true">
                ★
              </span>
            )}
          </span>
          {map.fittedOffset !== null && (
            <span className={styles.heroSub}>{offset.text}</span>
          )}
        </div>

        <div className={styles.statGrid}>
          {boxes.map((stat) => (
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
