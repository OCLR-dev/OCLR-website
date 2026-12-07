"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import { copyTextToClipboard } from "@/lib/clipboard";
import { playerClassLabels } from "@/lib/player-class-labels";
import { formatStat } from "@/lib/stat-format";
import { Avatar } from "./avatar";
import { LeaderboardSortToolbar } from "./leaderboard-sort-toolbar";
import { PlayerClassBadge } from "./player-class-badge";
import { classRules, type PlayerClass } from "@/lib/player-class";
import { TROPHY_STOPS } from "@/lib/rank-colors";
import {
  PlayerRankCard,
  type PlayerCareerRankCardData,
  type PlayerRankCardData,
} from "./player-rank-card";
import { PlacementTrophy } from "./player-trophy";
import styles from "./player-leaderboard-cards.module.css";

export type SortKey =
  | "uid"
  | "player"
  | "pp"
  | "mra"
  | "rws"
  | "type"
  | "wins"
  | "losses"
  | "appearances"
  | "winRate"
  | "participation"
  | "nm"
  | "mod"
  | "hd"
  | "hr"
  | "dt"
  | "championships"
  | "runnerUps"
  | "thirdPlaces"
  | "seasons"
  | "firstPlaces"
  | "secondPlaces"
  | "thirdPlaceMaps"
  | "mapsWon"
  | "mapsLost"
  | "mapWinRate"
  | "averageAccuracy"
  | "longestWinStreak";

type Direction = "desc" | "asc";
export type Sort = { key: SortKey; dir: Direction };
type Ranked = {
  player: PlayerRankCardData | PlayerCareerRankCardData;
  rank: number;
};

export type LeaderboardColumn = {
  key: SortKey;
  label: string;
  trophy?: "champion" | "runnerUp" | "third";
  /** Keep the sort control on cards but drop the column from the compact table. */
  tableHidden?: boolean;
  /** Show the value on a second line under the player name in the table. */
  inlineWithPlayer?: boolean;
  /** Render the type column as the shared player class badge. */
  classBadge?: boolean;
};

type AnyRankCardData = PlayerRankCardData | PlayerCareerRankCardData;

export type LeaderboardView = "cards" | "compact";

type LeaderboardViewControls = {
  view: LeaderboardView;
  /** A visitor choice; it overrides the responsive default from then on. */
  setView: (view: LeaderboardView) => void;
  /** Applies the default measured by the board until the visitor chooses. */
  setDefaultView: (view: LeaderboardView) => void;
};

const LeaderboardViewContext = createContext<LeaderboardViewControls | null>(
  null,
);

/**
 * Lets a page move the cards/compact switch into its own heading while the
 * board below keeps reading the same choice.
 */
export function LeaderboardViewProvider({ children }: { children: ReactNode }) {
  const [view, setViewState] = useState<LeaderboardView>("cards");
  const pinned = useRef(false);
  const setView = useCallback((next: LeaderboardView) => {
    pinned.current = true;
    setViewState(next);
  }, []);
  const setDefaultView = useCallback((next: LeaderboardView) => {
    if (pinned.current) return;
    setViewState(next);
  }, []);
  const controls = useMemo<LeaderboardViewControls>(
    () => ({ view, setView, setDefaultView }),
    [view, setView, setDefaultView],
  );
  return (
    <LeaderboardViewContext value={controls}>{children}</LeaderboardViewContext>
  );
}

function LeaderboardViewControl({
  view,
  setView,
  className,
  highlightActive = false,
}: Pick<LeaderboardViewControls, "view" | "setView"> & {
  className?: string;
  highlightActive?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <div
      className={`event-pills ${className ?? ""}`}
      role="group"
      aria-label={tr("Display mode")}
    >
      {(["cards", "compact"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          className={
            highlightActive && view === mode ? undefined : "secondary"
          }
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
              d={mode === "cards" ? "M3 12h18" : "M3 9h18M3 15h18M9 3v18"}
            />
          </svg>
          {mode === "cards" ? tr("Rich Card") : tr("Compact table")}
        </button>
      ))}
    </div>
  );
}

/** Read the page-level display switch from a view provider. */
export function useLeaderboardViewControls() {
  return useContext(LeaderboardViewContext);
}

/** Heading-level display switch; renders only inside a view provider. */
export function LeaderboardViewToggle({ className }: { className?: string }) {
  const controls = useContext(LeaderboardViewContext);
  if (!controls) return null;
  return (
    <LeaderboardViewControl
      view={controls.view}
      setView={controls.setView}
      className={className}
      highlightActive
    />
  );
}

function UidCopyButton({ osuId }: { osuId: number }) {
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
      ? tr("Player ID copied.")
      : copyState === "failed"
        ? tr("Could not copy the player ID.")
        : "";

  async function copyUid() {
    try {
      await copyTextToClipboard(String(osuId));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.uidCopy}
        title={feedback || tr("Copy player ID")}
        aria-label={`${tr("Copy player ID")}: ${osuId}`}
        onClick={() => void copyUid()}
      >
        {copyState === "copied" ? tr("Copied") : osuId}
      </button>
      <span role="status" className="sr-only">
        {feedback}
      </span>
      {copyState === "failed" && (
        <span className={styles.copyError}>{feedback}</span>
      )}
    </>
  );
}

// The list starts on MRA descending; that is also how the table ranks players.
const DEFAULT_SORT: Sort = { key: "mra", dir: "desc" };
const PAGE_SIZE = 50;
// Must match `.table`'s min-width in the stylesheet. A page that supplies a
// view provider starts on the compact table only when its board is this wide.
const COMPACT_TABLE_MIN_WIDTH_REM = 75;

// The v1 category order: BC > CA > MF > SP > WR > OR > CO > SU > LI > NO > EB > UN.
const CLASS_ORDER = Object.keys(classRules) as (keyof typeof classRules)[];

function classKey(classification: PlayerClass | null) {
  if (!classification) return null;
  const category = CLASS_ORDER.indexOf(classification.category);
  const codes: readonly string[] = classRules[classification.category].codes;
  return [category, codes.indexOf(classification.code)] as const;
}

function numericValue(player: AnyRankCardData, key: SortKey) {
  if ("career" in player) {
    if (key === "pp") return player.pp;
    switch (key) {
      case "championships":
        return player.career.championships;
      case "runnerUps":
        return player.career.runnerUps;
      case "thirdPlaces":
        return player.career.thirdPlaces;
      case "seasons":
        return player.career.seasons;
      case "firstPlaces":
        return player.career.firstPlaces;
      case "secondPlaces":
        return player.career.secondPlaces;
      case "thirdPlaceMaps":
        return player.career.thirdPlaceMaps;
      case "mapsWon":
        return player.career.mapsWon;
      case "mapsLost":
        return player.career.mapsLost;
      case "mapWinRate":
        return player.career.mapWinRate;
      case "averageAccuracy":
        return player.career.averageAccuracy;
      case "longestWinStreak":
        return player.career.longestWinStreak;
      default:
        return null;
    }
  }
  switch (key) {
    case "pp":
      return player.pp;
    case "mra":
      return player.mra;
    case "rws":
      return player.stats.rws;
    case "wins":
      return player.stats.wins;
    case "losses":
      return player.stats.losses;
    case "appearances":
      return player.stats.appearances;
    case "winRate":
      return player.stats.winRate;
    case "participation":
      return player.stats.participation;
    case "nm":
      return player.stats.nm;
    case "mod":
      return player.stats.mod;
    case "hd":
      return player.stats.hd;
    case "hr":
      return player.stats.hr;
    case "dt":
      return player.stats.dt;
    default:
      return null;
  }
}

function compareRowChain(a: Ranked, b: Ranked, sorts: readonly Sort[]) {
  for (const sort of sorts) {
    const result = compareRows(a, b, sort);
    if (result !== 0) return result;
  }
  return 0;
}

function compareRows(a: Ranked, b: Ranked, sort: Sort) {
  const direction = sort.dir === "desc" ? -1 : 1;
  // The "#" control sorts by the stable osu! UID; the card order itself still
  // starts on MRA descending.
  if (sort.key === "uid") return (a.player.osuId - b.player.osuId) * direction;
  if (sort.key === "player")
    return a.player.username.localeCompare(b.player.username) * direction;
  if (sort.key === "type") {
    const left = classKey(a.player.classification);
    const right = classKey(b.player.classification);
    if (!left && !right) return 0;
    if (!left) return 1;
    if (!right) return -1;
    // Categories run best (BC) to worst (EB) with unrated players last, so the
    // descending arrow shows the strong classes first; a numeric multiplier
    // would reverse that.
    const cmp = left[0] - right[0] || left[1] - right[1];
    return sort.dir === "desc" ? cmp : -cmp;
  }
  const left = numericValue(a.player, sort.key);
  const right = numericValue(b.player, sort.key);
  // Missing values stay at the end for either direction.
  if (left === null && right === null) return 0;
  if (left === null) return 1;
  if (right === null) return -1;
  return (left - right) * direction;
}

/** Match the card's precision and no-appearance presentation in the table. */
function compactValue(player: AnyRankCardData, key: SortKey) {
  let value = numericValue(player, key);
  const percentage = [
    "rws",
    "winRate",
    "participation",
    "mapWinRate",
    "averageAccuracy",
  ].includes(key);
  if (
    "stats" in player &&
    player.stats.appearances === 0 &&
    ["mra", "rws", "winRate", "participation"].includes(key)
  )
    value = 0;
  if (percentage && value !== null) value *= 100;
  if (key === "pp") {
    return value === null
      ? "—"
      : `${Math.round(value).toLocaleString("en-US")}${player.ppEstimated ? "?" : ""}`;
  }
  const digits = [
    "mra",
    "nm",
    "mod",
    "hd",
    "hr",
    "dt",
    "averageAccuracy",
  ].includes(key)
    ? 2
    : percentage
      ? 1
      : 0;
  return formatStat(value, digits, percentage && key !== "rws" ? "%" : "").text;
}

/** Match the muted ink used for zero values in match details. */
function isZeroValue(player: AnyRankCardData, key: SortKey) {
  const text = compactValue(player, key);
  return text === "0" || text === "0%";
}

/** Class gradient stops used by the compact MRA cell. */
function mraClassVars(
  classification: PlayerClass | null,
): CSSProperties | undefined {
  if (!classification) return undefined;
  const [start, end] = classRules[classification.category].colors;
  return {
    "--mra-class-start": start,
    "--mra-class-end": end,
  } as CSSProperties;
}

export function PlayerLeaderboardCards({
  players,
  columns: providedColumns,
  defaultSort = DEFAULT_SORT,
  tieBreakSorts,
  ariaLabel,
  centerStatsFromType = false,
}: {
  players: AnyRankCardData[];
  columns?: LeaderboardColumn[];
  defaultSort?: Sort;
  /** Ordered tie-breakers, after the active sort. */
  tieBreakSorts?: Sort[];
  ariaLabel?: string;
  /** Center compact-table columns from the player type column onward. */
  centerStatsFromType?: boolean;
}) {
  const tr = useAppTranslations();
  const headingControls = useContext(LeaderboardViewContext);
  const [localView, setLocalView] = useState<LeaderboardView>("cards");
  const view = headingControls?.view ?? localView;
  function setView(next: LeaderboardView) {
    if (headingControls) headingControls.setView(next);
    else setLocalView(next);
  }
  const classLabels = playerClassLabels(tr);
  const [sort, setSort] = useState<Sort | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const boardRef = useRef<HTMLDivElement | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const activeSort = sort ?? defaultSort;
  const sortDescriptionId = useId();

  // Without a visitor choice, follow whether the compact table fits the board.
  // Phones keep the cards; a wide board starts on the table without scrolling.
  const setDefaultView = headingControls?.setDefaultView;
  useLayoutEffect(() => {
    if (!setDefaultView) return;
    const board = boardRef.current;
    if (!board) return;
    const update = () => {
      const rootSize =
        Number.parseFloat(getComputedStyle(document.documentElement).fontSize) ||
        16;
      // Include the table wrapper's 1px border on each side.
      const required = COMPACT_TABLE_MIN_WIDTH_REM * rootSize + 2;
      setDefaultView(board.clientWidth >= required ? "compact" : "cards");
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(board);
    return () => observer.disconnect();
  }, [setDefaultView]);

  const columns: LeaderboardColumn[] = providedColumns ?? [
    { key: "uid", label: "#", tableHidden: true },
    { key: "player", label: tr("Player") },
    {
      key: "pp",
      label: tr("pp"),
      tableHidden: true,
      inlineWithPlayer: true,
    },
    { key: "type", label: tr("type"), classBadge: true },
    { key: "mra", label: tr("standout_mra") },
    { key: "rws", label: tr("RWS") },
    { key: "wins", label: tr("Wins") },
    { key: "losses", label: tr("Losses") },
    { key: "appearances", label: tr("Appearances") },
    { key: "winRate", label: tr("Win rate") },
    { key: "participation", label: tr("Participation") },
    { key: "nm", label: tr("NM force") },
    { key: "mod", label: tr("MOD force") },
    { key: "hd", label: tr("HD force") },
    { key: "hr", label: tr("HR force") },
    { key: "dt", label: tr("DT force") },
  ];

  const tableColumns = columns.filter((column) => !column.tableHidden);
  const inlinePpKey = columns.find((column) => column.inlineWithPlayer)?.key;
  const typeIndex = tableColumns.findIndex((column) => column.key === "type");
  const statsAlign =
    centerStatsFromType && typeIndex >= 0
      ? (index: number) => (index >= typeIndex ? "center" : undefined)
      : () => undefined;

  const sorted = useMemo(() => {
    const ranked: Ranked[] = players.map((player) => ({
      player,
      rank: player.rank,
    }));
    const sorts = [
      activeSort,
      ...(tieBreakSorts ?? []).filter(
        (sort) => sort.key !== activeSort.key,
      ),
    ];
    return [...ranked].sort(
      (a, b) =>
        compareRowChain(a, b, sorts) ||
        a.rank - b.rank ||
        a.player.osuId - b.player.osuId,
    );
  }, [players, activeSort, tieBreakSorts]);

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
  }, [hasMore, sorted.length, visibleCount]);

  function toggle(key: SortKey) {
    setVisibleCount(PAGE_SIZE);
    setSort((current) => {
      // MRA is the default order, so it only switches between descending and
      // ascending. It goes dark only while another column owns the sort.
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
            label={ariaLabel ?? tr("Player leaderboard")}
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
                  <span className={styles.label}>
                    {column.trophy && <PlacementTrophy tier={column.trophy} />}
                    {column.label}
                  </span>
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
            {shown.map(({ player }) => (
              <PlayerRankCard key={player.osuId} player={player} />
            ))}
          </div>
        </>
      ) : (
        <div
          className={`table-scroll ${styles.tableScroll}`}
          role="region"
          aria-label={ariaLabel ?? tr("Player leaderboard")}
          tabIndex={0}
        >
          <table className={styles.table}>
            <caption className="sr-only">
              {ariaLabel ?? tr("Player leaderboard")}
            </caption>
            <colgroup>
              <col className={styles.rankColumn} />
              {tableColumns.map((column) => (
                <col key={column.key} data-column={column.key} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className={styles.rankCell}>
                  #
                </th>
                {tableColumns.map((column, index) => (
                  <th
                    key={column.key}
                    scope="col"
                    data-column={column.key}
                    data-align={statsAlign(index)}
                    className={
                      column.key === "player" ? styles.playerCell : undefined
                    }
                    aria-sort={
                      activeSort.key === column.key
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
                      {column.trophy && (
                        <PlacementTrophy tier={column.trophy} />
                      )}
                      <span>{column.key === "uid" ? "UID" : column.label}</span>
                      <span className={styles.tableArrow} aria-hidden="true">
                        {activeSort.key === column.key
                          ? activeSort.dir === "asc"
                            ? "▲"
                            : "▼"
                          : "↕"}
                      </span>
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ player }) => (
                <tr key={player.osuId}>
                  <td className={styles.rankCell}>{player.rank}</td>
                  {tableColumns.map((column, index) => {
                    const classification = player.classification;
                    const zero = isZeroValue(player, column.key);
                    const trophy =
                      column.trophy && !zero ? column.trophy : undefined;
                    const inlinePp =
                      column.key === "player" && inlinePpKey
                        ? compactValue(player, inlinePpKey)
                        : null;
                    return column.key === "player" ? (
                      <th
                        scope="row"
                        className={styles.playerCell}
                        key={column.key}
                      >
                        <Link
                          prefetch={false}
                          href={`/players/${player.osuId}`}
                          className={styles.playerLink}
                        >
                          <Avatar
                            osuId={player.osuId}
                            username={player.username}
                            avatarUrl={player.avatarUrl ?? undefined}
                          />
                          <span
                            className={styles.playerName}
                            title={player.username}
                          >
                            {player.username}
                          </span>
                          {inlinePp !== null && (
                            <span className={styles.playerMeta}>
                              {inlinePp} PP
                            </span>
                          )}
                        </Link>
                      </th>
                    ) : (
                      <td
                        key={column.key}
                        data-column={column.key}
                        data-align={statsAlign(index)}
                        data-active={activeSort.key === column.key || undefined}
                        data-category={
                          column.key === "mra"
                            ? classification?.category
                            : undefined
                        }
                        data-zero={zero ? "true" : undefined}
                        data-trophy={trophy}
                        data-special-value={
                          column.key === "mra" || column.trophy
                            ? "true"
                            : undefined
                        }
                        className={
                          column.key === "mra" ? styles.mraCell : undefined
                        }
                        style={
                          column.key === "mra"
                            ? mraClassVars(classification)
                            : trophy
                              ? ({
                                  "--trophy-ink": TROPHY_STOPS[trophy].max,
                                } as CSSProperties)
                              : undefined
                        }
                      >
                        {column.key === "uid" ? (
                          <UidCopyButton osuId={player.osuId} />
                        ) : column.key === "type" ? (
                          classification ? (
                            column.classBadge ? (
                              <PlayerClassBadge
                                classification={classification}
                                indices={
                                  "career" in player
                                    ? undefined
                                    : (player.classIndices ?? undefined)
                                }
                              />
                            ) : (
                              <span
                                className={styles.classification}
                                title={`${classLabels[classification.code]} · ${classification.category}`}
                              >
                                <span className={styles.classificationLabel}>
                                  {classLabels[classification.code]}
                                </span>
                                <span>{classification.category}</span>
                              </span>
                            )
                          ) : (
                            "—"
                          )
                        ) : column.key === "mra" ? (
                          <span className={styles.mraValue}>
                            {compactValue(player, column.key)}
                          </span>
                        ) : (
                          compactValue(player, column.key)
                        )}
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
