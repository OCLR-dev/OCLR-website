"use client";
import controls from "./compact-controls.module.css";
import { useMemo, useState } from "react";
import { Avatar } from "./avatar";
import { PlayerClassBadge } from "./player-class-badge";
import { useAppTranslations } from "@/i18n/shared";
import { awardTierLabel } from "@/lib/award-tiers";
import {
  defaultAwardThresholds,
  type AwardThresholds,
  awardValue,
  isMraPolicy,
  type AwardCandidate,
} from "@/lib/award-model";
import styles from "./award-table.module.css";

type CandidateFilter = "all" | "winners" | "mvp" | "rookie";

export function AwardTable({
  candidates,
  mvp,
  mip,
  rookie,
  thresholds = defaultAwardThresholds,
  explain = false,
  policy = "relative-game-mean-v1",
  weekNumber,
  filterable = false,
}: {
  candidates: (AwardCandidate & { username: string })[];
  mvp: number[];
  mip: number[];
  rookie: number[];
  thresholds?: AwardThresholds;
  explain?: boolean;
  policy?: string;
  weekNumber?: number;
  filterable?: boolean;
}) {
  const tr = useAppTranslations();
  const [filter, setFilter] = useState<CandidateFilter>("all");
  const [search, setSearch] = useState("");

  const winnerIds = useMemo(
    () => new Set([...mvp, ...mip, ...rookie]),
    [mvp, mip, rookie],
  );

  const counts = useMemo(() => {
    let winners = 0;
    let mvpEligible = 0;
    let rookieEligible = 0;
    for (const row of candidates) {
      if (winnerIds.has(row.userId)) winners++;
      if (row.appearances >= thresholds.mvp) mvpEligible++;
      if (row.tier !== null && row.tier >= thresholds.rookieTier)
        rookieEligible++;
    }
    return {
      all: candidates.length,
      winners,
      mvp: mvpEligible,
      rookie: rookieEligible,
    };
  }, [candidates, winnerIds, thresholds]);

  const rankedRows = useMemo(
    () => candidates.map((row, index) => ({ row, rank: index + 1 })),
    [candidates],
  );

  const maxPerformance = useMemo(
    () =>
      candidates.reduce(
        (best, row) => (row.performance > best ? row.performance : best),
        0,
      ),
    [candidates],
  );

  const visibleRows = useMemo(() => {
    if (!filterable) return rankedRows;
    const needle = search.trim().toLowerCase();
    return rankedRows.filter(({ row }) => {
      if (
        needle &&
        !`${row.username} ${row.userId}`.toLowerCase().includes(needle)
      ) {
        return false;
      }
      if (filter === "winners") return winnerIds.has(row.userId);
      if (filter === "mvp") return row.appearances >= thresholds.mvp;
      if (filter === "rookie")
        return row.tier !== null && row.tier >= thresholds.rookieTier;
      return true;
    });
  }, [filterable, rankedRows, search, filter, winnerIds, thresholds]);

  const isMipWeek = weekNumber === undefined || weekNumber >= 2;

  return (
    <div className={styles.wrapper}>
      {filterable && candidates.length > 0 && (
        <div className={`${styles.toolbar} ${controls.fields}`}>
          <div
            className={styles.filterChips}
            role="group"
            aria-label={tr("Filter weekly candidates")}
          >
            {(
              [
                ["all", tr("All"), counts.all],
                ["winners", tr("Award winners"), counts.winners],
                [
                  "mvp",
                  tr("MVP threshold ({count}+)", { count: thresholds.mvp }),
                  counts.mvp,
                ],
                [
                  "rookie",
                  tr("Rookie pool (T{tier}+)", { tier: thresholds.rookieTier }),
                  counts.rookie,
                ],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                className={styles.chip}
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
              >
                <span>{label}</span>
                <span className={styles.chipCount}>{count}</span>
              </button>
            ))}
          </div>
          <input
            type="search"
            className={styles.searchInput}
            aria-label={tr("Filter players in this week")}
            placeholder={tr("Filter players in this week")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      )}
      <div className={`table-scroll ${styles.tableScroll}`}>
        <table className={`award-table ${styles.table}`}>
          <thead>
            <tr>
              <th>{tr("Player")}</th>
              <th>{tr("Tier")}</th>
              <th className={styles.num}>{tr("Appearances")}</th>
              <th className={styles.num}>{tr("Weekly performance")}</th>
              {isMraPolicy(policy) && <th>{tr("Player evaluation")}</th>}
              <th className={styles.num}>{tr("Previous week")}</th>
              <th className={styles.num}>{tr("Improvement")}</th>
              <th>{tr("Awards")}</th>
              {explain && <th>{tr("Eligibility")}</th>}
            </tr>
          </thead>
          <tbody>
            {visibleRows.map(({ row, rank }) => {
              const rowAwards = (
                [
                  ["mvp", "MVP", mvp],
                  ["mip", "MIP", mip],
                  ["rookie", tr("Best Rookie"), rookie],
                ] as const
              ).flatMap(([kind, name, ids]) =>
                ids.includes(row.userId)
                  ? [
                      {
                        kind,
                        label: `${name}${ids.length > 1 ? ` (${tr("Tied")})` : ""}`,
                      },
                    ]
                  : [],
              );
              const isWinner = rowAwards.length > 0;
              const tierKind =
                row.tier === 0
                  ? "captain"
                  : row.tier !== null && row.tier >= thresholds.rookieTier
                    ? "rookie"
                    : row.tier !== null
                      ? "drafted"
                      : "none";
              const tierText = awardTierLabel(row.tier);
              const mvpPass = row.appearances >= thresholds.mvp;
              const mipPass =
                isMipWeek &&
                row.appearances >= thresholds.mip &&
                row.previousAppearances >= thresholds.mip &&
                row.improvement !== null &&
                row.improvement > 0;
              const rookiePass =
                row.appearances >= thresholds.rookie &&
                row.tier !== null &&
                row.tier >= thresholds.rookieTier;

              return (
                <tr key={row.userId} data-winner={isWinner || undefined}>
                  <th scope="row">
                    <div className={styles.playerCell}>
                      <span
                        className={styles.rankNum}
                        data-top={rank <= 3 ? String(rank) : undefined}
                      >
                        {rank}
                      </span>
                      <Avatar osuId={row.userId} username={row.username} />
                      <a
                        className={styles.playerLink}
                        href={`https://osu.ppy.sh/users/${row.userId}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {row.username}
                      </a>
                    </div>
                  </th>
                  <td>
                    <span className={styles.tierBadge} data-tier={tierKind}>
                      {tierText}
                    </span>
                  </td>
                  <td className={styles.num}>{row.appearances}</td>
                  <td className={`${styles.num} ${styles.perfValue}`}>
                    <div className={styles.perfStack}>
                      <span>{awardValue(row.performance, policy)}</span>
                      {maxPerformance > 0 && row.performance > 0 && (
                        <span
                          className={styles.perfBarTrack}
                          aria-hidden="true"
                        >
                          <span
                            className={styles.perfBarFill}
                            style={{
                              width: `${Math.max(
                                10,
                                Math.min(
                                  100,
                                  Math.round(
                                    (row.performance / maxPerformance) * 100,
                                  ),
                                ),
                              )}%`,
                            }}
                          />
                        </span>
                      )}
                    </div>
                  </td>
                  {isMraPolicy(policy) && (
                    <td>
                      <PlayerClassBadge
                        classification={row.ratingClass ?? null}
                        indices={row.rating}
                      />
                    </td>
                  )}
                  <td className={styles.num}>
                    {row.previousPerformance === null
                      ? "—"
                      : `${awardValue(row.previousPerformance, policy)} (${row.previousAppearances})`}
                  </td>
                  <td className={styles.num}>
                    {row.improvement === null ? (
                      "—"
                    ) : (
                      <span
                        className={
                          row.improvement > 0
                            ? styles.deltaPositive
                            : styles.deltaNegative
                        }
                      >
                        {isMraPolicy(policy)
                          ? `${row.improvement > 0 ? "+" : ""}${awardValue(row.improvement, policy)}`
                          : tr("{value0} percentage points", {
                              value0: `${row.improvement > 0 ? "+" : ""}${(row.improvement / 10_000_000).toFixed(7)}`,
                            })}
                      </span>
                    )}
                  </td>
                  <td>
                    {rowAwards.length > 0 ? (
                      <div className={styles.awardPills}>
                        {rowAwards.map((award) => (
                          <span
                            key={award.kind}
                            className={styles.awardPill}
                            data-award={award.kind}
                          >
                            {award.label}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  {explain && (
                    <td>
                      <div className={styles.eligStack}>
                        <span
                          className={styles.eligChip}
                          data-pass={mvpPass}
                          title={tr("MVP · {value0}/{count} appearances", {
                            count: thresholds.mvp,
                            value0: row.appearances,
                          })}
                        >
                          <span aria-hidden="true">{mvpPass ? "✓" : "·"}</span>
                          <span>
                            {"MVP"} {row.appearances}/{thresholds.mvp}
                          </span>
                        </span>
                        <span
                          className={styles.eligChip}
                          data-pass={mipPass}
                          title={tr(
                            "MIP · {value0}/{count} this week, {value1}/{count} last week, positive gain required",
                            {
                              value0: row.appearances,
                              value1: row.previousAppearances,
                              count: thresholds.mip,
                            },
                          )}
                        >
                          <span aria-hidden="true">{mipPass ? "✓" : "·"}</span>
                          <span>
                            {"MIP"} {row.appearances}/{thresholds.mip} ·{" "}
                            {row.previousAppearances}/{thresholds.mip}
                          </span>
                        </span>
                        <span
                          className={styles.eligChip}
                          data-pass={rookiePass}
                          title={tr(
                            "Rookie · {value0}/{count} appearances, T{tier}+ required",
                            {
                              count: thresholds.rookie,
                              tier: thresholds.rookieTier,
                              value0: row.appearances,
                            },
                          )}
                        >
                          <span aria-hidden="true">
                            {rookiePass ? "✓" : "·"}
                          </span>
                          <span>
                            {tr("Best Rookie")} {row.appearances}/
                            {thresholds.rookie} · {tierText}
                          </span>
                        </span>
                      </div>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {!candidates.length ? (
          <p className={`muted ${styles.emptyRow}`}>
            {tr("No eligible appearances in this week.")}
          </p>
        ) : (
          !visibleRows.length && (
            <p className={`muted ${styles.emptyRow}`}>
              {tr("No matching players in this week.")}
            </p>
          )
        )}
      </div>
    </div>
  );
}
