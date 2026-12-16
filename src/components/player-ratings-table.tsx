"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { Avatar } from "./avatar";
import { PlayerClassBadge } from "./player-class-badge";
import Link from "./pending-link";
import { useAppTranslations } from "@/i18n/shared";
import { fixedDecimal } from "@/lib/decimal-format";
import type { DisplayRatingSnapshot } from "@/lib/rating-snapshot";
import { classRules } from "@/lib/player-class";
import {
  standoutMetrics,
  type MatchStandout,
} from "@/lib/match-standouts-model";
import {
  formatStandoutMetric,
  standoutMetricLabels,
} from "@/lib/match-standouts-presentation";
import styles from "./round-ratings.module.css";

const matchTableMetrics = standoutMetrics.filter(
  (metric) => metric !== "wins" && metric !== "rws",
);

type SeriesMetric =
  | Exclude<(typeof standoutMetrics)[number], "wins">
  | "record"
  | "appearances";
type SeriesSortKey = SeriesMetric | "mra";

export function PlayerRatingsTable({
  players,
  slug,
  maxMra,
  teamLabel,
  compact = false,
  inRound = false,
  performances,
  playerCovers,
  extras,
  playerPp,
  minWidth,
}: {
  players: DisplayRatingSnapshot["players"];
  slug: string;
  maxMra: number;
  teamLabel?: string;
  compact?: boolean;
  inRound?: boolean;
  performances?: ReadonlyMap<number, MatchStandout>;
  playerCovers?: Readonly<Record<number, string | null>>;
  /** Extra identity data used by the season leaderboard. */
  extras?: {
    team: ReadonlyMap<number, string>;
    appearances: ReadonlyMap<number, number>;
  };
  /** Latest saved osu! pp used by the season leaderboard. */
  playerPp?: Readonly<Record<number, number | null>>;
  minWidth?: string;
}) {
  const tr = useAppTranslations();
  const labels = standoutMetricLabels(tr);
  const series = Boolean(performances && extras);
  const [seriesSortKey, setSeriesSortKey] = useState<SeriesSortKey>("mra");
  const [seriesSortDesc, setSeriesSortDesc] = useState(true);
  const seriesMetrics: { key: SeriesMetric; label: string }[] = [
    { key: "record", label: tr("W-L") },
    { key: "appearances", label: tr("Appearances") },
    { key: "rws", label: labels.rws },
    ...standoutMetrics
      .filter((metric) => metric !== "wins" && metric !== "rws")
      .map((metric) => ({ key: metric, label: labels[metric] })),
  ];
  const toggleSeriesSort = (key: SeriesSortKey) => {
    if (seriesSortKey === key) setSeriesSortDesc((prev) => !prev);
    else {
      setSeriesSortKey(key);
      setSeriesSortDesc(true);
    }
  };
  const visiblePlayers = useMemo(() => {
    if (!series) return players;
    const dir = seriesSortDesc ? -1 : 1;
    const metricVal = (
      player: DisplayRatingSnapshot["players"][number],
    ): number | null => {
      if (seriesSortKey === "mra") return player.mra;
      if (seriesSortKey === "appearances")
        return extras?.appearances.get(player.userId) ?? null;
      const perf = performances?.get(player.userId);
      if (!perf) return null;
      if (seriesSortKey === "record") return perf.metrics.wins ?? null;
      return perf.metrics[seriesSortKey] ?? null;
    };
    return [...players].sort((a, b) => {
      const av = metricVal(a);
      const bv = metricVal(b);
      if (av === null && bv === null) return a.rank - b.rank;
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * dir || a.rank - b.rank;
    });
  }, [series, players, seriesSortKey, seriesSortDesc, performances, extras]);
  const denominator = Number.isFinite(maxMra) && maxMra > 0 ? maxMra : 1;
  const mraHeader = (
    <th
      scope="col"
      data-numeric="true"
      aria-sort={
        series && seriesSortKey === "mra"
          ? seriesSortDesc
            ? "descending"
            : "ascending"
          : undefined
      }
      title={
        compact
          ? undefined
          : tr(
              "MRA v4 combines 61.8% ERA and 38.2% DRA from guidance-score ratings. Higher is better. No star weighting is applied.",
            )
      }
    >
      {series ? (
        <button
          type="button"
          className={styles.seriesSortBtn}
          onClick={() => toggleSeriesSort("mra")}
        >
          <span>{performances ? tr("standout_mra") : "MRA"}</span>
          <span
            className={styles.seriesSortArrow}
            data-active={seriesSortKey === "mra" || undefined}
            aria-hidden="true"
          >
            {seriesSortKey === "mra" ? (seriesSortDesc ? "▼" : "▲") : "↕"}
          </span>
        </button>
      ) : performances ? (
        tr("standout_mra")
      ) : (
        "MRA"
      )}
    </th>
  );
  return (
    <div
      className={`${inRound && !series ? styles.tableWrap : "table-scroll"}${
        series ? ` ${styles.scoreContainer}` : ""
      }`}
      role="region"
      tabIndex={0}
      aria-label={[teamLabel, tr("Player ratings; scroll horizontally")]
        .filter(Boolean)
        .join(" · ")}
    >
      <table
        className={
          performances
            ? `${styles.ratingTable} ${styles.matchTable}`
            : styles.ratingTable
        }
        style={minWidth ? { minWidth } : undefined}
      >
        <caption>{tr("Player ratings")}</caption>
        {performances && (
          <colgroup>
            <col />
            {series
              ? seriesMetrics.map(({ key }) => (
                  <col key={key} data-metric={key} />
                ))
              : matchTableMetrics.map((metric) => (
                  <col key={metric} data-metric={metric} />
                ))}
            <col className={styles.matchMraColumn} />
          </colgroup>
        )}
        <thead>
          <tr>
            {!performances && <th scope="col">{tr("Rank")}</th>}
            <th scope="col">{tr("Player")}</th>
            {!performances && (
              <th scope="col" data-numeric="true">
                {tr("Appearances")}
              </th>
            )}
            {!performances && <th scope="col">{tr("Player evaluation")}</th>}
            {!performances && mraHeader}
            {!compact && !performances && (
              <>
                <th scope="col" data-numeric="true">
                  {"ERA"}
                </th>
                <th scope="col" data-numeric="true">
                  {"DRA"}
                </th>
              </>
            )}
            {performances ? (
              series ? (
                seriesMetrics.map(({ key, label }) => (
                  <th
                    key={key}
                    scope="col"
                    data-numeric="true"
                    data-metric={key}
                    aria-sort={
                      seriesSortKey === key
                        ? seriesSortDesc
                          ? "descending"
                          : "ascending"
                        : undefined
                    }
                  >
                    <button
                      type="button"
                      className={styles.seriesSortBtn}
                      onClick={() => toggleSeriesSort(key)}
                    >
                      <span>{label}</span>
                      <span
                        className={styles.seriesSortArrow}
                        data-active={seriesSortKey === key || undefined}
                        aria-hidden="true"
                      >
                        {seriesSortKey === key
                          ? seriesSortDesc
                            ? "▼"
                            : "▲"
                          : "↕"}
                      </span>
                    </button>
                  </th>
                ))
              ) : (
                matchTableMetrics.map((metric) => (
                  <th
                    key={metric}
                    scope="col"
                    data-numeric="true"
                    data-metric={metric}
                  >
                    {labels[metric]}
                  </th>
                ))
              )
            ) : (
              <th scope="col" data-numeric="true">
                {"RWS"}
              </th>
            )}
            {performances && mraHeader}
          </tr>
        </thead>
        <tbody>
          {visiblePlayers.map((p) => {
            const pct = Number.isFinite(p.mra)
              ? Math.max(
                  0,
                  Math.min(100, Math.round((p.mra / denominator) * 100)),
                )
              : 0;
            const coverUrl = playerCovers?.[p.userId];
            const performance = performances?.get(p.userId);
            const pp = playerPp?.[p.userId] ?? null;
            const record =
              performance &&
              performance.metrics.wins !== null &&
              performance.losses !== null
                ? `${performance.metrics.wins}${tr("W")}-${performance.losses}${tr("L")}`
                : "—";
            const rankBadge = (
              <span
                className={styles.rankPill}
                data-rank={!performances && p.rank <= 3 ? p.rank : undefined}
                aria-label={`${tr("Rank")} ${p.rank}`}
              >
                {p.rank}
              </span>
            );
            const playerLink = (
              <Link
                prefetch={false}
                className={styles.playerLink}
                href={`/players/${p.userId}?edition=${slug}`}
                title={performances ? p.username : undefined}
              >
                {p.username}
              </Link>
            );
            const classColors = p.classification
              ? classRules[p.classification.category].colors
              : null;
            const mraCell = (
              <td
                data-numeric="true"
                className={performances ? styles.matchMraValueCell : undefined}
                data-category={
                  performances ? p.classification?.category : undefined
                }
                style={
                  performances && classColors
                    ? ({
                        "--mra-class-start": classColors[0],
                        "--mra-class-end": classColors[1],
                      } as CSSProperties)
                    : undefined
                }
              >
                <div className={styles.mraCell}>
                  <strong className={styles.mraValue}>
                    {compact ? fixedDecimal(p.mra) : p.mra.toFixed(4)}
                  </strong>
                  {!performances && (
                    <span className={styles.mraTrack} aria-hidden="true">
                      <span
                        className={styles.mraFill}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    </span>
                  )}
                </div>
              </td>
            );
            return (
              <tr
                key={p.userId}
                style={
                  performances
                    ? ({
                        "--mra-banner-width": `${pct}%`,
                        "--player-banner": coverUrl
                          ? `url(${JSON.stringify(coverUrl)})`
                          : undefined,
                      } as CSSProperties)
                    : undefined
                }
              >
                {!performances && <td>{rankBadge}</td>}
                <th scope="row">
                  {performances && (
                    <span className={styles.matchBanner} aria-hidden="true" />
                  )}
                  <div
                    className={
                      performances
                        ? `${styles.playerCell} ${styles.matchPlayerCell}`
                        : styles.playerCell
                    }
                  >
                    {performances ? (
                      <div className={styles.matchPlayerAvatar}>
                        <Avatar osuId={p.userId} username={p.username} />
                        {rankBadge}
                      </div>
                    ) : (
                      <Avatar osuId={p.userId} username={p.username} />
                    )}
                    {performances ? (
                      <div className={styles.matchPlayerInfo}>
                        <div className={styles.matchPlayerHeading}>
                          {playerLink}
                          <PlayerClassBadge
                            classification={p.classification}
                            indices={p}
                          />
                        </div>
                        {series ? (
                          <div className={styles.playerMeta}>
                            <span
                              className={styles.playerPp}
                              data-player-pp="true"
                            >
                              {pp != null
                                ? `${pp.toLocaleString(tr.locale, {
                                    maximumFractionDigits: 0,
                                  })} ${tr("PP")}`
                                : `— ${tr("PP")}`}
                            </span>
                            <span
                              className={styles.teamChip}
                              data-player-team="true"
                            >
                              {extras?.team.get(p.userId) ?? "—"}
                            </span>
                          </div>
                        ) : (
                          <span
                            className={styles.playerRecord}
                            data-player-record="true"
                          >
                            {`${record} (${formatStandoutMetric(performance?.metrics.rws ?? null, "rws", tr.locale)})`}
                          </span>
                        )}
                      </div>
                    ) : (
                      playerLink
                    )}
                  </div>
                </th>
                {!performances && (
                  <td data-numeric="true" className={styles.secNum}>
                    {p.appearances}
                  </td>
                )}
                {!performances && (
                  <td>
                    <PlayerClassBadge
                      classification={p.classification}
                      indices={p}
                    />
                  </td>
                )}
                {!performances && mraCell}
                {!compact && !performances && (
                  <>
                    <td data-numeric="true" className={styles.secNum}>
                      {p.era.toFixed(4)}
                    </td>
                    <td data-numeric="true" className={styles.secNum}>
                      {p.dra.toFixed(4)}
                    </td>
                  </>
                )}
                {performances ? (
                  series ? (
                    seriesMetrics.map(({ key }) => {
                      if (key === "record") {
                        const wins = performance?.metrics.wins ?? null;
                        const losses = performance?.losses ?? null;
                        return (
                          <td
                            key={key}
                            data-numeric="true"
                            data-metric={key}
                            className={styles.secNum}
                          >
                            {wins === null && losses === null ? (
                              "—"
                            ) : (
                              <span className={styles.wlPill}>
                                <span className={styles.wlWin}>
                                  {wins ?? 0}
                                  {tr("W")}
                                </span>
                                <span aria-hidden="true">-</span>
                                <span className={styles.wlLoss}>
                                  {losses ?? 0}
                                  {tr("L")}
                                </span>
                              </span>
                            )}
                          </td>
                        );
                      }
                      if (key === "appearances") {
                        const appearances =
                          extras?.appearances.get(p.userId) ?? null;
                        return (
                          <td
                            key={key}
                            data-numeric="true"
                            data-metric={key}
                            className={styles.secNum}
                          >
                            {appearances === null
                              ? "—"
                              : appearances.toLocaleString(tr.locale)}
                          </td>
                        );
                      }
                      const value = performance?.metrics[key] ?? null;
                      return (
                        <td
                          key={key}
                          data-numeric="true"
                          data-metric={key}
                          className={styles.secNum}
                          title={
                            key === "score" && value !== null
                              ? Math.round(value).toLocaleString(tr.locale)
                              : undefined
                          }
                        >
                          {key === "score" && value !== null ? (
                            <>
                              <span className={styles.scoreFull}>
                                {Math.round(value).toLocaleString(tr.locale)}
                              </span>
                              <span className={styles.scoreShort}>
                                {formatStandoutMetric(value, key, tr.locale)}
                              </span>
                            </>
                          ) : (
                            formatStandoutMetric(value, key, tr.locale)
                          )}
                        </td>
                      );
                    })
                  ) : (
                    matchTableMetrics.map((metric) => {
                      const value = performance?.metrics[metric] ?? null;
                      return (
                        <td
                          key={metric}
                          data-numeric="true"
                          data-metric={metric}
                          className={styles.secNum}
                          title={
                            metric === "score" && value !== null
                              ? Math.round(value).toLocaleString(tr.locale)
                              : undefined
                          }
                        >
                          {formatStandoutMetric(value, metric, tr.locale)}
                        </td>
                      );
                    })
                  )
                ) : (
                  <td data-numeric="true" className={styles.rwsNum}>
                    {compact ? fixedDecimal(p.rws * 100) : p.rws.toFixed(4)}
                  </td>
                )}
                {performances && mraCell}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
