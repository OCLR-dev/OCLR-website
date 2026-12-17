"use client";

import {
  Fragment,
  useMemo,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { useFormatter } from "next-intl";
import { useAppTranslations } from "@/i18n/shared";
import type { EventPoolFixture } from "@/lib/archive-mappool-statistics";
import type { EventScore } from "@/lib/event-statistics";
import { getModInfo, slotModInfo } from "@/lib/mod-colors";
import { mappoolSlotOrder } from "@/lib/mappool-model";
import { publicMatchHref } from "@/lib/public-url-aliases";
import {
  buildBeatmapArtMap,
  buildBeatmapPlayerRows,
  buildBeatmapTeamRows,
  buildMappoolScoreSections,
  buildPlacementMatrix,
  compareSlots,
  type MappoolScoreRow,
  type StatisticsPool,
} from "@/lib/statistics-tables-model";
import { Avatar } from "./avatar";
import { BeatmapCover } from "./beatmap-cover";
import Link from "./pending-link";
import { StatisticsStageSelect } from "./statistics-ban-pick";
import styles from "./statistics-advanced-tables.module.css";

function SlotPill({ slot }: { slot: string }) {
  const info = slotModInfo(slot);
  return (
    <span
      className={styles.slotBadge}
      style={{ "--slot-bg": info.bg } as CSSProperties}
    >
      {slot}
    </span>
  );
}

function MapIdentityCell({
  beatmapId,
  setId,
  showCover = false,
  artist,
  title,
  difficulty,
  extra,
}: {
  beatmapId: number | null;
  setId?: number | null;
  showCover?: boolean;
  artist: string | null;
  title: string;
  difficulty: string | null;
  extra?: ReactNode;
}) {
  const fullTitle = `${artist ? `${artist} - ` : ""}${title}${difficulty ? ` [${difficulty}]` : ""}`;
  return (
    <td className={styles.mapCell}>
      <div className={styles.mapCellWrap}>
        {showCover && (
          <div className={styles.mapCover}>
            <BeatmapCover
              setId={setId ?? null}
              compact
              variant="thumbnail"
              preview
            />
          </div>
        )}
        <div className={styles.mapMeta}>
          <div className={styles.mapTitleRow}>
            {beatmapId ? (
              <a
                className={styles.mapLink}
                href={`https://osu.ppy.sh/b/${beatmapId}`}
                target="_blank"
                rel="noopener noreferrer"
                title={fullTitle}
              >
                {title}
              </a>
            ) : (
              <span className={styles.mapLinkStatic} title={fullTitle}>
                {title}
              </span>
            )}
            {extra}
          </div>
          {(artist || difficulty) && (
            <div className={styles.mapSubRow}>
              {artist && (
                <span className={styles.artist} title={artist}>
                  {artist}
                </span>
              )}
              {difficulty && (
                <span className={styles.diff} title={difficulty}>
                  {difficulty}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </td>
  );
}

function ModChips({ mods }: { mods: readonly string[] }) {
  if (!mods.length) return null;
  return (
    <span className={styles.modChipGroup}>
      {mods.map((mod) => {
        const info = getModInfo(mod);
        return (
          <span
            key={mod}
            className={styles.modChip}
            style={{ background: info.bg, color: info.color }}
          >
            {mod}
          </span>
        );
      })}
    </span>
  );
}

function SortHeader({
  label,
  active,
  desc,
  onClick,
  align = "left",
  className,
}: {
  label: string;
  active: boolean;
  desc: boolean;
  onClick: () => void;
  align?: "left" | "num" | "center";
  className?: string;
}) {
  const alignClass =
    align === "num"
      ? styles.num
      : align === "center"
        ? styles.center
        : undefined;
  const classes = [alignClass, className].filter(Boolean).join(" ") || undefined;
  return (
    <th
      scope="col"
      className={classes}
      aria-sort={active ? (desc ? "descending" : "ascending") : undefined}
    >
      <button type="button" className={styles.sortBtn} onClick={onClick}>
        <span>{label}</span>
        <span
          className={styles.sortArrow}
          data-active={active || undefined}
          aria-hidden="true"
        >
          {active ? (desc ? "▼" : "▲") : "↕"}
        </span>
      </button>
    </th>
  );
}

function formatCompactScore(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 10_000) return `${Math.round(value / 1_000)}k`;
  return String(Math.round(value));
}

/* =========================================================
   1. #mappools — Option C: Ban & Pick twin 40px sheet
      with Overview / Player records / Team records switch
   ========================================================= */

type MappoolsViewMode = "overview" | "player" | "team";
type MappoolsSortKey =
  | "slot"
  | "plays"
  | "bestPlayer"
  | "avgPlayer"
  | "avgAcc"
  | "bestTeam"
  | "avgTeam"
  | "teamGuidance";

export function StatisticsMappoolScores({
  stages = [],
  stageArtwork = {},
  pools = [],
  scores,
  poolFixtures,
  round = "",
  team = "",
  edition,
}: {
  stages?: string[];
  stageArtwork?: Record<string, string[]>;
  pools?: StatisticsPool[];
  scores: EventScore[];
  poolFixtures?: EventPoolFixture[];
  round?: string;
  team?: string;
  edition?: string;
}) {
  const tr = useAppTranslations();
  const format = useFormatter();
  const hasStageCards = stages.length > 0 && pools.length > 0;
  const [phase, setPhase] = useState(stages[0] ?? "");
  const activeStage = stages.includes(phase) ? phase : (stages[0] ?? "");
  const [mode, setMode] = useState<MappoolsViewMode>("overview");
  const [sortKey, setSortKey] = useState<MappoolsSortKey>("slot");
  const [sortDesc, setSortDesc] = useState(false);

  const visiblePools = useMemo(
    () =>
      hasStageCards
        ? pools.filter((pool) => pool.stage === activeStage)
        : pools,
    [hasStageCards, pools, activeStage],
  );

  const sections = useMemo(
    () =>
      buildMappoolScoreSections({
        pools: visiblePools,
        scores,
        poolFixtures,
        round,
        team,
      }),
    [visiblePools, scores, poolFixtures, round, team],
  );

  const fmtInt = (n: number | null) =>
    n === null ? "—" : format.number(Math.round(n));
  const fmtAcc = (n: number | null) =>
    n === null
      ? "—"
      : `${format.number(n * 100, { maximumFractionDigits: 2 })}%`;

  const toggleSort = (key: MappoolsSortKey) => {
    if (sortKey === key) {
      setSortDesc((prev) => !prev);
    } else {
      setSortKey(key);
      setSortDesc(key !== "slot");
    }
  };

  const sortRows = (
    rows: MappoolScoreRow[],
    playersPerTeam: number | null,
  ) => {
    if (sortKey === "slot" && !sortDesc) return rows;
    const dir = sortDesc ? -1 : 1;
    return [...rows].sort((a, b) => {
      if (sortKey === "slot") return compareSlots(a.slot, b.slot) * dir;
      const val = (row: MappoolScoreRow): number | null => {
        switch (sortKey) {
          case "plays":
            return row.playCount;
          case "bestPlayer":
            return row.bestPlayer?.score ?? null;
          case "avgPlayer":
            return row.avgPlayerScore;
          case "avgAcc":
            return row.avgAccuracy;
          case "bestTeam":
            return row.bestTeam?.score ?? null;
          case "avgTeam":
            return row.avgTeamScore;
          case "teamGuidance":
            return row.avgPlayerScore === null || playersPerTeam === null
              ? row.avgTeamScore
              : row.avgPlayerScore * playersPerTeam;
        }
      };
      const av = val(a);
      const bv = val(b);
      if (av === null && bv === null) return compareSlots(a.slot, b.slot);
      if (av === null) return 1;
      if (bv === null) return -1;
      return (av - bv) * dir || compareSlots(a.slot, b.slot);
    });
  };

  return (
    <section className={styles.workspace} aria-label={tr("Mappool scores")}>
      {hasStageCards && (
        <StatisticsStageSelect
          stages={stages}
          artwork={stageArtwork}
          value={activeStage}
          onChange={setPhase}
        />
      )}

      {!sections.length ? (
        <div className={styles.emptyCard}>
          {tr("No mappool scores recorded in this scope.")}
        </div>
      ) : (
        sections.map((section) => {
          const sorted = sortRows(section.rows, section.playersPerTeam);
          const hasCovers = sorted.some((r) => r.setId !== null);
          const maxPlayCount = Math.max(
            0,
            ...sorted.map((row) => row.playCount),
          );
          // Group contiguous rows by mod category for the 2px color divider
          const groups: { category: string; rows: MappoolScoreRow[] }[] = [];
          for (const row of sorted) {
            const prev = groups.at(-1);
            if (prev?.category === row.category) prev.rows.push(row);
            else groups.push({ category: row.category, rows: [row] });
          }

          const summaryBits = [
            tr("{value0} maps", { value0: section.rows.length }),
            ...(section.matchCount > 0
              ? [tr("{value0} matches", { value0: section.matchCount })]
              : []),
          ].join(" · ");

          return (
            <section
              key={section.id}
              className={styles.poolSection}
              aria-label={section.name}
            >
              <div className={styles.sheetFrame}>
                <div className={styles.cardHead}>
                  <div className={styles.poolTitleWrap}>
                    <h2 className={styles.poolTitle}>{section.name}</h2>
                    <span className={styles.metaInline}>{summaryBits}</span>
                  </div>
                  <div
                    className={styles.segSwitch}
                    role="group"
                    aria-label={tr("Mappool metrics view")}
                  >
                    <button
                      type="button"
                      aria-pressed={mode === "overview"}
                      onClick={() => setMode("overview")}
                    >
                      {tr("Overview")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={mode === "player"}
                      onClick={() => setMode("player")}
                    >
                      {tr("Player records")}
                    </button>
                    <button
                      type="button"
                      aria-pressed={mode === "team"}
                      onClick={() => setMode("team")}
                    >
                      {tr("Team records")}
                    </button>
                  </div>
                </div>
                <div
                  className={styles.tableScroll}
                  tabIndex={0}
                  role="region"
                  aria-label={section.name}
                >
                  <table className={`event-table ${styles.sheet}`}>
                    <colgroup>
                      <col className={styles.colSlot} />
                      <col className={styles.colMap} />
                    </colgroup>
                    <thead>
                      <tr>
                        <SortHeader
                          label={tr("Slot")}
                          active={sortKey === "slot"}
                          desc={sortDesc}
                          onClick={() => toggleSort("slot")}
                          align="center"
                          className={styles.slotCell}
                        />
                        <th scope="col">{tr("Beatmap / Difficulty")}</th>
                        {mode === "overview" && (
                          <>
                            <SortHeader
                              label={tr("Selections")}
                              active={sortKey === "plays"}
                              desc={sortDesc}
                              onClick={() => toggleSort("plays")}
                              align="center"
                            />
                            <SortHeader
                              label={tr("Best score")}
                              active={sortKey === "bestPlayer"}
                              desc={sortDesc}
                              onClick={() => toggleSort("bestPlayer")}
                              align="center"
                            />
                            <SortHeader
                              label={tr("Player average score")}
                              active={sortKey === "avgPlayer"}
                              desc={sortDesc}
                              onClick={() => toggleSort("avgPlayer")}
                              align="center"
                            />
                            <SortHeader
                              label={tr("Average accuracy")}
                              active={sortKey === "avgAcc"}
                              desc={sortDesc}
                              onClick={() => toggleSort("avgAcc")}
                              align="center"
                            />
                            <SortHeader
                              label={tr("Best team score")}
                              active={sortKey === "bestTeam"}
                              desc={sortDesc}
                              onClick={() => toggleSort("bestTeam")}
                              align="center"
                            />
                            <SortHeader
                              label={tr(
                                section.playersPerTeam === null
                                  ? "Average team score"
                                  : "Team guidance score",
                              )}
                              active={sortKey === "teamGuidance"}
                              desc={sortDesc}
                              onClick={() => toggleSort("teamGuidance")}
                              align="center"
                            />
                          </>
                        )}
                        {mode === "player" && (
                          <>
                            <th scope="col">{tr("Best player")}</th>
                            <SortHeader
                              label={tr("Score")}
                              active={sortKey === "bestPlayer"}
                              desc={sortDesc}
                              onClick={() => toggleSort("bestPlayer")}
                              align="num"
                            />
                            <th scope="col" className={styles.num}>
                              {tr("Accuracy")}
                            </th>
                            <th scope="col" className={styles.center}>
                              {tr("Mods")}
                            </th>
                            <th scope="col" className={styles.center}>
                              {tr("Match")}
                            </th>
                          </>
                        )}
                        {mode === "team" && (
                          <>
                            <th scope="col">{tr("Best team")}</th>
                            <SortHeader
                              label={tr("Team score")}
                              active={sortKey === "bestTeam"}
                              desc={sortDesc}
                              onClick={() => toggleSort("bestTeam")}
                              align="num"
                            />
                            <SortHeader
                              label={tr("Average team score")}
                              active={sortKey === "avgTeam"}
                              desc={sortDesc}
                              onClick={() => toggleSort("avgTeam")}
                              align="num"
                            />
                            <SortHeader
                              label={tr("Selections")}
                              active={sortKey === "plays"}
                              desc={sortDesc}
                              onClick={() => toggleSort("plays")}
                              align="center"
                            />
                            <th scope="col" className={styles.center}>
                              {tr("Match")}
                            </th>
                          </>
                        )}
                      </tr>
                    </thead>
                    {groups.map((group, groupIndex) => (
                      <tbody
                        key={`${group.category}-${groupIndex}`}
                        className={styles.group}
                        data-category={group.category}
                      >
                        {group.rows.map((row) => {
                          const unplayed = row.playCount === 0;
                          const teamGuidanceScore =
                            row.avgPlayerScore === null ||
                            section.playersPerTeam === null
                              ? row.avgTeamScore
                              : row.avgPlayerScore * section.playersPerTeam;
                          return (
                            <tr key={row.key}>
                              <th
                                scope="row"
                                className={`${styles.center} ${styles.slotCell}`}
                              >
                                <SlotPill slot={row.slot} />
                              </th>
                              <MapIdentityCell
                                beatmapId={row.beatmapId}
                                setId={row.setId}
                                showCover={hasCovers}
                                artist={row.artist}
                                title={row.title}
                                difficulty={row.difficulty}
                              />
                              {mode === "overview" && (
                                <>
                                  <td className={styles.center}>
                                    {unplayed ? (
                                      <span className={styles.zero}>0</span>
                                    ) : row.playCount >= 1 &&
                                      row.playCount === maxPlayCount ? (
                                      <span className={styles.countChip}>
                                        {row.playCount}
                                      </span>
                                    ) : (
                                      <span className={styles.playedValue}>
                                        {row.playCount}
                                      </span>
                                    )}
                                  </td>
                                  <td
                                    className={`${styles.center} ${row.bestPlayer ? styles.scoreAccent : styles.zero}`}
                                  >
                                    {fmtInt(row.bestPlayer?.score ?? 0)}
                                  </td>
                                  <td
                                    className={`${styles.center} ${row.avgPlayerScore === null ? styles.zero : ""}`}
                                  >
                                    {fmtInt(row.avgPlayerScore ?? 0)}
                                  </td>
                                  <td
                                    className={`${styles.center} ${row.avgAccuracy === null ? styles.zero : ""}`}
                                  >
                                    {fmtAcc(row.avgAccuracy ?? 0)}
                                  </td>
                                  <td
                                    className={`${styles.center} ${row.bestTeam ? styles.scoreBold : styles.zero}`}
                                  >
                                    {fmtInt(row.bestTeam?.score ?? 0)}
                                  </td>
                                  <td
                                    className={`${styles.center} ${teamGuidanceScore === null ? styles.zero : ""}`}
                                  >
                                    {fmtInt(teamGuidanceScore ?? 0)}
                                  </td>
                                </>
                              )}
                              {mode === "player" && (
                                <>
                                  <td>
                                    {row.bestPlayer ? (
                                      <div className={styles.entity}>
                                        <Avatar
                                          osuId={row.bestPlayer.osuId}
                                          username={row.bestPlayer.username}
                                        />
                                        {edition ? (
                                          <Link
                                            className={styles.entityLink}
                                            href={`/players/${row.bestPlayer.osuId}?edition=${edition}`}
                                          >
                                            {row.bestPlayer.username}
                                          </Link>
                                        ) : (
                                          <strong>
                                            {row.bestPlayer.username}
                                          </strong>
                                        )}
                                      </div>
                                    ) : (
                                      <span className={styles.zero}>—</span>
                                    )}
                                  </td>
                                  <td
                                    className={`${styles.num} ${row.bestPlayer ? styles.scoreAccent : styles.zero}`}
                                  >
                                    {fmtInt(row.bestPlayer?.score ?? null)}
                                  </td>
                                  <td
                                    className={`${styles.num} ${unplayed ? styles.zero : ""}`}
                                  >
                                    {fmtAcc(row.bestPlayer?.accuracy ?? null)}
                                  </td>
                                  <td className={styles.center}>
                                    <ModChips
                                      mods={row.bestPlayer?.mods ?? []}
                                    />
                                  </td>
                                  <td className={styles.center}>
                                    {row.bestPlayer?.mp ? (
                                      <a
                                        className={styles.mpLink}
                                        href={`https://osu.ppy.sh/community/matches/${row.bestPlayer.mp}`}
                                        target="_blank"
                                        rel="noreferrer"
                                      >
                                        {row.bestPlayer.mp} ↗
                                      </a>
                                    ) : (
                                      <span className={styles.zero}>—</span>
                                    )}
                                  </td>
                                </>
                              )}
                              {mode === "team" && (
                                <>
                                  <td>
                                    {row.bestTeam ? (
                                      <strong>{row.bestTeam.name}</strong>
                                    ) : (
                                      <span className={styles.zero}>—</span>
                                    )}
                                  </td>
                                  <td
                                    className={`${styles.num} ${row.bestTeam ? styles.scoreAccent : styles.zero}`}
                                  >
                                    {fmtInt(row.bestTeam?.score ?? null)}
                                  </td>
                                  <td
                                    className={`${styles.num} ${unplayed ? styles.zero : ""}`}
                                  >
                                    {fmtInt(row.avgTeamScore)}
                                  </td>
                                  <td className={styles.center}>
                                    {unplayed ? (
                                      <span className={styles.zero}>0</span>
                                    ) : row.playCount >= 1 &&
                                      row.playCount === maxPlayCount ? (
                                      <span className={styles.countChip}>
                                        {row.playCount}
                                      </span>
                                    ) : (
                                      <span className={styles.playedValue}>
                                        {row.playCount}
                                      </span>
                                    )}
                                  </td>
                                  <td className={styles.center}>
                                    {row.bestTeam?.mp ? (
                                      <a
                                        className={styles.mpLink}
                                        href={`https://osu.ppy.sh/community/matches/${row.bestTeam.mp}`}
                                        target="_blank"
                                        rel="noreferrer"
                                      >
                                        {row.bestTeam.mp} ↗
                                      </a>
                                    ) : (
                                      <span className={styles.zero}>—</span>
                                    )}
                                  </td>
                                </>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                    ))}
                  </table>
                </div>
              </div>
            </section>
          );
        })
      )}
    </section>
  );
}

/* =========================================================
   2. #beatmap-player — Searchable All Plays Leaderboard
   ========================================================= */

type PlayerPlaySortKey = "score" | "accuracy" | "combo" | "slot";
const PLAYER_PAGE_SIZE = 100;

export function StatisticsBeatmapPlayerScores({
  plays,
  pools = [],
  edition,
  matchReferences = [],
}: {
  plays: EventScore[];
  pools?: StatisticsPool[];
  edition?: string;
  matchReferences?: [string, string][];
}) {
  const tr = useAppTranslations();
  const format = useFormatter();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [pbOnly, setPbOnly] = useState(false);
  const [sortKey, setSortKey] = useState<PlayerPlaySortKey>("score");
  const [sortDesc, setSortDesc] = useState(true);
  const [limit, setLimit] = useState(PLAYER_PAGE_SIZE);

  const artMap = useMemo(() => buildBeatmapArtMap(pools), [pools]);
  const referencesById = useMemo(
    () => new Map(matchReferences),
    [matchReferences],
  );
  const allRows = useMemo(
    () => buildBeatmapPlayerRows(plays, artMap),
    [plays, artMap],
  );
  const categories = useMemo(
    () =>
      mappoolSlotOrder.filter((cat) => allRows.some((r) => r.category === cat)),
    [allRows],
  );

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return allRows
      .filter((row) => {
        if (category && row.category !== category) return false;
        if (pbOnly && !row.isPb) return false;
        if (!needle) return true;
        const haystack = [
          row.slot,
          row.title,
          row.artist ?? "",
          row.difficulty ?? "",
          row.player,
          row.team,
          String(row.osuId),
          row.beatmapId !== null ? String(row.beatmapId) : "",
          row.mods.join(" "),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      })
      .sort((a, b) => {
        const dir = sortDesc ? -1 : 1;
        switch (sortKey) {
          case "slot":
            return (
              compareSlots(a.slot, b.slot) * dir || b.score - a.score
            );
          case "accuracy": {
            const av = a.accuracy;
            const bv = b.accuracy;
            if (av === null && bv === null) return b.score - a.score;
            if (av === null) return 1;
            if (bv === null) return -1;
            return (av - bv) * dir || b.score - a.score;
          }
          case "combo": {
            const av = a.combo;
            const bv = b.combo;
            if (av === null && bv === null) return b.score - a.score;
            if (av === null) return 1;
            if (bv === null) return -1;
            return (av - bv) * dir || b.score - a.score;
          }
          case "score":
          default:
            return (a.score - b.score) * dir || a.osuId - b.osuId;
        }
      });
  }, [allRows, category, pbOnly, search, sortKey, sortDesc]);

  const toggleSort = (key: PlayerPlaySortKey) => {
    if (sortKey === key) setSortDesc((prev) => !prev);
    else {
      setSortKey(key);
      setSortDesc(key !== "slot");
    }
  };

  const visible = filtered.slice(0, limit);
  const hasCovers = visible.some((row) => row.setId !== null);

  return (
    <section
      className={styles.workspace}
      aria-label={tr("Beatmap player scores")}
    >
      <h2 className="sr-only">{tr("Beatmap player scores")}</h2>
      <div className={styles.toolbarCard}>
        <div className={styles.toolbarGroup}>
          <input
            type="search"
            className={styles.searchInput}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(PLAYER_PAGE_SIZE);
            }}
            placeholder={tr("Search player, beatmap or team...")}
            aria-label={tr("Search")}
          />
          {categories.length > 1 && (
            <div className={styles.modFilterRow} role="group" aria-label={tr("Mod category")}>
              <button
                type="button"
                className={styles.modFilterChip}
                aria-pressed={category === ""}
                onClick={() => setCategory("")}
              >
                {tr("All")}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={styles.modFilterChip}
                  style={{ "--chip-bg": slotModInfo(cat).bg } as CSSProperties}
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat === category ? "" : cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.toolbarGroup}>
          <label className={styles.checkPill}>
            <input
              type="checkbox"
              checked={pbOnly}
              onChange={(e) => setPbOnly(e.target.checked)}
            />
            <span>{tr("Personal bests only")}</span>
          </label>
          <span className={styles.metaPill}>
            {tr("{value0} plays", { value0: format.number(filtered.length) })}
          </span>
        </div>
      </div>

      {!filtered.length ? (
        <div className={styles.emptyCard}>
          {tr("No player plays match these filters.")}
        </div>
      ) : (
        <div className={styles.sheetFrame}>
          <div
            className={styles.tableScroll}
            tabIndex={0}
            role="region"
            aria-label={tr("Beatmap player scores")}
          >
            <table className={`event-table ${styles.sheet}`}>
              <colgroup>
                <col />
                <col className={styles.colSlot} />
                <col className={styles.colMap} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className={styles.center}>
                    #
                  </th>
                  <SortHeader
                    label={tr("Slot")}
                    active={sortKey === "slot"}
                    desc={sortDesc}
                    onClick={() => toggleSort("slot")}
                    align="center"
                    className={styles.slotCell}
                  />
                  <th scope="col">{tr("Beatmap / Difficulty")}</th>
                  <th scope="col">{tr("Player")}</th>
                  <SortHeader
                    label={tr("Score")}
                    active={sortKey === "score"}
                    desc={sortDesc}
                    onClick={() => toggleSort("score")}
                    align="center"
                  />
                  <SortHeader
                    label={tr("Accuracy")}
                    active={sortKey === "accuracy"}
                    desc={sortDesc}
                    onClick={() => toggleSort("accuracy")}
                    align="center"
                  />
                  <SortHeader
                    label={tr("Combo")}
                    active={sortKey === "combo"}
                    desc={sortDesc}
                    onClick={() => toggleSort("combo")}
                    align="center"
                  />
                  <th scope="col" className={styles.center}>
                    {tr("standout_mods")}
                  </th>
                  <th scope="col" className={styles.center}>
                    {tr("Match")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => {
                  const rank = index + 1;
                  const matchHref =
                    edition && referencesById.has(row.fixture)
                      ? publicMatchHref(edition, referencesById.get(row.fixture)!)
                      : null;
                  return (
                    <tr key={row.key}>
                      <td className={styles.center}>
                        <span
                          className={styles.rankChip}
                          data-medal={rank <= 3 ? String(rank) : undefined}
                        >
                          {rank}
                        </span>
                      </td>
                      <td className={`${styles.center} ${styles.slotCell}`}>
                        <SlotPill slot={row.slot} />
                      </td>
                      <MapIdentityCell
                        beatmapId={row.beatmapId}
                        setId={row.setId}
                        showCover={hasCovers}
                        artist={row.artist}
                        title={row.title}
                        difficulty={row.difficulty}
                      />
                      <td>
                        <div className={styles.entity}>
                          <Avatar osuId={row.osuId} username={row.player} />
                          <div>
                            {edition ? (
                              <Link
                                className={styles.entityLink}
                                href={`/players/${row.osuId}?edition=${edition}`}
                              >
                                {row.player}
                              </Link>
                            ) : (
                              <strong>{row.player}</strong>
                            )}
                            <span className={styles.subText}>{row.team}</span>
                          </div>
                        </div>
                      </td>
                      <td className={styles.center}>
                        <span
                          className={
                            rank <= 3 ? styles.scoreAccent : styles.scoreBold
                          }
                        >
                          {format.number(row.score)}
                        </span>
                        {row.scoreMultiplier !== 1 && (
                          <span
                            className={styles.multTag}
                            title={`${tr("Raw MP score")}: ${format.number(row.rawScore)}`}
                          >
                            ×
                            {format.number(row.scoreMultiplier, {
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        )}
                      </td>
                      <td className={styles.center}>
                        {row.accuracy === null
                          ? "—"
                          : `${format.number(row.accuracy * 100, { maximumFractionDigits: 2 })}%`}
                      </td>
                      <td className={styles.center}>
                        {row.combo === null
                          ? "—"
                          : `${format.number(row.combo)}×`}
                      </td>
                      <td className={styles.center}>
                        <ModChips mods={row.mods} />
                      </td>
                      <td className={styles.center}>
                        {row.mp ? (
                          <a
                            className={styles.mpLink}
                            href={`https://osu.ppy.sh/community/matches/${row.mp}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {row.fixtureLabel ?? tr("Match")}
                          </a>
                        ) : matchHref ? (
                          <Link className={styles.mpLink} href={matchHref}>
                            {row.fixtureLabel ?? tr("Match")}
                          </Link>
                        ) : (
                          <span className={styles.zero}>—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filtered.length > visible.length && (
            <div className={styles.loadMoreRow}>
              <button
                type="button"
                className={styles.loadMoreBtn}
                onClick={() => setLimit((prev) => prev + PLAYER_PAGE_SIZE)}
              >
                {tr("Show more ({value0} remaining)", {
                  value0: format.number(filtered.length - visible.length),
                })}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* =========================================================
   3. #beatmap-team — 1 Row = 1 Team Game + Inline Roster
   ========================================================= */

type TeamPlaySortKey = "total" | "margin" | "accuracy" | "slot";
const TEAM_PAGE_SIZE = 80;

export function StatisticsBeatmapTeamScores({
  eligibleScores,
  teamFilter = "",
  pools = [],
  edition,
  matchReferences = [],
}: {
  eligibleScores: EventScore[];
  teamFilter?: string;
  pools?: StatisticsPool[];
  edition?: string;
  matchReferences?: [string, string][];
}) {
  const tr = useAppTranslations();
  const format = useFormatter();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [outcomeFilter, setOutcomeFilter] = useState<"all" | "win" | "loss">(
    "all",
  );
  const [exFilter, setExFilter] = useState<"all" | "regular" | "ex">("all");
  const [sortKey, setSortKey] = useState<TeamPlaySortKey>("total");
  const [sortDesc, setSortDesc] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [limit, setLimit] = useState(TEAM_PAGE_SIZE);

  const artMap = useMemo(() => buildBeatmapArtMap(pools), [pools]);
  const referencesById = useMemo(
    () => new Map(matchReferences),
    [matchReferences],
  );
  const allRows = useMemo(
    () => buildBeatmapTeamRows(eligibleScores, artMap, teamFilter),
    [eligibleScores, artMap, teamFilter],
  );
  const categories = useMemo(
    () =>
      mappoolSlotOrder.filter((cat) => allRows.some((r) => r.category === cat)),
    [allRows],
  );
  const exCount = useMemo(
    () => allRows.filter((row) => row.exMode).length,
    [allRows],
  );
  const regularCount = allRows.length - exCount;

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return allRows
      .filter((row) => {
        if (category && row.category !== category) return false;
        if (outcomeFilter !== "all" && row.outcome !== outcomeFilter)
          return false;
        if (exFilter === "ex" && !row.exMode) return false;
        if (exFilter === "regular" && row.exMode) return false;
        if (!needle) return true;
        const haystack = [
          row.slot,
          row.title,
          row.team,
          row.opponent ?? "",
          row.roster.map((p) => p.player).join(" "),
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(needle);
      })
      .sort((a, b) => {
        const dir = sortDesc ? -1 : 1;
        switch (sortKey) {
          case "slot":
            return compareSlots(a.slot, b.slot) * dir || b.total - a.total;
          case "margin": {
            const av = a.margin;
            const bv = b.margin;
            if (av === null && bv === null) return b.total - a.total;
            if (av === null) return 1;
            if (bv === null) return -1;
            return (av - bv) * dir || b.total - a.total;
          }
          case "accuracy": {
            const av = a.avgAccuracy;
            const bv = b.avgAccuracy;
            if (av === null && bv === null) return b.total - a.total;
            if (av === null) return 1;
            if (bv === null) return -1;
            return (av - bv) * dir || b.total - a.total;
          }
          case "total":
          default:
            return (a.total - b.total) * dir || a.team.localeCompare(b.team);
        }
      });
  }, [allRows, category, outcomeFilter, exFilter, search, sortKey, sortDesc]);

  const toggleSort = (key: TeamPlaySortKey) => {
    if (sortKey === key) setSortDesc((prev) => !prev);
    else {
      setSortKey(key);
      setSortDesc(key !== "slot");
    }
  };

  const toggleExpand = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const visible = filtered.slice(0, limit);
  const hasCovers = visible.some((row) => row.setId !== null);

  return (
    <section
      className={styles.workspace}
      aria-label={tr("Beatmap team scores")}
    >
      <h2 className="sr-only">{tr("Beatmap team scores")}</h2>
      <div className={styles.toolbarCard}>
        <div className={styles.toolbarGroup}>
          <input
            type="search"
            className={styles.searchInput}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setLimit(TEAM_PAGE_SIZE);
            }}
            placeholder={tr("Search team, opponent or beatmap...")}
            aria-label={tr("Search")}
          />
          <select
            className={styles.selectCompact}
            value={outcomeFilter}
            onChange={(e) =>
              setOutcomeFilter(e.target.value as "all" | "win" | "loss")
            }
            aria-label={tr("Match outcome")}
          >
            <option value="all">{tr("All outcomes")}</option>
            <option value="win">{tr("Wins only")}</option>
            <option value="loss">{tr("Losses only")}</option>
          </select>
          {categories.length > 1 && (
            <div className={styles.modFilterRow} role="group" aria-label={tr("Mod category")}>
              <button
                type="button"
                className={styles.modFilterChip}
                aria-pressed={category === ""}
                onClick={() => setCategory("")}
              >
                {tr("All")}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={styles.modFilterChip}
                  style={{ "--chip-bg": slotModInfo(cat).bg } as CSSProperties}
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat === category ? "" : cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.toolbarGroup}>
          {exCount > 0 && (
            <div
              className={styles.segSwitch}
              role="group"
              aria-label={tr("Match mode")}
            >
              <button
                type="button"
                aria-pressed={exFilter === "all"}
                onClick={() => {
                  setExFilter("all");
                  setLimit(TEAM_PAGE_SIZE);
                }}
              >
                {tr("All")}
              </button>
              <button
                type="button"
                aria-pressed={exFilter === "regular"}
                onClick={() => {
                  setExFilter("regular");
                  setLimit(TEAM_PAGE_SIZE);
                }}
              >
                <span>{tr("Regular")}</span>
                <span className={styles.segCount}>
                  {format.number(regularCount)}
                </span>
              </button>
              <button
                type="button"
                className={styles.exTab}
                aria-pressed={exFilter === "ex"}
                onClick={() => {
                  setExFilter("ex");
                  setLimit(TEAM_PAGE_SIZE);
                }}
              >
                <span>EX</span>
                <span className={styles.segCount}>
                  {format.number(exCount)}
                </span>
              </button>
            </div>
          )}
          <span
            className={`${styles.metaPill}${exFilter === "ex" ? ` ${styles.metaPillEx}` : ""}`}
          >
            {tr("{value0} team games", {
              value0: format.number(filtered.length),
            })}
          </span>
        </div>
      </div>

      {!filtered.length ? (
        <div className={styles.emptyCard}>
          {tr("No team map scores match these filters.")}
        </div>
      ) : (
        <div className={styles.sheetFrame}>
          <div
            className={styles.tableScroll}
            tabIndex={0}
            role="region"
            aria-label={tr("Beatmap team scores")}
          >
            <table className={`event-table ${styles.sheet}`}>
              <colgroup>
                <col />
                <col className={styles.colSlot} />
                <col className={styles.colMap} />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col" className={styles.center}>
                    #
                  </th>
                  <SortHeader
                    label={tr("Slot")}
                    active={sortKey === "slot"}
                    desc={sortDesc}
                    onClick={() => toggleSort("slot")}
                    align="center"
                    className={styles.slotCell}
                  />
                  <th scope="col">{tr("Beatmap / Difficulty")}</th>
                  <th scope="col">{tr("Team")}</th>
                  <th scope="col" className={styles.center}>
                    {tr("W/L")}
                  </th>
                  <SortHeader
                    label={tr("Team score")}
                    active={sortKey === "total"}
                    desc={sortDesc}
                    onClick={() => toggleSort("total")}
                    align="center"
                  />
                  <SortHeader
                    label={tr("Margin")}
                    active={sortKey === "margin"}
                    desc={sortDesc}
                    onClick={() => toggleSort("margin")}
                    align="center"
                  />
                  <SortHeader
                    label={tr("Average accuracy")}
                    active={sortKey === "accuracy"}
                    desc={sortDesc}
                    onClick={() => toggleSort("accuracy")}
                    align="center"
                  />
                  <th scope="col" className={styles.center}>
                    {tr("standout_mods")}
                  </th>
                  <th scope="col" className={styles.center}>
                    {tr("Roster")}
                  </th>
                  <th scope="col" className={styles.center}>
                    {tr("Match")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row, index) => {
                  const rank = index + 1;
                  const isOpen = expanded.has(row.key);
                  const matchHref =
                    edition && referencesById.has(row.fixture)
                      ? publicMatchHref(edition, referencesById.get(row.fixture)!)
                      : null;
                  return (
                    <Fragment key={row.key}>
                      <tr>
                        <td className={styles.center}>
                          <span
                            className={styles.rankChip}
                            data-medal={rank <= 3 ? String(rank) : undefined}
                          >
                            {rank}
                          </span>
                        </td>
                        <td className={`${styles.center} ${styles.slotCell}`}>
                          <SlotPill slot={row.slot} />
                        </td>
                        <MapIdentityCell
                          beatmapId={row.beatmapId}
                          setId={row.setId}
                          showCover={hasCovers}
                          artist={row.artist}
                          title={row.title}
                          difficulty={row.difficulty}
                          extra={
                            row.exMode ? (
                              <span
                                className={styles.exBadge}
                                title={tr("EX mode")}
                              >
                                EX
                              </span>
                            ) : undefined
                          }
                        />
                        <td>
                          <strong>{row.team}</strong>
                          {row.opponent && (
                            <span className={styles.subText}>
                              vs {row.opponent}
                            </span>
                          )}
                        </td>
                        <td className={styles.center}>
                          {row.outcome ? (
                            <span
                              className={styles.outcomePill}
                              data-outcome={row.outcome}
                            >
                              {row.outcome === "win"
                                ? tr("W")
                                : row.outcome === "loss"
                                  ? tr("L")
                                  : tr("D")}
                            </span>
                          ) : (
                            <span className={styles.zero}>—</span>
                          )}
                        </td>
                        <td
                          className={`${styles.center} ${rank <= 3 ? styles.scoreAccent : styles.scoreBold}`}
                        >
                          {format.number(row.total)}
                        </td>
                        <td className={styles.center}>
                          {row.margin === null ? (
                            <span className={styles.zero}>—</span>
                          ) : (
                            <span
                              className={
                                row.margin >= 0
                                  ? styles.marginPos
                                  : styles.marginNeg
                              }
                            >
                              {row.margin > 0 ? "+" : ""}
                              {format.number(row.margin)}
                            </span>
                          )}
                        </td>
                        <td className={styles.center}>
                          {row.avgAccuracy === null
                            ? "—"
                            : `${format.number(row.avgAccuracy * 100, { maximumFractionDigits: 2 })}%`}
                        </td>
                        <td className={styles.center}>
                          <ModChips mods={row.teamMods} />
                        </td>
                        <td className={styles.center}>
                          <div className={styles.actionInline}>
                            <button
                              type="button"
                              className={styles.expandBtn}
                              aria-expanded={isOpen}
                              onClick={() => toggleExpand(row.key)}
                            >
                              {isOpen ? "▾" : "▸"} {row.playerCount}P
                            </button>
                          </div>
                        </td>
                        <td className={styles.center}>
                          {row.mp ? (
                            <a
                              className={styles.mpLink}
                              href={`https://osu.ppy.sh/community/matches/${row.mp}`}
                              target="_blank"
                              rel="noreferrer"
                            >
                              {row.fixtureLabel ?? tr("Match")}
                            </a>
                          ) : matchHref ? (
                            <Link className={styles.mpLink} href={matchHref}>
                              {row.fixtureLabel ?? tr("Match")}
                            </Link>
                          ) : (
                            <span className={styles.zero}>—</span>
                          )}
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className={styles.rosterRow}>
                          <td colSpan={11} className={styles.rosterCell}>
                            <div className={styles.rosterGrid}>
                              {row.roster.map((member) => (
                                <div
                                  key={`${row.key}-${member.osuId}`}
                                  className={styles.rosterMini}
                                >
                                  <div className={styles.rosterMiniTop}>
                                    <div className={styles.entity}>
                                      <Avatar
                                        osuId={member.osuId}
                                        username={member.player}
                                      />
                                      {edition ? (
                                        <Link
                                          className={styles.entityLink}
                                          href={`/players/${member.osuId}?edition=${edition}`}
                                        >
                                          {member.player}
                                        </Link>
                                      ) : (
                                        <strong>{member.player}</strong>
                                      )}
                                    </div>
                                    <ModChips mods={member.mods} />
                                  </div>
                                  <div className={styles.rosterMiniTop}>
                                    <span className={styles.scoreAccent}>
                                      {format.number(member.score)}
                                    </span>
                                    <span className={styles.subText}>
                                      {member.accuracy !== null
                                        ? `${format.number(member.accuracy * 100, { maximumFractionDigits: 2 })}%`
                                        : "—"}
                                      {member.combo !== null
                                        ? ` · ${format.number(member.combo)}×`
                                        : ""}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filtered.length > visible.length && (
            <div className={styles.loadMoreRow}>
              <button
                type="button"
                className={styles.loadMoreBtn}
                onClick={() => setLimit((prev) => prev + TEAM_PAGE_SIZE)}
              >
                {tr("Show more ({value0} remaining)", {
                  value0: format.number(filtered.length - visible.length),
                })}
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/* =========================================================
   4 & 5. #team-placements & #player-placements Matrix
   ========================================================= */

type MatrixDisplayMode = "both" | "rank" | "score";
type MatrixSortKey = "avgPlacement" | "avgScore" | "mapsPlayed" | "firstPlace";

export function StatisticsPlacementMatrix({
  eligibleScores,
  mode,
  teamFilter = "",
  edition,
}: {
  eligibleScores: EventScore[];
  mode: "team" | "player";
  teamFilter?: string;
  edition?: string;
}) {
  const tr = useAppTranslations();
  const format = useFormatter();
  const [category, setCategory] = useState("");
  const [displayMode, setDisplayMode] = useState<MatrixDisplayMode>("both");
  const [minMaps, setMinMaps] = useState(0);
  const [sortKey, setSortKey] = useState<MatrixSortKey>("avgPlacement");
  const [sortDesc, setSortDesc] = useState(false);

  const matrix = useMemo(
    () =>
      buildPlacementMatrix({
        eligibleScores,
        mode,
        teamFilter,
        categoryFilter: category,
        minMaps: mode === "player" ? minMaps : 0,
      }),
    [eligibleScores, mode, teamFilter, category, minMaps],
  );

  const sortedRows = useMemo(() => {
    const dir = sortDesc ? -1 : 1;
    return [...matrix.rows].sort((a, b) => {
      switch (sortKey) {
        case "avgScore":
          return (
            ((a.avgScore ?? -1) - (b.avgScore ?? -1)) * dir ||
            a.name.localeCompare(b.name)
          );
        case "mapsPlayed":
          return (
            (a.mapsPlayed - b.mapsPlayed) * dir ||
            (a.avgPlacement ?? 999) - (b.avgPlacement ?? 999)
          );
        case "firstPlace":
          return (
            (a.firstPlaceCount - b.firstPlaceCount) * dir ||
            (a.avgPlacement ?? 999) - (b.avgPlacement ?? 999)
          );
        case "avgPlacement":
        default: {
          const av = a.avgPlacement;
          const bv = b.avgPlacement;
          if (av === null && bv === null) return a.name.localeCompare(b.name);
          if (av === null) return 1;
          if (bv === null) return -1;
          return (
            (av - bv) * dir ||
            (b.avgScore ?? 0) - (a.avgScore ?? 0)
          );
        }
      }
    });
  }, [matrix.rows, sortKey, sortDesc]);

  const toggleSort = (key: MatrixSortKey) => {
    if (sortKey === key) setSortDesc((prev) => !prev);
    else {
      setSortKey(key);
      setSortDesc(key !== "avgPlacement");
    }
  };

  const title =
    mode === "team" ? tr("Team placements") : tr("Player placements");

  return (
    <section className={styles.workspace} aria-label={title}>
      <h2 className="sr-only">{title}</h2>
      <div className={styles.toolbarCard}>
        <div className={styles.toolbarGroup}>
          {mode === "player" && matrix.maps.length >= 3 && (
            <label className={styles.filterInline}>
              <span>{tr("Min maps")}</span>
              <select
                className={styles.selectCompact}
                value={minMaps}
                onChange={(e) => setMinMaps(Number(e.target.value))}
              >
                <option value={0}>{tr("Any")}</option>
                <option value={3}>{tr("At least 3 maps")}</option>
                {matrix.maps.length >= 5 && (
                  <option value={5}>{tr("At least 5 maps")}</option>
                )}
              </select>
            </label>
          )}
          {matrix.categories.length > 1 && (
            <div className={styles.modFilterRow} role="group" aria-label={tr("Mod category")}>
              <button
                type="button"
                className={styles.modFilterChip}
                aria-pressed={category === ""}
                onClick={() => setCategory("")}
              >
                {tr("All")}
              </button>
              {matrix.categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  className={styles.modFilterChip}
                  style={{ "--chip-bg": slotModInfo(cat).bg } as CSSProperties}
                  aria-pressed={category === cat}
                  onClick={() => setCategory(cat === category ? "" : cat)}
                >
                  {cat}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className={styles.toolbarGroup}>
          <div
            className={styles.segSwitch}
            role="group"
            aria-label={tr("Matrix display")}
          >
            <button
              type="button"
              aria-pressed={displayMode === "both"}
              onClick={() => setDisplayMode("both")}
            >
              {tr("Rank + Score")}
            </button>
            <button
              type="button"
              aria-pressed={displayMode === "rank"}
              onClick={() => setDisplayMode("rank")}
            >
              {tr("Rank heatmap")}
            </button>
            <button
              type="button"
              aria-pressed={displayMode === "score"}
              onClick={() => setDisplayMode("score")}
            >
              {tr("Score")}
            </button>
          </div>
        </div>
      </div>

      {!sortedRows.length || !matrix.maps.length ? (
        <div className={styles.emptyCard}>
          {tr("No placement records match these filters.")}
        </div>
      ) : (
        <div className={styles.sheetFrame}>
          <div
            className={styles.tableScroll}
            tabIndex={0}
            role="region"
            aria-label={title}
          >
            <table
              className={`event-table ${styles.sheet} ${styles.matrixTable}`}
            >
              <thead>
                <tr>
                  <th scope="col" className={styles.stickyCol}>
                    {mode === "team" ? tr("Team") : tr("Player")}
                  </th>
                  <SortHeader
                    label={tr("Average placement")}
                    active={sortKey === "avgPlacement"}
                    desc={sortDesc}
                    onClick={() => toggleSort("avgPlacement")}
                    align="center"
                  />
                  <SortHeader
                    label={tr("Average score")}
                    active={sortKey === "avgScore"}
                    desc={sortDesc}
                    onClick={() => toggleSort("avgScore")}
                    align="num"
                  />
                  <SortHeader
                    label={tr("Maps played")}
                    active={sortKey === "mapsPlayed"}
                    desc={sortDesc}
                    onClick={() => toggleSort("mapsPlayed")}
                    align="center"
                  />
                  <SortHeader
                    label="#1"
                    active={sortKey === "firstPlace"}
                    desc={sortDesc}
                    onClick={() => toggleSort("firstPlace")}
                    align="center"
                  />
                  {matrix.maps.map((map) => (
                    <th
                      scope="col"
                      key={map.key}
                      className={styles.center}
                      title={`${map.round} · ${map.slot} · ${map.title}`}
                    >
                      <SlotPill slot={map.slot} />
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sortedRows.map((row, index) => {
                  const rank = index + 1;
                  return (
                    <tr key={row.id}>
                      <td className={styles.stickyCol}>
                        <div className={styles.entity}>
                          <span
                            className={styles.rankChip}
                            data-medal={rank <= 3 ? String(rank) : undefined}
                          >
                            {rank}
                          </span>
                          {mode === "player" && row.osuId !== null && (
                            <Avatar osuId={row.osuId} username={row.name} />
                          )}
                          <div>
                            {mode === "player" &&
                            row.osuId !== null &&
                            edition ? (
                              <Link
                                className={styles.entityLink}
                                href={`/players/${row.osuId}?edition=${edition}`}
                              >
                                {row.name}
                              </Link>
                            ) : (
                              <strong>{row.name}</strong>
                            )}
                            {mode === "player" && row.team && (
                              <span className={styles.subText}>{row.team}</span>
                            )}
                          </div>
                        </div>
                      </td>
                      <td
                        className={`${styles.center} ${rank === 1 ? styles.scoreAccent : styles.scoreBold}`}
                      >
                        {row.avgPlacement === null
                          ? "—"
                          : format.number(row.avgPlacement, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                      </td>
                      <td className={`${styles.num} ${styles.scoreBold}`}>
                        {row.avgScore === null
                          ? "—"
                          : format.number(Math.round(row.avgScore))}
                      </td>
                      <td className={styles.center}>
                        <span className={styles.countChip}>
                          {row.mapsPlayed} / {matrix.maps.length}
                        </span>
                      </td>
                      <td className={styles.center}>
                        {row.firstPlaceCount > 0 ? (
                          <span className={styles.rankChip} data-medal="1">
                            {row.firstPlaceCount}
                          </span>
                        ) : (
                          <span className={styles.zero}>0</span>
                        )}
                      </td>
                      {matrix.maps.map((map) => {
                        const cell = row.cells[map.key];
                        if (!cell) {
                          return (
                            <td key={map.key} className={styles.heatCell}>
                              <span className={styles.zero}>—</span>
                            </td>
                          );
                        }
                        const tier =
                          cell.rank <= 3
                            ? String(cell.rank)
                            : cell.rank <=
                                Math.ceil(cell.totalCompetitors / 2)
                              ? "top"
                              : undefined;
                        return (
                          <td
                            key={map.key}
                            className={styles.heatCell}
                            title={`#${cell.rank} / ${cell.totalCompetitors} · ${format.number(cell.score)}`}
                          >
                            <div className={styles.heatBox} data-tier={tier}>
                              {displayMode !== "score" && (
                                <span className={styles.heatRank}>
                                  #{cell.rank}
                                </span>
                              )}
                              {displayMode === "both" && (
                                <span className={styles.heatScore}>
                                  {formatCompactScore(cell.score)}
                                </span>
                              )}
                              {displayMode === "score" && (
                                <span className={styles.heatScoreSolo}>
                                  {formatCompactScore(cell.score)}
                                </span>
                              )}
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
