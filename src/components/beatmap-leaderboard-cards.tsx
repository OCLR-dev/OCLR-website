"use client";

import { useMemo, type CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { AppTranslator } from "@/i18n/translate";
import {
  LeaderboardSortHeader,
  LeaderboardSortToolbar,
} from "./leaderboard-sort-toolbar";
import { useLeaderboardView } from "./leaderboard-view";
import {
  useLeaderboardList,
  type LeaderboardSort,
} from "./use-leaderboard-list";
import {
  BeatmapRankCard,
  beatmapRankPoolLabel,
  beatmapStatBandColor,
  type BeatmapRankCardData,
  type BeatmapStatKey,
} from "./beatmap-rank-card";
import { BeatmapCover } from "./beatmap-cover";
import { starColor, starInk } from "@/lib/beatmap-star-color";
import { slotModInfo } from "@/lib/mod-colors";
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

const HEATMAP_KEYS: ReadonlySet<SortKey> = new Set<BeatmapStatKey>([
  "picks",
  "bans",
  "plays",
  "averageAccuracy",
  "averageCombo",
]);

function podiumRank(rank: number) {
  return rank === 1 ? "1" : rank === 2 ? "2" : rank === 3 ? "3" : undefined;
}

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

function cellHeatColor(map: BeatmapRankCardData, key: SortKey): string | null {
  if (!HEATMAP_KEYS.has(key)) return null;
  if (isZeroValue(map, key)) return null;
  const value = numericValue(map, key);
  if (value === null || !Number.isFinite(value)) return null;
  const pos = map.statPositions[key as BeatmapStatKey] ?? null;
  if (pos === null || !Number.isFinite(pos)) return null;
  return beatmapStatBandColor(key as BeatmapStatKey, value, pos);
}

function resolveBeatmapGroups(
  tableColumns: readonly BeatmapLeaderboardColumn[],
  tr: AppTranslator,
): { groups: { label: string; span: number }[]; starts: Set<SortKey> } | null {
  if (tableColumns.length < 2 || tableColumns[0].key !== "title") return null;
  const rest = tableColumns.slice(1).map((col) => col.key);
  const templates: { label: string; keys: readonly SortKey[] }[] = [
    { label: tr("Difficulty"), keys: ["fittedStars", "stars", "fittedOffset"] },
    { label: tr("Draft & plays"), keys: ["picks", "bans", "plays"] },
    { label: tr("Averages"), keys: ["averageAccuracy", "averageCombo"] },
  ];
  const groups: { label: string; span: number }[] = [];
  const starts = new Set<SortKey>();
  let cursor = 0;
  for (const template of templates) {
    let span = 0;
    const firstIndex = cursor;
    while (cursor < rest.length && template.keys.includes(rest[cursor])) {
      span += 1;
      cursor += 1;
    }
    if (span > 0) {
      starts.add(rest[firstIndex]);
      groups.push({ label: template.label, span });
    }
  }
  if (cursor !== rest.length || groups.length < 2) return null;
  return { groups, starts };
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
  const { boardRef, ...display } = useLeaderboardView();
  const {
    activeSort,
    visibleCount,
    hasMore,
    sentinelRef,
    loadMore,
    toggleSort,
  } = useLeaderboardList(defaultSort, maps.length, display.view);
  const label = ariaLabel ?? tr("Beatmap leaderboard");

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
  const grouped = resolveBeatmapGroups(tableColumns, tr);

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
      <LeaderboardSortToolbar
        columns={columns}
        label={label}
        display={display}
        activeSort={activeSort}
        toggleSort={toggleSort}
      />
      {display.view === "cards" ? (
        <div className={styles.list}>
          {shown.map(({ map }) => (
            <BeatmapRankCard
              key={map.beatmapId}
              map={map}
              activeSortKey={activeSort.key}
            />
          ))}
        </div>
      ) : (
        <div className={`table-scroll ${styles.tableScroll}`}>
          <table
            className={`${styles.table} ${compactStyles.table}`}
            aria-label={label}
          >
            <colgroup>
              <col className={styles.rankColumn} />
              {tableColumns.map((column) => (
                <col key={column.key} data-column={column.key} />
              ))}
            </colgroup>
            <thead>
              {grouped && (
                <tr className={styles.groupRow}>
                  <th
                    scope="col"
                    className={styles.rankCell}
                    aria-hidden="true"
                  />
                  <th
                    scope="col"
                    className={styles.playerCell}
                    data-column="title"
                    aria-hidden="true"
                  />
                  {grouped.groups.map((group) => (
                    <th
                      key={group.label}
                      scope="colgroup"
                      colSpan={group.span}
                      className={styles.groupHeading}
                    >
                      {group.label}
                    </th>
                  ))}
                </tr>
              )}
              <tr>
                <th scope="col" className={styles.rankCell} data-align="center">
                  #
                </th>
                {tableColumns.map((column) => (
                  <LeaderboardSortHeader
                    key={column.key}
                    column={column}
                    activeSort={activeSort}
                    toggleSort={toggleSort}
                    align={column.key === "title" ? undefined : "center"}
                    nameColumn={column.key === "title"}
                    groupStart={grouped?.starts.has(column.key)}
                    showInactiveArrow
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ map, rank }) => {
                const mod = slotModInfo(map.slot);
                return (
                  <tr key={map.beatmapId}>
                    <td className={styles.rankCell} data-align="center">
                      <span
                        className={styles.rankBadge}
                        data-podium={podiumRank(rank)}
                      >
                        {rank}
                      </span>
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
                                <span
                                  className={compactStyles.metaLine}
                                  title={`${map.beatmapId} · ${poolLabel}`}
                                >
                                  <span
                                    className={compactStyles.modDot}
                                    style={{ backgroundColor: mod.bg }}
                                    aria-hidden="true"
                                  />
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

                      const zero = isZeroValue(map, column.key);
                      const heat = cellHeatColor(map, column.key);
                      const valueText = compactValue(map, column.key);
                      const isFitted =
                        column.key === "fittedStars" &&
                        map.fittedStars !== null &&
                        Number.isFinite(map.fittedStars);
                      const isStars =
                        column.key === "stars" &&
                        map.stars !== null &&
                        Number.isFinite(map.stars);
                      const isOffset =
                        column.key === "fittedOffset" &&
                        map.fittedOffset !== null &&
                        Number.isFinite(map.fittedOffset);

                      const tdStyle: CSSProperties | undefined = isFitted
                        ? {
                            backgroundColor: starColor(map.fittedStars),
                            color: starInk(map.fittedStars),
                          }
                        : heat
                          ? ({ "--heat-color": heat } as CSSProperties)
                          : undefined;

                      const offsetSign = isOffset
                        ? Math.abs(map.fittedOffset!) < 0.005
                          ? "zero"
                          : map.fittedOffset! > 0
                            ? "pos"
                            : "neg"
                        : undefined;

                      return (
                        <td
                          key={column.key}
                          data-column={column.key}
                          data-align="center"
                          data-group-start={
                            grouped?.starts.has(column.key) ? "true" : undefined
                          }
                          data-active={
                            activeSort.key === column.key || undefined
                          }
                          data-zero={zero ? "true" : undefined}
                          data-heat={heat ? "true" : undefined}
                          data-special-value={
                            isFitted || isOffset ? "true" : undefined
                          }
                          className={
                            isFitted ? compactStyles.fittedCell : undefined
                          }
                          style={tdStyle}
                        >
                          {isStars ? (
                            <span
                              className={compactStyles.starPill}
                              style={
                                {
                                  "--star-color": starColor(map.stars),
                                } as CSSProperties
                              }
                            >
                              {valueText}
                            </span>
                          ) : isOffset ? (
                            <span
                              className={compactStyles.offsetPill}
                              data-sign={offsetSign}
                            >
                              {valueText}
                            </span>
                          ) : (
                            valueText
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {hasMore ? (
        <div ref={sentinelRef} className={styles.loadMore}>
          <button type="button" className="secondary" onClick={loadMore}>
            {tr("Load more")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
