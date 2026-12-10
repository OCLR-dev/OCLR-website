"use client";

import { useId, useMemo } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { LeaderboardSortToolbar } from "./leaderboard-sort-toolbar";
import { LeaderboardViewControl, useLeaderboardView } from "./leaderboard-view";
import { useLeaderboardList, type LeaderboardSort } from "./use-leaderboard-list";
import {
  BeatmapRankCard,
  beatmapRankPoolLabel,
  type BeatmapRankCardData,
} from "./beatmap-rank-card";
import { BeatmapCover } from "./beatmap-cover";
import { starColor } from "@/lib/beatmap-star-color";
import { useCopyFeedback } from "./use-copy-feedback";
import { formatStat } from "@/lib/stat-format";
import styles from "./player-leaderboard-cards.module.css";
import compactStyles from "./beatmap-leaderboard-cards.module.css";

type SortKey =
  | "beatmapId"
  | "title"
  | "fittedStars"
  | "fittedOffset"
  | "stars"
  | "picks"
  | "bans"
  | "plays"
  | "averageAccuracy"
  | "averageCombo";

type Sort = LeaderboardSort<SortKey>;
type Ranked = {
  map: BeatmapRankCardData;
  rank: number;
};

export type BeatmapLeaderboardColumn = {
  key: SortKey;
  label: string;
};

const DEFAULT_SORT: Sort = { key: "picks", dir: "desc" };

function numericValue(map: BeatmapRankCardData, key: SortKey) {
  switch (key) {
    case "fittedStars":
      return map.fittedStars;
    case "fittedOffset":
      return map.fittedOffset;
    case "stars":
      return map.stars;
    case "picks":
      return map.picks;
    case "bans":
      return map.bans;
    case "plays":
      return map.plays;
    case "averageAccuracy":
      return map.averageAccuracy;
    case "averageCombo":
      return map.averageCombo;
    default:
      return null;
  }
}

function compareRows(left: Ranked, right: Ranked, sort: Sort) {
  const direction = sort.dir === "desc" ? -1 : 1;
  if (sort.key === "beatmapId")
    return (left.map.beatmapId - right.map.beatmapId) * direction;
  if (sort.key === "title")
    return left.map.title.localeCompare(right.map.title) * direction;
  const a = numericValue(left.map, sort.key);
  const b = numericValue(right.map, sort.key);
  // Missing values stay at the end for either direction.
  if (a === null && b === null) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return (a - b) * direction;
}

function BeatmapIdCopyButton({ beatmapId }: { beatmapId: number }) {
  const tr = useAppTranslations();
  const { copyState, copyText } = useCopyFeedback();

  const feedback =
    copyState === "copied"
      ? tr("Beatmap ID copied.")
      : copyState === "failed"
        ? tr("Could not copy the beatmap ID.")
        : "";

  return (
    <>
      <button
        type="button"
        className={compactStyles.bidCopy}
        title={feedback || tr("Copy beatmap ID")}
        aria-label={`${tr("Copy beatmap ID")}: ${beatmapId}`}
        onClick={() => void copyText(String(beatmapId))}
      >
        {copyState === "copied" ? tr("Copied") : beatmapId}
      </button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
      {copyState === "failed" && (
        <span className={compactStyles.copyError}>{feedback}</span>
      )}
    </>
  );
}

/** Compact table keeps at most 20 artist characters plus an ellipsis. */
function compactArtist(artist: string) {
  const characters = Array.from(artist);
  return characters.length > 23
    ? `${characters.slice(0, 20).join("")}...`
    : artist;
}

/** Fitted-difficulty text stays black below four stars and white above. */
function fittedInk(stars: number | null) {
  return stars !== null && Number.isFinite(stars) && stars >= 4
    ? "#ffffff"
    : "#000000";
}

/** Match the muted ink used for zero values in the other leaderboards. */
function isZeroValue(map: BeatmapRankCardData, key: SortKey) {
  const text = compactValue(map, key);
  return text === "0" || text === "0%";
}

/** Keep the same precision, missing values and signed offset as the cards. */
function compactValue(map: BeatmapRankCardData, key: SortKey) {
  const value = numericValue(map, key);
  if (value === null || !Number.isFinite(value)) return "—";
  if (key === "fittedOffset") {
    if (Math.abs(value) < 0.005) return "0";
    return `${value > 0 ? "+" : "−"}${formatStat(Math.abs(value), 2).text}`;
  }
  if (key === "averageAccuracy") return formatStat(value * 100, 2, "%").text;
  return formatStat(value, key === "stars" || key === "fittedStars" ? 2 : 0)
    .text;
}

export function BeatmapLeaderboardCards({
  maps,
  columns: providedColumns,
  defaultSort = DEFAULT_SORT,
  ariaLabel,
}: {
  maps: BeatmapRankCardData[];
  columns?: BeatmapLeaderboardColumn[];
  defaultSort?: Sort;
  ariaLabel?: string;
}) {
  const tr = useAppTranslations();
  const { boardRef, hasHeadingControls, view, setView } = useLeaderboardView();
  const { activeSort, visibleCount, hasMore, sentinelRef, loadMore, toggleSort } =
    useLeaderboardList(defaultSort, maps.length, view);
  const sortDescriptionId = useId();

  const columns: BeatmapLeaderboardColumn[] = providedColumns ?? [
    { key: "title", label: tr("Beatmap") },
    { key: "fittedStars", label: tr("Fitted difficulty") },
    { key: "stars", label: tr("Beatmap difficulty") },
    { key: "fittedOffset", label: tr("Offset") },
    { key: "picks", label: tr("Picks") },
    { key: "bans", label: tr("Bans") },
    { key: "plays", label: tr("Plays") },
    { key: "averageAccuracy", label: tr("Average accuracy") },
    { key: "averageCombo", label: tr("Average combo") },
  ];

  const tableColumns = columns;

  const sorted = useMemo(() => {
    const ranked: Ranked[] = maps.map((map) => ({ map, rank: map.rank }));
    return [...ranked]
      .sort(
        (a, b) =>
          compareRows(a, b, activeSort) ||
          a.rank - b.rank ||
          a.map.beatmapId - b.map.beatmapId,
      )
      .map((entry, index) => ({ ...entry, rank: index + 1 }));
  }, [maps, activeSort]);

  const shown = sorted.slice(0, visibleCount);

  return (
    <div ref={boardRef} className={styles.board}>
      <span id={sortDescriptionId} className="sr-only" role="status">
        {activeSort.dir === "asc"
          ? tr("Sorted ascending")
          : tr("Sorted descending")}
      </span>
      {!hasHeadingControls && (
        <div className={styles.viewToolbar}>
          <LeaderboardViewControl
            view={view}
            setView={setView}
            className={styles.viewControl}
          />
        </div>
      )}
      {view === "cards" ? (
        <>
          <LeaderboardSortToolbar
            columns={columns}
            label={ariaLabel ?? tr("Beatmap leaderboard")}
          >
            {(column) => {
              const active = activeSort.key === column.key;
              const ascending = active && activeSort.dir === "asc";
              const descending = active && activeSort.dir === "desc";
              return (
                <button
                  type="button"
                  className={styles.sortButton}
                  data-active={active || undefined}
                  aria-pressed={active}
                  aria-describedby={active ? sortDescriptionId : undefined}
                  onClick={() => toggleSort(column.key)}
                >
                  <span
                    className={styles.arrow}
                    data-active={ascending || undefined}
                    aria-hidden="true"
                  >
                    ▲
                  </span>
                  <span className={styles.label}>{column.label}</span>
                  <span
                    className={styles.arrow}
                    data-active={descending || undefined}
                    aria-hidden="true"
                  >
                    ▼
                  </span>
                </button>
              );
            }}
          </LeaderboardSortToolbar>
          <div className={styles.list}>
            {shown.map(({ map }) => (
              <BeatmapRankCard key={map.beatmapId} map={map} />
            ))}
          </div>
        </>
      ) : (
        <div className={`table-scroll ${styles.tableScroll}`}>
          <table
            className={`${styles.table} ${compactStyles.table}`}
            aria-label={ariaLabel ?? tr("Beatmap leaderboard")}
          >
            <colgroup>
              <col className={styles.rankColumn} />
              {tableColumns.map((column) => (
                <col key={column.key} data-column={column.key} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th
                  scope="col"
                  className={styles.rankCell}
                  data-align="center"
                >
                  #
                </th>
                {tableColumns.map((column) => {
                  const active = activeSort.key === column.key;
                  return (
                    <th
                      key={column.key}
                      scope="col"
                      data-column={column.key}
                      data-align={
                        column.key === "title" ? undefined : "center"
                      }
                      className={
                        column.key === "title" ? styles.playerCell : undefined
                      }
                      aria-sort={
                        active
                          ? activeSort.dir === "asc"
                            ? "ascending"
                            : "descending"
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        className={styles.tableSort}
                        onClick={() => toggleSort(column.key)}
                      >
                        <span>{column.label}</span>
                        {active && (
                          <span
                            className={styles.tableArrow}
                            aria-hidden="true"
                          >
                            {activeSort.dir === "asc" ? "▲" : "▼"}
                          </span>
                        )}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ map, rank }) => (
                <tr key={map.beatmapId}>
                  <td className={styles.rankCell} data-align="center">
                    {rank}
                  </td>
                  {tableColumns.map((column) => {
                    if (column.key === "title") {
                      const poolLabel = beatmapRankPoolLabel(map, tr);
                      const fullTitle = `${map.artist ? `${map.artist} - ` : ""}${map.title}${map.difficulty ? ` [${map.difficulty}]` : ""}`;
                      return (
                        <th
                          key={column.key}
                          scope="row"
                          className={styles.playerCell}
                          data-column={column.key}
                        >
                          <div className={compactStyles.identity}>
                            <BeatmapCover
                              setId={map.beatmapSetId}
                              compact
                              variant="thumbnail"
                              preview
                            />
                            <div className={compactStyles.mapText}>
                              <a
                                href={`https://osu.ppy.sh/beatmaps/${map.beatmapId}`}
                                target="_blank"
                                rel="noreferrer"
                                title={fullTitle}
                              >
                                {map.artist && (
                                  <span className={compactStyles.artist}>
                                    {compactArtist(map.artist)} -{" "}
                                  </span>
                                )}
                                <strong className={compactStyles.title}>
                                  {map.title}
                                </strong>
                                {map.difficulty && (
                                  <span className={compactStyles.diff}>
                                    {" "}
                                    [{map.difficulty}]
                                  </span>
                                )}
                              </a>
                              <span title={`${map.beatmapId} · ${poolLabel}`}>
                                <BeatmapIdCopyButton
                                  beatmapId={map.beatmapId}
                                />
                                {" · "}
                                {poolLabel}
                              </span>
                            </div>
                          </div>
                        </th>
                      );
                    }
                    return (
                      <td
                        key={column.key}
                        data-column={column.key}
                        data-align="center"
                        data-active={activeSort.key === column.key || undefined}
                        data-zero={
                          isZeroValue(map, column.key) ? "true" : undefined
                        }
                        data-special-value={
                          column.key === "fittedStars" ? "true" : undefined
                        }
                        className={
                          column.key === "fittedStars"
                            ? compactStyles.fittedCell
                            : undefined
                        }
                        style={
                          column.key === "fittedStars"
                            ? {
                                backgroundColor: starColor(map.fittedStars),
                                color: fittedInk(map.fittedStars),
                              }
                            : undefined
                        }
                      >
                        {compactValue(map, column.key)}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {hasMore ? (
        <div ref={sentinelRef} className={styles.loadMore}>
          <button
            type="button"
            className="secondary"
            onClick={loadMore}
          >
            {tr("Load more")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
