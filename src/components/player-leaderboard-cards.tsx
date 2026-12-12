"use client";

import { useId, useMemo, type CSSProperties } from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import { useCopyFeedback } from "./use-copy-feedback";
import { playerClassLabels } from "@/lib/player-class-labels";
import { formatStat } from "@/lib/stat-format";
import { TeamAvatar } from "./team-avatar";
import { Avatar } from "./avatar";
import { observeViewportMotion } from "./observe-viewport";
import { LeaderboardSortToolbar } from "./leaderboard-sort-toolbar";
import { LeaderboardViewControl, useLeaderboardView } from "./leaderboard-view";
import {
  useLeaderboardList,
  type LeaderboardSort,
} from "./use-leaderboard-list";
import { PlayerClassBadge } from "./player-class-badge";
import { classRules, type PlayerClass } from "@/lib/player-class";
import { TROPHY_STOPS } from "@/lib/rank-colors";
import {
  PlayerRankCard,
  TeamRoster,
  teamMraStyle,
  type TeamRankCardData,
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
  | "averageCombo"
  | "averageAccuracy"
  | "longestWinStreak";

export type Sort = LeaderboardSort<SortKey>;
type Ranked = {
  player: AnyRankCardData;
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

type AnyRankCardData =
  PlayerRankCardData | PlayerCareerRankCardData | TeamRankCardData;

function rowKey(player: AnyRankCardData) {
  return "team" in player
    ? `${player.team.slug}/${player.team.id}`
    : player.osuId;
}

function rowName(player: AnyRankCardData) {
  return "team" in player ? player.team.name : player.username;
}

function UidCopyButton({ osuId }: { osuId: number }) {
  const tr = useAppTranslations();
  const { copyState, copyText } = useCopyFeedback();

  const feedback =
    copyState === "copied"
      ? tr("Player ID copied.")
      : copyState === "failed"
        ? tr("Could not copy the player ID.")
        : "";

  return (
    <>
      <button
        type="button"
        className={styles.uidCopy}
        title={feedback || tr("Copy player ID")}
        aria-label={`${tr("Copy player ID")}: ${osuId}`}
        onClick={() => void copyText(String(osuId))}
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

// The v1 category order: BC > CA > MF > SP > WR > OR > CO > SU > LI > NO > EB > UN.
const CLASS_ORDER = Object.keys(classRules) as (keyof typeof classRules)[];

function classKey(classification: PlayerClass | null) {
  if (!classification) return null;
  const category = CLASS_ORDER.indexOf(classification.category);
  const codes: readonly string[] = classRules[classification.category].codes;
  return [category, codes.indexOf(classification.code)] as const;
}

function numericValue(player: AnyRankCardData, key: SortKey) {
  if ("team" in player) {
    if (key in player.team) {
      const value = player.team[key as keyof typeof player.team];
      if (typeof value === "number") return value;
    }
    return null;
  }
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
  if (sort.key === "uid" && "osuId" in a.player && "osuId" in b.player)
    return (a.player.osuId - b.player.osuId) * direction;
  if (sort.key === "player")
    return rowName(a.player).localeCompare(rowName(b.player)) * direction;
  if (sort.key === "type") {
    const left = classKey(a.player.classification ?? null);
    const right = classKey(b.player.classification ?? null);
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
      : `${Math.round(value).toLocaleString("en-US")}${"ppEstimated" in player && player.ppEstimated ? "?" : ""}`;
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
  const { boardRef, hasHeadingControls, view, setView } = useLeaderboardView();
  const {
    activeSort,
    visibleCount,
    hasMore,
    sentinelRef,
    loadMore,
    toggleSort,
  } = useLeaderboardList(defaultSort, players.length);
  const classLabels = playerClassLabels(tr);
  const sortDescriptionId = useId();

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
  const teamBoard = players.length > 0 && "team" in players[0];
  const typeIndex = teamBoard
    ? 1
    : tableColumns.findIndex((column) => column.key === "type");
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
      ...(tieBreakSorts ?? []).filter((sort) => sort.key !== activeSort.key),
    ];
    return [...ranked].sort(
      (a, b) => compareRowChain(a, b, sorts) || a.rank - b.rank,
    );
  }, [players, activeSort, tieBreakSorts]);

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
                  onClick={() => toggleSort(column.key)}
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
              <PlayerRankCard key={rowKey(player)} player={player} />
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
          <table className={styles.table} data-team={teamBoard || undefined}>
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
                      onClick={() => toggleSort(column.key)}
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
                <tr key={rowKey(player)}>
                  <td className={styles.rankCell}>{player.rank}</td>
                  {tableColumns.map((column, index) => {
                    if ("team" in player && column.key === "player") {
                      const { team } = player;
                      return (
                        <th
                          scope="row"
                          className={styles.playerCell}
                          key={column.key}
                        >
                          <Link
                            prefetch={false}
                            href={`/tournaments/${team.slug}/teams/${team.id}`}
                            className={styles.playerLink}
                          >
                            <TeamAvatar team={team} />
                            <span
                              className={styles.playerName}
                              title={team.name}
                            >
                              <span className={styles.teamSeason}>
                                {team.season}
                              </span>{" "}
                              {team.name}
                            </span>
                            <TeamRoster team={team} compact />
                          </Link>
                        </th>
                      );
                    }
                    const classification = player.classification ?? null;
                    const zero = isZeroValue(player, column.key);
                    const trophy =
                      column.trophy && !zero ? column.trophy : undefined;
                    const inlinePp =
                      column.key === "player" && inlinePpKey
                        ? compactValue(player, inlinePpKey)
                        : null;
                    return column.key === "player" && !("team" in player) ? (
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
                        ref={
                          column.key === "mra" && classification
                            ? observeViewportMotion
                            : undefined
                        }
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
                            ? "team" in player
                              ? teamMraStyle(player)
                              : mraClassVars(classification)
                            : trophy
                              ? ({
                                  "--trophy-ink": TROPHY_STOPS[trophy].max,
                                } as CSSProperties)
                              : undefined
                        }
                      >
                        {column.key === "uid" && "osuId" in player ? (
                          <UidCopyButton osuId={player.osuId} />
                        ) : column.key === "type" ? (
                          classification ? (
                            column.classBadge ? (
                              <PlayerClassBadge
                                classification={classification}
                                indices={
                                  !("classIndices" in player)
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
          <button type="button" className="secondary" onClick={loadMore}>
            {tr("Load more")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
