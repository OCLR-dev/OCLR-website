"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import Image from "next/image";
import { useAppTranslations } from "@/i18n/shared";
import { RATING_COLORS, ratingColors } from "@/lib/rating-colors";
import { gradeGradient, gradeInk } from "@/lib/grade-colors";
import { getModInfo } from "@/lib/mod-colors";
import { fixedDecimal } from "@/lib/decimal-format";
import { classColorVars, type PlayerClass } from "@/lib/player-class";
import type { PlayerRating } from "@/lib/yumu-rating";
import type { SeriesPerformance } from "@/lib/season-series-model";
import {
  standoutMetrics,
  standoutPlacement,
  type StandoutBand,
  type StandoutGrade,
  type StandoutMetric,
} from "@/lib/match-standouts-model";
import {
  formatStandoutMetric,
  standoutMetricLabels,
} from "@/lib/match-standouts-presentation";
import { Avatar } from "./avatar";
import Link from "./pending-link";
import { PlayerClassBadge } from "./player-class-badge";
import { GaugeRing } from "./player-performance-summary";
import matchStyles from "./match-standouts.module.css";
import styles from "./series-standouts.module.css";

export type SeriesStandoutPlayer = {
  rank: number;
  userId: number;
  username: string;
  team: string;
  appearances: number;
  mra: number;
  rws: number;
  classification: PlayerClass | null;
  indices?: PlayerRating;
  performance: SeriesPerformance;
};

export type SeriesProfile = {
  coverUrl: string | null;
  pp: number | null;
};

const colors = {
  excellent: RATING_COLORS.blue,
  good: RATING_COLORS.green,
  okay: RATING_COLORS.yellow,
  poor: RATING_COLORS.red,
} as const;

// Low to high: bottom third, middle third, next sixth, top sixth.
const barBands = ["poor", "okay", "good", "excellent"] as const;

const bandCenters: Record<StandoutBand, number> = {
  poor: 1 / 6,
  okay: 1 / 2,
  good: 3 / 4,
  excellent: 11 / 12,
};

const rankAccents: Record<
  number,
  { color: string; wash: string; ink?: string }
> = {
  1: {
    color: "var(--stat-rank-1-ink)",
    wash: "var(--stat-rank-1-bg)",
  },
  2: {
    color: "var(--stat-rank-2-ink)",
    wash: "var(--stat-rank-2-bg)",
  },
  3: {
    color: "var(--stat-rank-3-ink)",
    wash: "var(--stat-rank-3-bg)",
  },
};

/** Center on the selected segment, then clamp the label to its metric's edges. */
function BandLabel({
  band,
  children,
}: {
  band?: StandoutBand;
  children: string;
}) {
  const container = useRef<HTMLElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = container.current;
    const text = label.current;
    if (!box || !text) return;
    const align = () => {
      const width = box.getBoundingClientRect().width;
      const textWidth = text.getBoundingClientRect().width;
      const desired = width * (band ? bandCenters[band] : 0.5) - textWidth / 2;
      const max = Math.max(0, width - textWidth);
      text.style.setProperty(
        "--band-offset",
        `${Math.max(0, Math.min(desired, max))}px`,
      );
      text.dataset.align =
        desired < 0 ? "left" : desired > max ? "right" : "center";
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(box);
    observer.observe(text);
    return () => observer.disconnect();
  }, [band, children]);
  return (
    <dd ref={container} className={matchStyles.band}>
      <span ref={label}>{children}</span>
    </dd>
  );
}

function CardNumber({
  value,
  smallThousands = false,
}: {
  value: string;
  smallThousands?: boolean;
}) {
  const suffixAt = value.search(smallThousands ? /[.,KM%]/ : /[.KM%]/);
  const integer = suffixAt < 0 ? value : value.slice(0, suffixAt);
  const suffix = suffixAt < 0 ? "" : value.slice(suffixAt);
  return (
    <>
      {integer}
      {suffix && <span className={matchStyles.decimal}>{suffix}</span>}
    </>
  );
}

function StandoutTally({
  label,
  entries,
}: {
  label: string;
  entries: {
    label: string;
    count: number;
    bg: string;
    color: string;
    name?: string;
    flow?: boolean;
  }[];
}) {
  return (
    <div className={matchStyles.tally}>
      <span className={matchStyles.tallyLabel}>{label}</span>
      <dl className={matchStyles.tallyList} aria-label={label}>
        {entries.map((entry) => (
          <div className={matchStyles.tallyRow} key={entry.label}>
            <dt
              className={
                entry.flow
                  ? `${matchStyles.tallyBadge} ${matchStyles.tallyBadgeFlow}`
                  : matchStyles.tallyBadge
              }
              style={
                entry.flow
                  ? { backgroundImage: entry.bg, color: entry.color }
                  : { background: entry.bg, color: entry.color }
              }
              title={entry.name}
            >
              {entry.label}
            </dt>
            <dd>{entry.count}</dd>
          </div>
        ))}
      </dl>
      {!entries.length && <span className={matchStyles.tallyEmpty}>—</span>}
    </div>
  );
}

export function SeriesStandouts({
  players,
  profiles,
  slug,
  maxMra,
  population,
  accentMode = "rank",
}: {
  players: SeriesStandoutPlayer[];
  profiles: Record<number, SeriesProfile>;
  slug?: string;
  maxMra: number;
  population: Record<StandoutMetric, (number | null)[]>;
  /**
   * Filtered views keep the original global ranks, so a podium accent would
   * claim a position the player may not hold in the current view. Use the
   * player's class colour there instead.
   */
  accentMode?: "rank" | "class";
}) {
  const tr = useAppTranslations();
  if (!players.length) return null;
  const mraLabel = tr("standout_mra");
  const mraMax = Math.max(2, maxMra);
  const mraScale = fixedDecimal(mraMax);
  const labels = standoutMetricLabels(tr);
  const bands: Record<StandoutBand, string> = {
    excellent: tr("EXCELLENT"),
    good: tr("GOOD"),
    okay: tr("OKAY"),
    poor: tr("POOR"),
  };
  return (
    <div className={styles.grid} aria-label={tr("Top rated players")}>
      {players.map((player) => {
        const profile = profiles[player.userId];
        const playerHref = slug
          ? `/players/${player.userId}?edition=${slug}`
          : `/players/${player.userId}`;
        const values: Record<StandoutMetric, number | null> = {
          wins: player.performance.wins,
          rws: player.rws,
          attendance: player.performance.attendance,
          score: player.performance.score,
          accuracy: player.performance.accuracy,
          combo: player.performance.combo,
        };
        const accent =
          accentMode === "class"
            ? player.classification
              ? {
                  color: "var(--class-color)",
                  wash:
                    "color-mix(in srgb, var(--class-color) 11%, var(--site-surface))",
                  ink: "color-mix(in srgb, var(--class-color) 50%, var(--site-foreground))",
                }
              : undefined
            : rankAccents[player.rank];
        return (
          <div key={player.userId} className={styles.cell}>
            <article
              className={matchStyles.card}
              data-layout="stacked"
              data-accent={accentMode}
              style={
                accent
                  ? ({
                      ...(classColorVars(player.classification?.category) ?? {}),
                      "--side-color": accent.color,
                      "--side-wash": accent.wash,
                      ...(accent.ink ? { "--side-ink": accent.ink } : {}),
                    } as CSSProperties)
                  : undefined
              }
            >
              <div
                className={matchStyles.identity}
                data-banner={profile?.coverUrl ? "true" : undefined}
              >
                {profile?.coverUrl && (
                  <Image
                    className={matchStyles.identityBanner}
                    src={profile.coverUrl}
                    alt=""
                    fill
                    sizes="(max-width: 960px) 90vw, 30vw"
                    unoptimized
                  />
                )}
                <Link
                  prefetch={false}
                  href={playerHref}
                  className={matchStyles.avatarLink}
                  aria-label={player.username}
                >
                  <Avatar osuId={player.userId} username={player.username} />
                </Link>
                <div className={matchStyles.name}>
                  <Link prefetch={false} href={playerHref}>
                    {player.username}
                  </Link>
                  <span className={matchStyles.team}>
                    {player.team} ·{" "}
                    {player.appearances.toLocaleString(tr.locale)}
                  </span>
                  <span className={matchStyles.pp}>
                    {profile?.pp != null
                      ? `${profile.pp.toLocaleString(tr.locale, {
                          maximumFractionDigits: 0,
                        })} ${tr("PP")}`
                      : `— ${tr("PP")}`}
                  </span>
                  <div className={matchStyles.evaluation}>
                    <PlayerClassBadge
                      classification={player.classification}
                      indices={player.indices}
                    />
                  </div>
                </div>
              </div>
              <div className={matchStyles.performance}>
                <div className={matchStyles.rating}>
                  <StandoutTally
                    label={tr("Grade")}
                    entries={player.performance.grades.map(({ grade, count }) => ({
                      label: grade,
                      count,
                      bg: gradeGradient(grade as StandoutGrade),
                      color: gradeInk(grade as StandoutGrade),
                      flow: true,
                    }))}
                  />
                  <div className={matchStyles.gauge}>
                    <div className={matchStyles.ringScale}>
                      <GaugeRing
                        value={player.mra}
                        min={0}
                        max={mraMax}
                        colors={ratingColors}
                        label={mraLabel}
                        ariaScale={`/ ${mraScale}`}
                        hideValue
                      />
                    </div>
                    <div className={matchStyles.gaugeNumber} aria-hidden="true">
                      <span>
                        <CardNumber
                          value={
                            Number.isFinite(player.mra)
                              ? fixedDecimal(player.mra)
                              : "—"
                          }
                        />
                      </span>
                    </div>
                    <span className={matchStyles.gaugeLabel}>{mraLabel}</span>
                  </div>
                  <StandoutTally
                    label={tr("standout_mods")}
                    entries={player.performance.mods
                      .filter(({ count }) => count > 0)
                      .slice(0, 5)
                      .map(({ mod, count }) => ({
                        label: mod,
                        count,
                        ...getModInfo(mod),
                      }))}
                  />
                </div>
                <dl className={matchStyles.metrics}>
                  {standoutMetrics.map((metric) => {
                    const value = values[metric];
                    const placement = standoutPlacement(
                      value,
                      population[metric],
                    );
                    const band = placement?.band;
                    const palette = band ? colors[band] : null;
                    const percentile = placement
                      ? Number((placement.position * 100).toFixed(1))
                      : null;
                    const positionLabel = placement
                      ? `${tr("Mappool percentile")}: ${percentile}% · ${bands[placement.band]}`
                      : undefined;
                    return (
                      <div
                        key={metric}
                        className={matchStyles.metric}
                        data-band={band}
                        style={
                          palette && placement
                            ? ({
                                "--stat-from": palette[0],
                                "--stat-to": palette[1],
                                "--stat-position": `${placement.position * 100}%`,
                              } as CSSProperties)
                            : undefined
                        }
                      >
                        <dt>{labels[metric]}</dt>
                        <dd
                          className={matchStyles.value}
                          title={
                            metric === "score" && value !== null
                              ? Math.round(value).toLocaleString(tr.locale)
                              : undefined
                          }
                        >
                          <CardNumber
                            value={formatStandoutMetric(
                              value,
                              metric,
                              tr.locale,
                            )}
                            smallThousands={metric === "combo"}
                          />
                        </dd>
                        <dd className={matchStyles.distribution}>
                          <div
                            className={matchStyles.track}
                            role={placement ? "meter" : undefined}
                            aria-label={
                              placement
                                ? `${labels[metric]} · ${tr("Mappool percentile")}`
                                : undefined
                            }
                            aria-valuemin={placement ? 0 : undefined}
                            aria-valuemax={placement ? 100 : undefined}
                            aria-valuenow={percentile ?? undefined}
                            aria-valuetext={positionLabel}
                            aria-hidden={placement ? undefined : true}
                            title={positionLabel}
                          >
                            {barBands.map((segment) => (
                              <span
                                key={segment}
                                className={matchStyles.segment}
                                data-active={
                                  segment === band ? "true" : undefined
                                }
                                aria-hidden="true"
                              />
                            ))}
                            {placement && (
                              <span
                                className={matchStyles.marker}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </dd>
                        <BandLabel band={band}>
                          {band
                            ? bands[band]
                            : tr("Unranked / unavailable")}
                        </BandLabel>
                      </div>
                    );
                  })}
                </dl>
              </div>
            </article>
          </div>
        );
      })}
    </div>
  );
}
