"use client";

import { useLayoutEffect, useRef, type CSSProperties } from "react";
import Image from "next/image";
import { useAppTranslations } from "@/i18n/shared";
import { RATING_COLORS, ratingColors } from "@/lib/rating-colors";
import { getModInfo } from "@/lib/mod-colors";
import type { MatchDetails } from "@/lib/match-details-model";
import {
  standoutMetrics,
  type MatchStandout,
  type StandoutBand,
  type StandoutComparison,
  type StandoutGrade,
  type StandoutMetric,
} from "@/lib/match-standouts-model";
import { Avatar } from "./avatar";
import Link from "./pending-link";
import { GaugeRing } from "./player-performance-summary";
import { PlayerClassBadge } from "./player-class-badge";
import styles from "./match-standouts.module.css";

const colors = {
  excellent: RATING_COLORS.blue,
  good: RATING_COLORS.green,
  okay: RATING_COLORS.yellow,
  poor: RATING_COLORS.red,
} as const;

const gradeColors: Record<StandoutGrade, string> = {
  SSH: "#FAFAFA",
  SS: "#FFFF00",
  SH: "#BDBDBD",
  S: "#FF9800",
  A: "#22AC38",
  B: "#00A0E9",
  C: "#9922EE",
  D: "#D32F2F",
  F: "#616161",
};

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
  }[];
}) {
  return (
    <div className={styles.tally}>
      <span className={styles.tallyLabel}>{label}</span>
      <dl className={styles.tallyList} aria-label={label}>
        {entries.map((entry) => (
          <div className={styles.tallyRow} key={entry.label}>
            <dt
              className={styles.tallyBadge}
              style={{ backgroundColor: entry.bg, color: entry.color }}
              title={entry.name}
            >
              {entry.label}
            </dt>
            <dd>{entry.count}</dd>
          </div>
        ))}
      </dl>
      {!entries.length && <span className={styles.tallyEmpty}>—</span>}
    </div>
  );
}

// Low to high: bottom third, middle third, next sixth, top sixth.
const barBands = ["poor", "okay", "good", "excellent"] as const;

export type StandoutProfile = {
  coverUrl: string | null;
  pp: number | null;
  ppEstimated: boolean;
};

const bandCenters: Record<StandoutBand, number> = {
  poor: 1 / 6,
  okay: 1 / 2,
  good: 3 / 4,
  excellent: 11 / 12,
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
    <dd ref={container} className={styles.band}>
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
      {suffix && <span className={styles.decimal}>{suffix}</span>}
    </>
  );
}

export function MatchStandouts({
  players,
  comparisons,
  profiles,
  ratings,
  teams,
  slug,
  comparing = false,
}: {
  players: (MatchStandout | null)[];
  comparisons?: (StandoutComparison | null)[];
  profiles?: Record<number, StandoutProfile>;
  ratings?: NonNullable<MatchDetails["rating"]>["players"];
  teams: { id: string; name: string }[];
  slug: string;
  comparing?: boolean;
}) {
  const tr = useAppTranslations();
  if (!players.some(Boolean)) return null;
  const mraLabel = tr("standout_mra");
  const labels: Record<StandoutMetric, string> = {
    wins: tr("Wins"),
    rws: tr("standout_rws"),
    attendance: tr("Participation rate"),
    score: tr("Average score"),
    accuracy: tr("Average accuracy"),
    combo: tr("Average combo"),
  };
  const bands: Record<StandoutBand, string> = {
    excellent: tr("EXCELLENT"),
    good: tr("GOOD"),
    okay: tr("OKAY"),
    poor: tr("POOR"),
  };
  const format = (value: number | null, metric: StandoutMetric) => {
    if (value === null) return "—";
    if (metric === "accuracy" || metric === "attendance")
      return `${(value * 100).toFixed(metric === "accuracy" ? 2 : 0)}%`;
    if (metric === "rws") return (value * 100).toFixed(2);
    if (metric === "score") {
      if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
      if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
    }
    return Math.round(value).toLocaleString(tr.locale);
  };
  return (
    <section className={styles.section} aria-label={tr("Match standouts")}>
      <header className={styles.heading}>
        <h2>{tr("Match standouts")}</h2>
        <span>{tr("Highest MRA on each team")}</span>
      </header>
      <div className={styles.cards}>
        {players.map((player, side) => {
          if (!player)
            return (
              <div key={side} className={styles.empty}>
                {tr("No approved scored games available for rating.")}
              </div>
            );
          const comparison = comparisons?.[side];
          const profile = profiles?.[player.userId];
          const evaluation = ratings?.find((p) => p.userId === player.userId);
          return (
            <article
              className={styles.card}
              data-side={side === 0 ? "home" : "away"}
              key={side}
            >
              <div
                className={styles.identity}
                data-banner={profile?.coverUrl ? "true" : undefined}
              >
                {profile?.coverUrl && (
                  <Image
                    className={styles.identityBanner}
                    src={profile.coverUrl}
                    alt=""
                    fill
                    sizes="(max-width: 928px) 40vw, 20vw"
                    unoptimized
                  />
                )}
                <Link
                  prefetch={false}
                  href={`/players/${player.userId}?edition=${slug}`}
                  className={styles.avatarLink}
                  aria-label={player.username}
                >
                  <Avatar osuId={player.userId} username={player.username} />
                </Link>
                <div className={styles.name}>
                  <Link
                    prefetch={false}
                    href={`/players/${player.userId}?edition=${slug}`}
                  >
                    {player.username}
                  </Link>
                  <span className={styles.team}>
                    {teams.find((t) => t.id === player.teamId)?.name}
                  </span>
                  <span className={styles.pp}>
                    {profile?.pp != null
                      ? `${profile.pp.toLocaleString(tr.locale, { maximumFractionDigits: 0 })} ${tr(profile.ppEstimated ? "Derived pp" : "PP")}`
                      : `— ${tr("PP")}`}
                  </span>
                  <div className={styles.evaluation}>
                    <PlayerClassBadge
                      classification={evaluation?.classification ?? null}
                      indices={evaluation}
                    />
                  </div>
                </div>
              </div>
              <div className={styles.performance}>
                <div className={styles.rating}>
                  <StandoutTally
                    label={tr("Grade")}
                    entries={player.grades.map(({ grade, count }) => ({
                      label: grade,
                      count,
                      bg: gradeColors[grade],
                      color:
                        grade === "SSH" || grade === "SS" ? "#000" : "#fff",
                    }))}
                  />
                  <div className={styles.gauge}>
                    <div className={styles.ringScale}>
                      <GaugeRing
                        value={player.mra}
                        min={0}
                        max={2}
                        colors={ratingColors}
                        label={mraLabel}
                        ariaScale="/ 2"
                        hideValue
                      />
                    </div>
                    <div className={styles.gaugeNumber} aria-hidden="true">
                      <span>
                        <CardNumber
                          value={
                            Number.isFinite(player.mra)
                              ? player.mra.toFixed(2)
                              : "—"
                          }
                        />
                      </span>
                    </div>
                    <span className={styles.gaugeLabel}>{mraLabel}</span>
                  </div>
                  <StandoutTally
                    label={tr("standout_mods")}
                    entries={player.mods
                      .filter(({ count }) => count > 0)
                      .slice(0, 5)
                      .map(({ mod, count }) => ({
                        label: mod,
                        count,
                        ...getModInfo(mod),
                      }))}
                  />
                </div>
                <dl className={styles.metrics}>
                  {standoutMetrics.map((metric) => {
                    const placement = comparison?.[metric];
                    const band = placement?.band;
                    const palette = band ? colors[band] : null;
                    const percentile = placement
                      ? Number((placement.position * 100).toFixed(1))
                      : null;
                    const positionLabel = placement
                      ? `${tr("Season percentile")}: ${percentile}% · ${bands[placement.band]}`
                      : undefined;
                    return (
                      <div
                        key={metric}
                        className={styles.metric}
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
                          className={styles.value}
                          title={
                            metric === "score" && player.metrics.score !== null
                              ? Math.round(player.metrics.score).toLocaleString(
                                  tr.locale,
                                )
                              : undefined
                          }
                        >
                          <CardNumber
                            value={format(player.metrics[metric], metric)}
                            smallThousands={metric === "combo"}
                          />
                        </dd>
                        <dd className={styles.distribution}>
                          <div
                            className={styles.track}
                            role={placement ? "meter" : undefined}
                            aria-label={
                              placement
                                ? `${labels[metric]} · ${tr("Season percentile")}`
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
                                className={styles.segment}
                                data-active={
                                  segment === band ? "true" : undefined
                                }
                                aria-hidden="true"
                              />
                            ))}
                            {placement && (
                              <span
                                className={styles.marker}
                                aria-hidden="true"
                              />
                            )}
                          </div>
                        </dd>
                        <BandLabel band={band}>
                          {band
                            ? bands[band]
                            : comparing
                              ? tr("Comparing season data…")
                              : tr("Unranked / unavailable")}
                        </BandLabel>
                      </div>
                    );
                  })}
                </dl>
              </div>
            </article>
          );
        })}
      </div>
      <p className={styles.note}>
        {tr(
          "Compared with player-match performances across this season. Equal values share the higher tier. Missing values are excluded.",
        )}
      </p>
    </section>
  );
}
