import { useLayoutEffect, useRef, type CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { RATING_COLORS, ratingColors } from "@/lib/rating-colors";
import { gradeGradient, gradeInk } from "@/lib/grade-colors";
import { getModInfo } from "@/lib/mod-colors";
import { fixedDecimal } from "@/lib/decimal-format";
import {
  standoutMetrics,
  type MatchStandout,
  type StandoutBand,
  type StandoutGrade,
  type StandoutMetric,
  type StandoutPlacement,
} from "@/lib/match-standouts-model";
import {
  formatStandoutMetric,
  standoutMetricLabels,
} from "@/lib/match-standouts-presentation";
import type { SeriesPerformance } from "@/lib/season-series-model";
import { GaugeRing } from "./player-performance-summary";
import styles from "./match-standouts.module.css";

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
    <div className={styles.tally}>
      <span className={styles.tallyLabel}>{label}</span>
      <dl className={styles.tallyList} aria-label={label}>
        {entries.map((entry) => (
          <div className={styles.tallyRow} key={entry.label}>
            <dt
              className={
                entry.flow
                  ? `${styles.tallyBadge} ${styles.tallyBadgeFlow}`
                  : styles.tallyBadge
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
      {!entries.length && <span className={styles.tallyEmpty}>—</span>}
    </div>
  );
}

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

const colors = {
  excellent: RATING_COLORS.blue,
  good: RATING_COLORS.green,
  okay: RATING_COLORS.yellow,
  poor: RATING_COLORS.red,
} as const;

// Low to high: bottom third, middle third, next sixth, top sixth.
const barBands = ["poor", "okay", "good", "excellent"] as const;

export function StandoutPerformance({
  mra,
  mraMax,
  tallies,
  metrics,
  placementFor,
  fallbackLabel,
}: {
  mra: number;
  mraMax: number;
  tallies: Pick<SeriesPerformance, "grades" | "mods">;
  metrics: MatchStandout["metrics"];
  placementFor: (
    metric: StandoutMetric,
  ) => StandoutPlacement | null | undefined;
  fallbackLabel?: string;
}) {
  const tr = useAppTranslations();
  const mraLabel = tr("standout_mra");
  const mraScale = fixedDecimal(mraMax);
  const labels = standoutMetricLabels(tr);
  const bands: Record<StandoutBand, string> = {
    excellent: tr("EXCELLENT"),
    good: tr("GOOD"),
    okay: tr("OKAY"),
    poor: tr("POOR"),
  };
  return (
    <div className={styles.performance}>
      <div className={styles.rating}>
        <StandoutTally
          label={tr("Grade")}
          entries={tallies.grades.map(({ grade, count }) => ({
            label: grade,
            count,
            bg: gradeGradient(grade as StandoutGrade),
            color: gradeInk(grade as StandoutGrade),
            flow: true,
          }))}
        />
        <div className={styles.gauge}>
          <div className={styles.ringScale}>
            <GaugeRing
              value={mra}
              min={0}
              max={mraMax}
              colors={ratingColors}
              label={mraLabel}
              ariaScale={`/ ${mraScale}`}
              hideValue
            />
          </div>
          <div className={styles.gaugeNumber} aria-hidden="true">
            <span>
              <CardNumber
                value={Number.isFinite(mra) ? fixedDecimal(mra) : "—"}
              />
            </span>
          </div>
          <span className={styles.gaugeLabel}>{mraLabel}</span>
        </div>
        <StandoutTally
          label={tr("standout_mods")}
          entries={tallies.mods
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
          const value = metrics[metric];
          const placement = placementFor(metric);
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
                  metric === "score" && value !== null
                    ? Math.round(value).toLocaleString(tr.locale)
                    : undefined
                }
              >
                <CardNumber
                  value={formatStandoutMetric(value, metric, tr.locale)}
                  smallThousands={metric === "combo"}
                />
              </dd>
              <dd className={styles.distribution}>
                <div
                  className={styles.track}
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
                      className={styles.segment}
                      data-active={segment === band ? "true" : undefined}
                      aria-hidden="true"
                    />
                  ))}
                  {placement && (
                    <span className={styles.marker} aria-hidden="true" />
                  )}
                </div>
              </dd>
              <BandLabel band={band}>
                {band
                  ? bands[band]
                  : (fallbackLabel ?? tr("Unranked / unavailable"))}
              </BandLabel>
            </div>
          );
        })}
      </dl>
    </div>
  );
}
