"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import { LeaderboardSortToolbar } from "./leaderboard-sort-toolbar";
import { useLeaderboardViewControls } from "./player-leaderboard-cards";
import {
  BeatmapRankCard,
  beatmapRankPoolLabel,
  type BeatmapRankCardData,
} from "./beatmap-rank-card";
import { BeatmapCover } from "./beatmap-cover";
import { starColor } from "@/lib/beatmap-star-color";
import { copyTextToClipboard } from "@/lib/clipboard";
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

type Direction = "desc" | "asc";
type Sort = { key: SortKey; dir: Direction };
type Ranked = {
  map: BeatmapRankCardData;
  rank: number;
};

export type BeatmapLeaderboardColumn = {
  key: SortKey;
  label: string;
};

const DEFAULT_SORT: Sort = { key: "picks", dir: "desc" };
const PAGE_SIZE = 50;
// Must match `.table`'s min-width in the shared leaderboard stylesheet.
const COMPACT_TABLE_MIN_WIDTH_REM = 75;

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
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );

  useEffect(() => {
    if (copyState === "idle") return;
    const timer = window.setTimeout(() => setCopyState("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [copyState]);

  const feedback =
    copyState === "copied"
      ? tr("Beatmap ID copied.")
      : copyState === "failed"
        ? tr("Could not copy the beatmap ID.")
        : "";

  async function copyBid() {
    try {
      await copyTextToClipboard(String(beatmapId));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        className={compactStyles.bidCopy}
        title={feedback || tr("Copy beatmap ID")}
        aria-label={`${tr("Copy beatmap ID")}: ${beatmapId}`}
        onClick={() => void copyBid()}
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
  const headingControls = useLeaderboardViewControls();
  const [localView, setLocalView] = useState<"cards" | "compact">("cards");
  const view = headingControls?.view ?? localView;
  function setView(next: "cards" | "compact") {
    if (headingControls) headingControls.setView(next);
    else setLocalView(next);
  }
  const [sort, setSort] = useState<Sort | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const activeSort = sort ?? defaultSort;
  const sortDescriptionId = useId();

  // Without a visitor choice, follow whether the compact table fits the board.
  const setDefaultView = headingControls?.setDefaultView;
  useLayoutEffect(() => {
    if (!setDefaultView) return;
    const board = boardRef.current;
    if (!board) return;
    const update = () => {
      const rootSize =
        Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
        16;
      const required = COMPACT_TABLE_MIN_WIDTH_REM * rootSize + 2;
      setDefaultView(board.clientWidth >= required ? "compact" : "cards");
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(board);
    return () => observer.disconnect();
  }, [setDefaultView]);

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
  const hasMore = visibleCount < sorted.length;

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleCount((count) =>
            Math.min(count + PAGE_SIZE, sorted.length),
          );
        }
      },
      { rootMargin: "0px 0px 800px 0px" },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, sorted.length, visibleCount, view]);

  function toggle(key: SortKey) {
    setVisibleCount(PAGE_SIZE);
    setSort((current) => {
      if (key === defaultSort.key) {
        const effective = current ?? defaultSort;
        if (effective.key !== defaultSort.key) {
          return { key: defaultSort.key, dir: defaultSort.dir };
        }
        return {
          key: defaultSort.key,
          dir: effective.dir === "desc" ? "asc" : "desc",
        };
      }
      if (!current || current.key !== key) return { key, dir: "desc" };
      if (current.dir === "desc") return { key, dir: "asc" };
      return null;
    });
  }

  return (
    <div ref={boardRef} className={styles.board}>
      <span id={sortDescriptionId} className="sr-only" role="status">
        {activeSort.dir === "asc"
          ? tr("Sorted ascending")
          : tr("Sorted descending")}
      </span>
      {!headingControls && (
        <div className={styles.viewToolbar}>
          <div
            className={`event-pills ${styles.viewControl}`}
            role="group"
            aria-label={tr("Display mode")}
          >
            {(["cards", "compact"] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                className="secondary"
                aria-pressed={view === mode}
                onClick={() => setView(mode)}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                  focusable="false"
                >
                  <rect x="3" y="3" width="18" height="18" rx="2" />
                  <path
                    d={
                      mode === "cards" ? "M3 12h18" : "M3 9h18M3 15h18M9 3v18"
                    }
                  />
                </svg>
                {mode === "cards" ? tr("Rich Card") : tr("Compact table")}
              </button>
            ))}
          </div>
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
                  onClick={() => toggle(column.key)}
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
                        onClick={() => toggle(column.key)}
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
            onClick={() =>
              setVisibleCount((count) =>
                Math.min(count + PAGE_SIZE, sorted.length),
              )
            }
          >
            {tr("Load more")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
