"use client";

import { useMemo, type CSSProperties } from "react";
import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import type { AppTranslator } from "@/i18n/translate";
import { useCopyFeedback } from "./use-copy-feedback";
import { playerClassLabels } from "@/lib/player-class-labels";
import { formatStat } from "@/lib/stat-format";
import { SeasonBadge } from "./season-badge";
import { TeamAvatar } from "./team-avatar";
import { Avatar } from "./avatar";
import { observeViewportMotion } from "./observe-viewport";
import {
  LeaderboardSortHeader,
  LeaderboardSortToolbar,
} from "./leaderboard-sort-toolbar";
import { useLeaderboardView } from "./leaderboard-view";
import {
  useLeaderboardList,
  type LeaderboardSort,
} from "./use-leaderboard-list";
import { PlayerClassBadge } from "./player-class-badge";
import {
  classRules,
  type BaseClass,
  type PlayerClass,
} from "@/lib/player-class";
import { TROPHY_STOPS } from "@/lib/rank-colors";
import {
  PlayerRankCard,
  statBandColor,
  TeamRoster,
  type StatKey,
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
  | "placement"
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

type ColumnGroup = {
  label: string;
  keys: readonly SortKey[];
};

const HEATMAP_KEYS: ReadonlySet<SortKey> = new Set<StatKey>([
  "rws",
  "wins",
  "losses",
  "appearances",
  "winRate",
  "participation",
  "nm",
  "mod",
  "hd",
  "hr",
  "dt",
  "championships",
  "runnerUps",
  "thirdPlaces",
  "seasons",
  "firstPlaces",
  "secondPlaces",
  "thirdPlaceMaps",
  "mapsWon",
  "mapsLost",
  "mapWinRate",
  "averageAccuracy",
  "averageCombo",
  "longestWinStreak",
]);

function columnTrophy(column: LeaderboardColumn) {
  return column.trophy && <PlacementTrophy tier={column.trophy} />;
}

type AnyRankCardData =
  | PlayerRankCardData
  | PlayerCareerRankCardData
  | TeamRankCardData;

function rowKey(player: AnyRankCardData) {
  return "team" in player
    ? `${player.team.slug}/${player.team.id}`
    : player.osuId;
}

function rowName(player: AnyRankCardData) {
  return "team" in player ? player.team.name : player.username;
}

function podiumRank(rank: number) {
  return rank === 1 ? "1" : rank === 2 ? "2" : rank === 3 ? "3" : undefined;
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
  if (key === "placement") {
    if (!("team" in player)) return null;
    const label = player.team.placement;
    if (!label || label === "0") return null;
    const start = Number.parseInt(label, 10);
    return Number.isFinite(start) ? start : null;
  }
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
  // A smaller placement is better: descending must put 1st above 10th.
  const factor =
    sort.key === "placement"
      ? sort.dir === "desc"
        ? 1
        : -1
      : direction;
  return (left - right) * factor;
}

/** Match the card's precision and no-appearance presentation in the table. */
function compactValue(player: AnyRankCardData, key: SortKey) {
  if (key === "placement")
    return "team" in player ? (player.team.placement ?? "0") : "0";
  if (key === "mra" && "team" in player && player.team.mra === null)
    return formatStat(0, 2).text;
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

/** Podium placements reuse the career leaderboard's trophy ink. */
function placementTrophy(value: string | null | undefined) {
  return value === "1"
    ? "champion"
    : value === "2"
      ? "runnerUp"
      : value === "3"
        ? "third"
        : undefined;
}

/** Match the muted ink used for zero values in match details. */
function isZeroValue(player: AnyRankCardData, key: SortKey) {
  const text = compactValue(player, key);
  return text === "0" || text === "0%";
}

/** Low-saturation rank-band tint for Option C compact heatmap cells. */
function cellHeatColor(player: AnyRankCardData, key: SortKey): string | null {
  if (!HEATMAP_KEYS.has(key)) return null;
  if (isZeroValue(player, key)) return null;
  const value = numericValue(player, key);
  if (value === null || !Number.isFinite(value)) return null;
  const positions: Partial<Record<StatKey, number | null>> =
    "career" in player ? player.careerPositions : player.statPositions;
  const position = positions[key as StatKey] ?? null;
  if (position === null || !Number.isFinite(position)) return null;
  return statBandColor(key as StatKey, value, position);
}

/** Partition the non-identity table columns into semantic super-header groups. */
function resolveColumnGroups(
  tableColumns: readonly LeaderboardColumn[],
  isTeam: boolean,
  isCareer: boolean,
  tr: AppTranslator,
): { groups: { label: string; span: number }[]; starts: Set<SortKey> } | null {
  if (tableColumns.length < 2 || tableColumns[0].key !== "player") return null;
  const rest = tableColumns.slice(1).map((col) => col.key);
  const templates: ColumnGroup[] = isTeam
    ? [
        { label: tr("Overview"), keys: ["mra", "placement"] },
        {
          label: tr("Match record"),
          keys: ["wins", "losses", "appearances", "winRate"],
        },
        {
          label: tr("Maps & averages"),
          keys: [
            "mapsWon",
            "mapsLost",
            "mapWinRate",
            "averageAccuracy",
            "averageCombo",
          ],
        },
      ]
    : isCareer
      ? [
          { label: tr("type"), keys: ["type"] },
          {
            label: tr("Tournament honors"),
            keys: ["championships", "runnerUps", "thirdPlaces", "seasons"],
          },
          {
            label: tr("Map places"),
            keys: ["firstPlaces", "secondPlaces", "thirdPlaceMaps"],
          },
          {
            label: tr("Map totals"),
            keys: [
              "mapsWon",
              "mapsLost",
              "mapWinRate",
              "averageAccuracy",
              "longestWinStreak",
            ],
          },
        ]
      : [
          { label: tr("Core rating"), keys: ["type", "mra", "rws"] },
          {
            label: tr("Match record"),
            keys: ["wins", "losses", "appearances", "winRate", "participation"],
          },
          {
            label: tr("Mod force"),
            keys: ["nm", "mod", "hd", "hr", "dt"],
          },
        ];

  const groups: { label: string; span: number }[] = [];
  const starts = new Set<SortKey>();
  let cursor = 0;
  for (const template of templates) {
    let span = 0;
    const firstIndex = cursor;
    while (
      cursor < rest.length &&
      template.keys.includes(rest[cursor])
    ) {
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

/** Class gradient stops used by the compact MRA cell. */
function mraClassVars(
  category: BaseClass | null,
): CSSProperties | undefined {
  if (!category) return undefined;
  const [start, end] = classRules[category].colors;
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
  const { boardRef, ...display } = useLeaderboardView();
  const {
    activeSort,
    visibleCount,
    hasMore,
    sentinelRef,
    loadMore,
    toggleSort,
  } = useLeaderboardList(defaultSort, players.length);
  const classLabels = playerClassLabels(tr);
  const label = ariaLabel ?? tr("Player leaderboard");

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
  const careerBoard = players.length > 0 && "career" in players[0];
  const typeIndex = teamBoard
    ? 1
    : tableColumns.findIndex((column) => column.key === "type");
  const statsAlign =
    centerStatsFromType && typeIndex >= 0
      ? (index: number) => (index >= typeIndex ? "center" : undefined)
      : () => undefined;

  const grouped = resolveColumnGroups(
    tableColumns,
    teamBoard,
    careerBoard,
    tr,
  );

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
      <LeaderboardSortToolbar
        columns={columns}
        label={label}
        display={display}
        activeSort={activeSort}
        toggleSort={toggleSort}
        renderIcon={columnTrophy}
      />
      {display.view === "cards" ? (
        <div className={styles.list}>
          {shown.map(({ player }) => (
            <PlayerRankCard
              key={rowKey(player)}
              player={player}
              activeSortKey={activeSort.key}
            />
          ))}
        </div>
      ) : (
        <div
          className={`table-scroll ${styles.tableScroll}`}
          role="region"
          aria-label={label}
          tabIndex={0}
        >
          <table className={styles.table} data-team={teamBoard || undefined}>
            <caption className="sr-only">{label}</caption>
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
                <th scope="col" className={styles.rankCell}>
                  #
                </th>
                {tableColumns.map((column, index) => (
                  <LeaderboardSortHeader
                    key={column.key}
                    column={column}
                    activeSort={activeSort}
                    toggleSort={toggleSort}
                    align={statsAlign(index)}
                    nameColumn={column.key === "player"}
                    groupStart={grouped?.starts.has(column.key)}
                    icon={columnTrophy(column)}
                    showInactiveArrow
                  />
                ))}
              </tr>
            </thead>
            <tbody>
              {shown.map(({ player }) => (
                <tr key={rowKey(player)}>
                  <td className={styles.rankCell}>
                    <span
                      className={styles.rankBadge}
                      data-podium={podiumRank(player.rank)}
                    >
                      {player.rank}
                    </span>
                  </td>
                  {tableColumns.map((column, index) => {
                    if ("team" in player && column.key === "player") {
                      const { team } = player;
                      return (
                        <th
                          scope="row"
                          className={styles.playerCell}
                          key={column.key}
                        >
                          <div className={styles.teamCell}>
                            <Link
                              prefetch={false}
                              href={`/tournaments/${team.slug}/teams/${team.id}`}
                              className={styles.playerLink}
                            >
                              <TeamAvatar team={team} />
                              <span
                                className={styles.teamNameLine}
                                title={team.name}
                              >
                                <span className={styles.teamName}>
                                  {team.name}
                                </span>
                                <SeasonBadge season={team.season} />
                              </span>
                            </Link>
                            <TeamRoster team={team} compact />
                          </div>
                        </th>
                      );
                    }
                    const classification = player.classification ?? null;
                    const mraCategory =
                      "team" in player
                        ? player.team.mra === null
                          ? "UN"
                          : player.mraClass
                        : classification?.category ?? null;
                    const zero = isZeroValue(player, column.key);
                    const trophy =
                      column.key === "placement" && "team" in player
                        ? placementTrophy(player.team.placement)
                        : column.trophy && !zero
                          ? column.trophy
                          : undefined;
                    const inlinePp =
                      column.key === "player" && inlinePpKey
                        ? compactValue(player, inlinePpKey)
                        : null;
                    const heat =
                      column.key !== "mra" &&
                      column.key !== "type" &&
                      column.key !== "placement" &&
                      !trophy
                        ? cellHeatColor(player, column.key)
                        : null;
                    const cellStyle: CSSProperties | undefined =
                      column.key === "mra"
                        ? mraClassVars(mraCategory)
                        : trophy
                          ? ({
                              "--trophy-ink": TROPHY_STOPS[trophy].max,
                            } as CSSProperties)
                          : heat
                            ? ({ "--heat-color": heat } as CSSProperties)
                            : undefined;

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
                          column.key === "mra" && mraCategory
                            ? observeViewportMotion
                            : undefined
                        }
                        data-column={column.key}
                        data-align={statsAlign(index)}
                        data-group-start={
                          grouped?.starts.has(column.key) ? "true" : undefined
                        }
                        data-active={activeSort.key === column.key || undefined}
                        data-category={
                          column.key === "mra" ? mraCategory : undefined
                        }
                        data-zero={zero ? "true" : undefined}
                        data-heat={heat ? "true" : undefined}
                        data-trophy={trophy}
                        data-special-value={
                          column.key === "mra" || trophy ? "true" : undefined
                        }
                        className={
                          column.key === "mra" ? styles.mraCell : undefined
                        }
                        style={cellStyle}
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
