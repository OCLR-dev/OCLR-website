"use client";

import type { CSSProperties } from "react";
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

export function PlayerRatingsTable({
  players,
  slug,
  maxMra,
  compact = false,
  inRound = false,
  performances,
  playerCovers,
  extras,
  minWidth,
}: {
  players: DisplayRatingSnapshot["players"];
  slug: string;
  maxMra: number;
  compact?: boolean;
  inRound?: boolean;
  performances?: ReadonlyMap<number, MatchStandout>;
  playerCovers?: Readonly<Record<number, string | null>>;
  /** Extra identity columns used by the season leaderboard. */
  extras?: {
    team: ReadonlyMap<number, string>;
    appearances: ReadonlyMap<number, number>;
  };
  minWidth?: string;
}) {
  const tr = useAppTranslations();
  const labels = standoutMetricLabels(tr);
  const denominator = Number.isFinite(maxMra) && maxMra > 0 ? maxMra : 1;
  const mraHeader = (
    <th
      scope="col"
      data-numeric="true"
      title={
        compact
          ? undefined
          : tr(
              "MRA v4 combines 61.8% ERA and 38.2% DRA from guidance-score ratings. Higher is better. No star weighting is applied.",
            )
      }
    >
      {performances ? tr("standout_mra") : "MRA"}
    </th>
  );
  return (
    <div
      className={inRound ? styles.tableWrap : "table-scroll"}
      role="region"
      tabIndex={0}
      aria-label={tr("Player ratings; scroll horizontally")}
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
            {extras && (
              <>
                <col data-metric="team" style={{ width: "9rem" }} />
                <col data-metric="appearances" style={{ width: "4.5rem" }} />
              </>
            )}
            {matchTableMetrics.map((metric) => (
              <col key={metric} data-metric={metric} />
            ))}
            <col className={styles.matchMraColumn} />
          </colgroup>
        )}
        <thead>
          <tr>
            {!performances && <th scope="col">{tr("Rank")}</th>}
            <th scope="col">{tr("Player")}</th>
            {performances && extras && <th scope="col">{tr("Team")}</th>}
            {performances && extras && (
              <th scope="col" data-numeric="true">
                {tr("Appearances")}
              </th>
            )}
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
            ) : (
              <th scope="col" data-numeric="true">
                {"RWS"}
              </th>
            )}
            {performances && mraHeader}
          </tr>
        </thead>
        <tbody>
          {players.map((p) => {
            const pct = Number.isFinite(p.mra)
              ? Math.max(
                  0,
                  Math.min(100, Math.round((p.mra / denominator) * 100)),
                )
              : 0;
            const coverUrl = playerCovers?.[p.userId];
            const performance = performances?.get(p.userId);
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
                        <span
                          className={styles.playerRecord}
                          data-player-record="true"
                        >
                          {`${record} (${formatStandoutMetric(performance?.metrics.rws ?? null, "rws", tr.locale)})`}
                        </span>
                      </div>
                    ) : (
                      playerLink
                    )}
                  </div>
                </th>
                {performances && extras && (
                  <td>
                    <span className={styles.teamChip}>
                      {extras.team.get(p.userId) ?? "—"}
                    </span>
                  </td>
                )}
                {performances && extras && (
                  <td data-numeric="true" className={styles.secNum}>
                    {extras.appearances.get(p.userId) ?? "—"}
                  </td>
                )}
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
                ) : (
                  <td data-numeric="true" className={styles.rwsNum}>
                    {compact
                      ? fixedDecimal(p.rws * 100)
                      : p.rws.toFixed(4)}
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
