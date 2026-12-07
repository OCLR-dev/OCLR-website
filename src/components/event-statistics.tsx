"use client";
import { selectFragment, useUrlFragment } from "./url-fragment";
import { Avatar } from "./avatar";
import { PlayerClassBadge } from "./player-class-badge";
import { StatisticsNotice } from "./statistics-notice";
import { PageHeading } from "./ui";
import { useMemo, useState, type ReactNode } from "react";
import { useFormatter } from "next-intl";
import {
  rateSeasonSeries,
  seasonSeriesOptions,
  visibleSeriesPlayers,
  type SeasonSeries,
} from "@/lib/season-series-model";
import { classifyPlayer, type PlayerClass } from "@/lib/player-class";
import type { PlayerRating } from "@/lib/yumu-rating";
import Link from "./pending-link";
import { useAppTranslations } from "@/i18n/shared";
import type { PublicArchiveStatistics } from "@/lib/archive-statistics-reads";
import { publicMatchHref } from "@/lib/public-url-aliases";
import { eventMappoolRows } from "@/lib/archive-mappool-statistics";
import type { EventScore } from "@/lib/event-statistics";
import {
  eventGameKey,
  eventTeamGameKey,
  eventTeamGames,
  eventMapKey,
  eventPlacementRows,
  groupEventMaps,
} from "@/lib/event-statistics-model";
import styles from "./event-statistics.module.css";
const views = [
  { id: "performance", label: "Performance scores", sort: "Average score" },
  { id: "mappools", label: "Mappool statistics", sort: "Map" },
  {
    id: "individual-leaderboard",
    label: "Individual leaderboard",
    sort: "Score",
  },
  { id: "team-leaderboard", label: "Team leaderboard", sort: "Team score" },
  { id: "team-placements", label: "Team placements", sort: "Average score" },
  { id: "solo-placements", label: "Solo placements", sort: "Average score" },
  { id: "yumu-rating-series", label: "YumuRating Series", sort: "MRA" },
];
const SERIES_VIEW = views.length - 1;
const percentageColumns = new Set([
  "Accuracy",
  "Average accuracy",
  "Participation rate",
  "Pick rate",
  "Ban rate",
]);
export function EventStatistics({
  scores,
  coverage,
  matchReferences,
  series = null,
  roundRatings,
  edition,
}: {
  scores: EventScore[];
  coverage?: PublicArchiveStatistics;
  matchReferences?: [string, string][];
  series?: SeasonSeries | null;
  roundRatings?: ReactNode;
  edition?: string;
}) {
  const tr = useAppTranslations();
  const fragment = useUrlFragment();
  const selected = views.findIndex(({ id }) => fragment === `#${id}`);
  const view =
    selected >= 0 ? selected : !scores.length && series ? SERIES_VIEW : 0;
  const [previousView, setPreviousView] = useState(view);
  const [round, setRound] = useState(""),
    [team, setTeam] = useState(""),
    [slot, setSlot] = useState(""),
    [query, setQuery] = useState(""),
    [guideOpen, setGuideOpen] = useState(false);
  const showSeries = view === SERIES_VIEW;
  const [selectedSort, setSort] = useState(views[view].sort),
    [selectedDescending, setDescending] = useState(true);
  const seriesOptions = useMemo(() => seasonSeriesOptions(series), [series]);
  const ranking = useMemo(
    () => (showSeries ? rateSeasonSeries(series, round, slot) : null),
    [showSeries, series, round, slot],
  );
  const eligible = showSeries
    ? []
    : scores.filter(
        (s) =>
          (!round || s.round === round) && (!slot || eventMapKey(s) === slot),
      );
  const plays = eligible.filter((s) => !team || s.teamId === team);
  const coverageFixtures = coverage?.fixtures.filter(
    (f) => !round || f.stage === round,
  );
  const referencesById = new Map(matchReferences);
  const format = useFormatter();
  const number = (
    value: number,
    maximumFractionDigits = 0,
    minimumFractionDigits = 0,
  ) => format.number(value, { minimumFractionDigits, maximumFractionDigits });
  const avg = (s: EventScore[], key: "score" | "accuracy") => {
    const values = s.flatMap((p) => (p[key] === null ? [] : [p[key]!]));
    return values.length
      ? values.reduce((a, b) => a + b, 0) / values.length
      : null;
  };
  type Cell = string | number | null;
  type Row = Record<string, Cell>;
  let columns: string[] = [];
  let rows: Row[] = [];
  const poolFixtures = coverage?.poolFixtures;
  const maps = groupEventMaps(view >= 4 ? eligible : plays);
  const placementLabels = new Map<string, string>(
    maps.flatMap((map): [string, string][] => [
      [`${map.key}:rank`, `${map.label} #`],
      [`${map.key}:score`, `${map.label} ${tr("Score")}`],
    ]),
  );
  const labels: Record<string, string> = {
    MRA: "MRA",
    ERA: "ERA",
    DRA: "DRA",
    RWS: "RWS",
    "Player evaluation": tr("Player evaluation"),
    Appearances: tr("Appearances"),
    "Raw MP score": tr("Raw MP score"),
    "Score multiplier": tr("Score multiplier"),
    "Applicable matches": tr("Applicable matches"),
    "Unknown mappool matches": tr("Unknown mappool matches"),
    "Pick coverage": tr("Pick coverage"),
    "Ban coverage": tr("Ban coverage"),
  };
  if (view === 0) {
    columns = [
      "Player",
      "Team",
      "MC",
      "Played",
      "Participation rate",
      "MVPs",
      "Average score",
      "Average accuracy",
      "Highest score",
      "Grade",
      "Map",
      "Mods",
      "Match",
    ];
    const highestByGame = new Map<string, number>();
    const gamesByTeam = new Map<string, Set<string>>();
    // MVPs are compared with the entire game, including teams hidden by the filter.
    for (const play of eligible) {
      const game = eventGameKey(play);
      highestByGame.set(
        game,
        Math.max(highestByGame.get(game) ?? -Infinity, play.score),
      );
      const games = gamesByTeam.get(play.teamId);
      if (games) games.add(game);
      else gamesByTeam.set(play.teamId, new Set([game]));
    }
    const playsByPlayer = new Map<number, EventScore[]>();
    for (const play of plays) {
      const player = playsByPlayer.get(play.osuId);
      if (player) player.push(play);
      else playsByPlayer.set(play.osuId, [play]);
    }
    rows = [...playsByPlayer.values()].map((p) => {
      const best = [...p].sort(
        (a, b) =>
          b.score - a.score ||
          a.osuId - b.osuId ||
          eventGameKey(a).localeCompare(eventGameKey(b)),
      )[0];
      return {
        _osuId: best.osuId,
        Player: best.player,
        Team: best.team,
        MC: p[0].mc ?? null,
        Played: p.length,
        "Participation rate": p.length / gamesByTeam.get(best.teamId)!.size,
        MVPs: p.filter(
          (play) => play.score === highestByGame.get(eventGameKey(play)),
        ).length,
        "Average score": avg(p, "score"),
        "Average accuracy": avg(p, "accuracy"),
        "Highest score": best.score,
        Grade: best.grade ?? null,
        Map: best.slot,
        Mods: best.mods,
        Match: best.mp,
      };
    });
  } else if (view === 1) {
    columns = [
      "Map",
      "Beatmap",
      "Map ID",
      "Best player",
      "Score",
      "Accuracy",
      "Mods",
      "Match",
      "Best team",
      "Team score",
      "Team match",
      "Average score",
      "Average accuracy",
      "Average team score",
      "Picks",
      "Pick rate",
      "Bans",
      "Ban rate",
      "Applicable matches",
      "Unknown mappool matches",
      "Pick coverage",
      "Ban coverage",
    ];
    rows = eventMappoolRows(scores, poolFixtures, round, team, slot).map(
      ({ map, plays: p, ...stats }) => {
        const best = [...p].sort(
          (a, b) =>
            b.score - a.score ||
            a.osuId - b.osuId ||
            eventGameKey(a).localeCompare(eventGameKey(b)),
        )[0];
        const teams = eventTeamGames(p);
        return {
          Map: `${map.round} · ${map.slot}`,
          Beatmap: map.title,
          "Map ID": map.mapId,
          _bestOsuId: best?.osuId ?? null,
          "Best player": best?.player ?? null,
          Score: best?.score ?? null,
          Accuracy: best?.accuracy ?? null,
          Mods: best?.mods ?? null,
          Match: best?.mp ?? null,
          "Best team": teams[0]?.name ?? null,
          "Team score": teams[0]?.total ?? null,
          "Team match": teams[0]?.mp ?? null,
          "Average score": avg(p, "score"),
          "Average accuracy": avg(p, "accuracy"),
          "Average team score": teams.length
            ? teams.reduce((n, s) => n + s.total, 0) / teams.length
            : null,
          Picks: stats.picks,
          "Pick rate": stats.pickRate,
          Bans: stats.bans,
          "Ban rate": stats.banRate,
          "Applicable matches": stats.applicable,
          "Unknown mappool matches": stats.unknown,
          "Pick coverage": stats.pickCoverage,
          "Ban coverage": stats.banCoverage,
        };
      },
    );
  } else if (view === 2 || view === 3) {
    columns =
      view === 2
        ? [
            "Map",
            "Beatmap",
            "Player",
            "Team",
            "Score",
            "Accuracy",
            "Combo",
            "Mods",
            "Match",
          ]
        : [
            "Map",
            "Team",
            "Player",
            "Score",
            "Accuracy",
            "Mods",
            "Team score",
            "Match",
          ];
    if (plays.some((s) => (s.scoreMultiplier ?? 1) !== 1))
      columns.splice(
        columns.indexOf("Score") + 1,
        0,
        "Raw MP score",
        "Score multiplier",
      );
    const teamTotals =
      view === 3
        ? new Map(eventTeamGames(plays).map(({ key, total }) => [key, total]))
        : null;
    rows = plays.map((s) => ({
      _osuId: s.osuId,
      Map: s.slot,
      Beatmap: s.title,
      Player: s.player,
      Team: s.team,
      Score: s.score,
      "Raw MP score": s.rawScore ?? s.score,
      "Score multiplier": s.scoreMultiplier ?? 1,
      Accuracy: s.accuracy,
      Combo: s.combo,
      Mods: s.mods,
      Match: s.mp,
      "Team score": teamTotals?.get(eventTeamGameKey(s)) ?? null,
    }));
  } else if (ranking) {
    columns = [
      "Player",
      "Team",
      "Player evaluation",
      "Appearances",
      "MRA",
      "ERA",
      "DRA",
      "RWS",
    ];
    rows = visibleSeriesPlayers(ranking.players, team, query).map((p) => ({
      _rank: p.rank,
      _osuId: p.userId,
      Player: p.username,
      Team: p.team,
      "Player evaluation": null,
      Appearances: p.appearances,
      MRA: p.mra,
      ERA: p.era,
      DRA: p.dra,
      RWS: p.rws,
    }));
  } else {
    columns = [
      view === 4 ? "Team" : "Player",
      "Average placement",
      "Average score",
      ...maps.flatMap((map) => [`${map.key}:rank`, `${map.key}:score`]),
    ];
    rows = eventPlacementRows(eligible, view === 4 ? "team" : "player", team);
  }
  const needle = query.trim().toLowerCase();
  rows = rows.filter(
    (row) =>
      showSeries ||
      !needle ||
      columns.some((column) => {
        const value = row[column];
        const raw = String(value ?? "").toLowerCase();
        if (raw.includes(needle)) return true;
        if (typeof value !== "number") return false;
        const displayed = cell(column, value, row);
        return typeof displayed === "string" && displayed.includes(needle);
      }),
  );
  const sort = columns.includes(selectedSort) ? selectedSort : views[view].sort;
  const descending = sort === selectedSort ? selectedDescending : true;
  rows.sort((a, b) => {
    const x = a[sort],
      y = b[sort];
    if (x == null && y == null) return 0;
    if (x == null) return 1;
    if (y == null) return -1;
    return (
      (typeof x === "number" && typeof y === "number"
        ? x - y
        : String(x).localeCompare(String(y))) * (descending ? -1 : 1)
    );
  });
  function cell(key: string, value: Cell, row: Row) {
    if (value === null || value === undefined) return "—";
    const playerEdition = coverage?.slug ?? (showSeries ? edition : undefined);
    if ((key === "Player" || key === "Best player") && playerEdition) {
      const osuId = row[key === "Best player" ? "_bestOsuId" : "_osuId"];
      if (typeof osuId === "number")
        return (
          <Link href={`/players/${osuId}?edition=${playerEdition}`}>
            {value}
          </Link>
        );
    }
    if ((key === "Match" || key === "Team match") && typeof value === "number")
      return (
        <a
          href={`https://osu.ppy.sh/community/matches/${value}`}
          target="_blank"
          rel="noreferrer"
        >
          {value} ↗
        </a>
      );
    if (key === "Map ID" && typeof value === "number")
      return <a href={`https://osu.ppy.sh/b/${value}`}>{value} ↗</a>;
    if (typeof value !== "number") return value;
    if (percentageColumns.has(key)) return `${number(value * 100, 2)}%`;
    if (["MRA", "ERA", "DRA", "RWS"].includes(key)) return number(value, 4, 4);
    if (key === "Score multiplier") return number(value, 4);
    return number(value, key === "MC" || key === "Average placement" ? 3 : 0);
  }
  function mapOptions(index: number, selectedRound: string) {
    if (index === SERIES_VIEW)
      return seriesOptions.maps.filter(
        (m) => !selectedRound || m.round === selectedRound,
      );
    if (index === 1)
      return eventMappoolRows(scores, poolFixtures, selectedRound).map(
        ({ key, map }) => ({
          value: key,
          label: `${map.round} · ${map.slot} · ${map.mapId ?? map.title}`,
        }),
      );
    const roundScores = selectedRound
      ? scores.filter((s) => s.round === selectedRound)
      : scores;
    return groupEventMaps(roundScores).map(({ key, label }) => ({
      value: key,
      label,
    }));
  }
  function filters(index: number) {
    const isSeries = index === SERIES_VIEW;
    return [
      {
        label: "Rounds",
        value: round,
        set: (next: string) => {
          setRound(next);
          if (
            next &&
            slot &&
            !mapOptions(index, next).some((m) => m.value === slot)
          )
            setSlot("");
        },
        options: isSeries
          ? seriesOptions.rounds
          : (coverage?.stages ?? [...new Set(scores.map((s) => s.round))]).map(
              (value) => ({ value, label: value }),
            ),
      },
      {
        label: "Team",
        value: team,
        set: setTeam,
        options: isSeries
          ? seriesOptions.teams
          : (coverage?.teams.map((t) => ({ value: t.id, label: t.name })) ?? [
              ...new Map(
                scores.map((s) => [
                  s.teamId,
                  { value: s.teamId, label: s.team },
                ]),
              ).values(),
            ]),
      },
      {
        label: "Map",
        value: slot,
        set: setSlot,
        options: mapOptions(index, round),
      },
    ];
  }
  if (view !== previousView) {
    setPreviousView(view);
    setSort(views[view].sort);
    if (showSeries) setDescending(true);
    for (const { value, set, options } of filters(view)) {
      if (value && !options.some((option) => option.value === value)) set("");
    }
  }
  const seriesMeta = useMemo(() => {
    if (!ranking)
      return new Map<
        number,
        {
          player: PlayerRating & { username: string; team: string };
          classification: PlayerClass | null;
        }
      >();
    const total = ranking.players.length;
    return new Map(
      ranking.players.map((p) => [
        p.userId,
        { player: p, classification: classifyPlayer(p, total) },
      ]),
    );
  }, [ranking]);
  const maxSeriesMra = useMemo(
    () => (ranking ? Math.max(...ranking.players.map((p) => p.mra), 1) : 1),
    [ranking],
  );
  const seriesMetricHints: Partial<Record<string, string>> = {
    MRA: tr(
      "MRA v4 combines 61.8% ERA and 38.2% DRA from guidance-score ratings. Higher is better. No star weighting is applied.",
    ),
    ERA: tr("Expected performance rating based on map score distribution."),
    DRA: tr("Direct performance rating measuring match score margin."),
    RWS: tr("Relative winning share across won maps; tied maps give zero RWS."),
  };
  const seriesNumericColumns = new Set([
    "Appearances",
    "MRA",
    "ERA",
    "DRA",
    "RWS",
  ]);
  const viewFilters = filters(view);
  const scopeFilters = viewFilters.filter(
    (f) => f.label === "Rounds" || f.label === "Map",
  );
  const displayFilters = viewFilters.filter((f) => f.label === "Team");
  const hasActiveFilters = Boolean(round || team || slot || query.trim());
  const clearAllFilters = () => {
    setRound("");
    setTeam("");
    setSlot("");
    setQuery("");
  };
  const playerEdition = coverage?.slug ?? (showSeries ? edition : undefined);
  const seriesTop3 =
    showSeries && ranking && rows.length >= 3 && !needle
      ? [...rows]
          .sort((a, b) => Number(a._rank ?? 0) - Number(b._rank ?? 0))
          .slice(0, 3)
      : [];
  const coveragePct =
    ranking && ranking.publicFixtures > 0
      ? Math.round((ranking.fullyRated / ranking.publicFixtures) * 100)
      : 0;
  const coverageComplete =
    ranking !== null &&
    ranking.publicFixtures > 0 &&
    ranking.fullyRated >= ranking.publicFixtures;

  function renderFilterControl({
    label,
    value,
    set,
    options,
  }: ReturnType<typeof filters>[number]) {
    return (
      <label key={label} className={styles.filterField}>
        <span>{tr(label)}</span>
        <select
          className={styles.filterSelect}
          data-select-compact=""
          value={value}
          onChange={(e) => set(e.target.value)}
        >
          <option value="">{tr("All")}</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <section className={`event-statistics ${styles.statistics}`}>
      <PageHeading title={tr("Statistics")} />
      {coverage && !showSeries && (
        <StatisticsNotice>
          <p className="muted">
            {view === 1
              ? tr(
                  "Scores and picks use reviewed and published MP games. Bans use published schedule records. Missing data is not zero.",
                )
              : tr(
                  "Only reviewed and published MP games are counted. Missing data is not zero.",
                )}
          </p>
          <p className="muted">
            {tr("Known accuracy")}{" "}
            {plays.filter((p) => p.accuracy !== null).length} / {plays.length} ·{" "}
            {tr("Known combo")} {plays.filter((p) => p.combo !== null).length} /{" "}
            {plays.length}
          </p>
          <details>
            <summary>{tr("Match coverage")}</summary>
            <ul className="statistics-coverage">
              {coverageFixtures!.map((f) => (
                <li key={f.id}>
                  <Link
                    href={publicMatchHref(coverage.slug, referencesById.get(f.id) ?? f.id)}
                  >
                    {f.stage} · {f.label}
                  </Link>
                  <span>
                    {f.covered ? tr("Published") : tr("Not yet covered")}
                    {f.technicalAdjudication && (
                      <>
                        {" "}
                        · {tr(
                          "Technical adjudication; recorded series score",
                        )}{" "}
                        {f.score?.join(" : ")}.{" "}
                        {tr(
                          "Player statistics reflect recorded MP scores only.",
                        )}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </details>
          {view === 1 && (
            <p className="muted">
              {tr(
                "Rates require known mappools and complete coverage. Coverage shows recorded / applicable matches. Unknown mappool matches are listed separately.",
              )}
            </p>
          )}
        </StatisticsNotice>
      )}
      {coverage && !showSeries && (
        <section aria-label={tr("Statistics coverage")}>
          <div className="statistics-summary">
            <div>
              <strong>
                {coverageFixtures!.filter((f) => f.covered).length} /{" "}
                {coverageFixtures!.length}
              </strong>
              <span>{tr("Reviewed matches")}</span>
            </div>
            <div>
              <strong>{new Set(plays.map(eventGameKey)).size}</strong>
              <span>{tr("Scoring games")}</span>
            </div>
            <div>
              <strong>{new Set(plays.map((p) => p.osuId)).size}</strong>
              <span>{tr("Players with data")}</span>
            </div>
          </div>
        </section>
      )}

      <div className={styles.commandCard}>
        <div className={`event-tabs ${styles.tabsRow}`}>
          {views.map(({ id, label }, i) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === i}
              onClick={() => selectFragment(`#${id}`)}
            >
              {tr(label)}
            </button>
          ))}
        </div>

        <div className={`event-tools ${styles.filtersRow}`}>
          <div className={styles.filterGroups}>
            {showSeries ? (
              <>
                <div className={styles.filterGroupBlock}>
                  <span className={styles.groupCaption}>
                    <span className={styles.groupDot} aria-hidden="true" />
                    {tr("Rating scope (recalculates ratings)")}
                  </span>
                  <div className={styles.filterGroupFields}>
                    {scopeFilters.map(renderFilterControl)}
                  </div>
                </div>
                <span className={styles.filterDivider} aria-hidden="true" />
                <div className={styles.filterGroupBlock}>
                  <span className={styles.groupCaption}>
                    <span
                      className={`${styles.groupDot} ${styles.groupDotSoft}`}
                      aria-hidden="true"
                    />
                    {tr("Display filters (keeps original ranks)")}
                  </span>
                  <div className={styles.filterGroupFields}>
                    {displayFilters.map(renderFilterControl)}
                    <label className={styles.filterField}>
                      <span>{tr("Search")}</span>
                      <span className={styles.searchWrap}>
                        <svg
                          className={styles.searchIcon}
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <circle cx="11" cy="11" r="7" />
                          <path d="m20 20-3.5-3.5" />
                        </svg>
                        <input
                          className={styles.searchInput}
                          value={query}
                          placeholder={tr("Search player or UID…")}
                          onChange={(e) => setQuery(e.target.value)}
                        />
                        {query && (
                          <button
                            type="button"
                            className={styles.clearSearchBtn}
                            aria-label={tr("Clear")}
                            onClick={() => setQuery("")}
                          >
                            ×
                          </button>
                        )}
                      </span>
                    </label>
                  </div>
                </div>
              </>
            ) : (
              <>
                {viewFilters.map(renderFilterControl)}
                <label className={styles.filterField}>
                  <span>{tr("Search")}</span>
                  <span className={styles.searchWrap}>
                    <svg
                      className={styles.searchIcon}
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <circle cx="11" cy="11" r="7" />
                      <path d="m20 20-3.5-3.5" />
                    </svg>
                    <input
                      className={styles.searchInput}
                      value={query}
                      placeholder={tr("Search…")}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                    {query && (
                      <button
                        type="button"
                        className={styles.clearSearchBtn}
                        aria-label={tr("Clear")}
                        onClick={() => setQuery("")}
                      >
                        ×
                      </button>
                    )}
                  </span>
                </label>
              </>
            )}
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              className={`secondary ${styles.resetBtn}`}
              onClick={clearAllFilters}
            >
              {tr("Reset filters")}
            </button>
          )}
        </div>
      </div>

      {ranking && (
        <>
          <div className={styles.kpiGrid}>
            <div className={styles.kpiCard}>
              <div className={styles.kpiTop}>
                <span className={styles.kpiLabel}>
                  {tr("Fully rated public matches (before map filter)")}
                </span>
                <span
                  className={styles.statusPill}
                  data-status={coverageComplete ? "complete" : "partial"}
                >
                  {coverageComplete ? tr("Complete") : tr("Partial coverage")}
                </span>
              </div>
              <div className={styles.kpiValue}>
                {number(ranking.fullyRated)} / {number(ranking.publicFixtures)}
              </div>
              <div className={styles.progressTrack} aria-hidden="true">
                <span
                  className={styles.progressFill}
                  data-complete={coverageComplete}
                  style={{ width: `${coveragePct}%` }}
                />
              </div>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>{tr("Scoring games")}</span>
              <div className={styles.kpiValue}>{number(ranking.gameCount)}</div>
              <span className={styles.kpiSub}>
                {slot
                  ? (seriesOptions.maps.find((m) => m.value === slot)?.label ??
                    slot)
                  : round
                    ? (seriesOptions.rounds.find((r) => r.value === round)
                        ?.label ?? round)
                    : tr("All")}
              </span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>{tr("Appearances")}</span>
              <div className={styles.kpiValue}>
                {number(ranking.scoreCount)}
              </div>
              <span className={styles.kpiSub}>
                {tr("Approved public MP scores")}
              </span>
            </div>
            <div className={styles.kpiCard}>
              <span className={styles.kpiLabel}>{tr("Players with data")}</span>
              <div className={styles.kpiValue}>
                {number(ranking.players.length)}
              </div>
              <span className={styles.kpiSub}>
                {rows.length === ranking.players.length
                  ? tr("Showing all {count} players", {
                      count: ranking.players.length,
                    })
                  : tr("Showing {shown} of {total}", {
                      shown: rows.length,
                      total: ranking.players.length,
                    })}
              </span>
            </div>
          </div>

          {seriesTop3.length === 3 && (
            <div
              className={styles.podiumGrid}
              aria-label={tr("Top rated players")}
            >
              {seriesTop3.map((r) => {
                const rankNum = Number(r._rank ?? 0);
                const osuId = Number(r._osuId ?? 0);
                const username = String(r.Player ?? "");
                const teamName = String(r.Team ?? "");
                const meta = seriesMeta.get(osuId);
                return (
                  <article
                    key={osuId}
                    className={styles.podiumCard}
                    data-rank={rankNum <= 3 ? rankNum : undefined}
                  >
                    <div className={styles.podiumHead}>
                      <div className={styles.podiumPlayer}>
                        <span
                          className={styles.rankPill}
                          data-rank={rankNum <= 3 ? rankNum : undefined}
                        >
                          {rankNum}
                        </span>
                        <Avatar osuId={osuId} username={username} />
                        <div className={styles.podiumNameWrap}>
                          {playerEdition ? (
                            <Link
                              className={styles.podiumName}
                              href={`/players/${osuId}?edition=${playerEdition}`}
                            >
                              {username}
                            </Link>
                          ) : (
                            <span className={styles.podiumName}>
                              {username}
                            </span>
                          )}
                          <span className={styles.podiumTeam}>
                            {teamName} · {number(Number(r.Appearances ?? 0))}
                          </span>
                        </div>
                      </div>
                      <div className={styles.podiumMra}>
                        <span className={styles.podiumMraVal}>
                          {number(Number(r.MRA ?? 0), 4, 4)}
                        </span>
                        <span className={styles.podiumMraLbl}>{"MRA"}</span>
                      </div>
                    </div>
                    <div className={styles.podiumMetrics}>
                      <span className={styles.miniStat}>
                        {"ERA"}{" "}
                        <strong>{number(Number(r.ERA ?? 0), 4, 4)}</strong>
                      </span>
                      <span className={styles.miniStat}>
                        {"DRA"}{" "}
                        <strong>{number(Number(r.DRA ?? 0), 4, 4)}</strong>
                      </span>
                      <span className={styles.miniStat}>
                        {"RWS"}{" "}
                        <strong>{number(Number(r.RWS ?? 0), 4, 4)}</strong>
                      </span>
                      {meta?.classification && (
                        <PlayerClassBadge
                          classification={meta.classification}
                          showNotes={false}
                        />
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </>
      )}

      {showSeries ? (
        <div className={styles.sectionCard}>
          <div className={styles.sectionHeader}>
            <div className={styles.sectionTitleGroup}>
              <h2>{tr(views[view].label)}</h2>
              <span className={styles.countChip}>{number(rows.length)}</span>
            </div>
            <button
              type="button"
              className={`secondary ${styles.guideToggle}`}
              aria-expanded={guideOpen}
              onClick={() => setGuideOpen((v) => !v)}
            >
              <span aria-hidden="true">?</span>
              <span>{tr("Metric guide")}</span>
            </button>
          </div>

          {guideOpen && (
            <div className={styles.formulaDrawer}>
              <div className={styles.formulaItem}>
                <strong>{"MRA"}</strong>
                {seriesMetricHints.MRA}
              </div>
              <div className={styles.formulaItem}>
                <strong>{"ERA / DRA"}</strong>
                {seriesMetricHints.ERA} {seriesMetricHints.DRA}
              </div>
              <div className={styles.formulaItem}>
                <strong>{"RWS"}</strong>
                {seriesMetricHints.RWS}
              </div>
              <div className={styles.formulaItem}>
                <strong>{tr("Filter scope")}</strong>
                {tr(
                  "Round and map change the rating. Team and search only filter the ranked players.",
                )}
              </div>
            </div>
          )}

          {ranking && (!ranking.gameCount || !rows.length) ? (
            <div className={styles.emptyState}>
              <p>
                {!ranking.gameCount
                  ? tr("No published games can be rated in this scope.")
                  : tr("No players match these filters.")}
              </p>
              {hasActiveFilters && (
                <button
                  type="button"
                  className={`secondary ${styles.resetBtn}`}
                  onClick={clearAllFilters}
                >
                  {tr("Reset filters")}
                </button>
              )}
            </div>
          ) : (
            <div
              className={styles.tableScroll}
              tabIndex={0}
              role="region"
              aria-label={tr(views[view].label)}
            >
              <table className={styles.seriesTable}>
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    {columns.map((c) => {
                      const numeric = seriesNumericColumns.has(c);
                      const hint = seriesMetricHints[c];
                      const sortable = c !== "Player evaluation";
                      return (
                        <th
                          scope="col"
                          key={c}
                          data-numeric={numeric || undefined}
                          aria-sort={
                            sortable && sort === c
                              ? descending
                                ? "descending"
                                : "ascending"
                              : undefined
                          }
                        >
                          {sortable ? (
                            <button
                              type="button"
                              title={hint}
                              onClick={() => {
                                setSort(c);
                                setDescending(sort === c ? !descending : true);
                              }}
                            >
                              {placementLabels.get(c) ?? labels[c] ?? tr(c)}
                              {sort === c ? (descending ? " ↓" : " ↑") : ""}
                              {hint && (
                                <span
                                  className={styles.metricHint}
                                  aria-hidden="true"
                                >
                                  ?
                                </span>
                              )}
                            </button>
                          ) : (
                            (placementLabels.get(c) ?? labels[c] ?? tr(c))
                          )}
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const rankNum = Number(r._rank ?? 0);
                    const osuId = Number(r._osuId ?? 0);
                    const meta = seriesMeta.get(osuId);
                    const mraVal = Number(r.MRA ?? 0);
                    const mraPct = Math.max(
                      4,
                      Math.round((mraVal / maxSeriesMra) * 100),
                    );
                    return (
                      <tr key={String(r._osuId)}>
                        <td>
                          <span
                            className={styles.rankPill}
                            data-rank={rankNum <= 3 ? rankNum : undefined}
                          >
                            {r._rank}
                          </span>
                        </td>
                        {columns.map((c) => {
                          if (c === "Player") {
                            const name = String(r.Player ?? "");
                            return (
                              <td key={c}>
                                <div className={styles.playerCell}>
                                  <Avatar osuId={osuId} username={name} />
                                  {playerEdition ? (
                                    <Link
                                      className={styles.playerLink}
                                      href={`/players/${osuId}?edition=${playerEdition}`}
                                    >
                                      {name}
                                    </Link>
                                  ) : (
                                    <span className={styles.playerLink}>
                                      {name}
                                    </span>
                                  )}
                                </div>
                              </td>
                            );
                          }
                          if (c === "Team") {
                            return (
                              <td key={c}>
                                <span className={styles.teamChip}>
                                  {r.Team ?? "—"}
                                </span>
                              </td>
                            );
                          }
                          if (c === "Player evaluation") {
                            return (
                              <td key={c}>
                                <PlayerClassBadge
                                  classification={meta?.classification ?? null}
                                  indices={meta?.player}
                                />
                              </td>
                            );
                          }
                          if (c === "MRA") {
                            return (
                              <td key={c} data-numeric="true">
                                <div className={styles.mraCell}>
                                  <span className={styles.mraValue}>
                                    {cell(c, r[c], r)}
                                  </span>
                                  <span
                                    className={styles.mraTrack}
                                    aria-hidden="true"
                                  >
                                    <span
                                      className={styles.mraFill}
                                      style={{ width: `${mraPct}%` }}
                                    />
                                  </span>
                                </div>
                              </td>
                            );
                          }
                          if (c === "RWS") {
                            return (
                              <td
                                key={c}
                                data-numeric="true"
                                className={styles.rwsNum}
                              >
                                {cell(c, r[c], r)}
                              </td>
                            );
                          }
                          return (
                            <td
                              key={c}
                              data-numeric={
                                seriesNumericColumns.has(c) || undefined
                              }
                              className={
                                seriesNumericColumns.has(c)
                                  ? styles.secNum
                                  : undefined
                              }
                            >
                              {cell(c, r[c], r)}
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
        </div>
      ) : (
        <>
          <h2>{tr(views[view].label)}</h2>
          <div
            className="event-table-scroll"
            tabIndex={0}
            role="region"
            aria-label={tr(views[view].label)}
          >
            <table className="event-table">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  {columns.map((c) => (
                    <th
                      scope="col"
                      key={c}
                      aria-sort={
                        sort === c
                          ? descending
                            ? "descending"
                            : "ascending"
                          : undefined
                      }
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSort(c);
                          setDescending(sort === c ? !descending : true);
                        }}
                      >
                        {placementLabels.get(c) ?? labels[c] ?? tr(c)}{" "}
                        {sort === c ? (descending ? "↓" : "↑") : ""}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{r._rank ?? i + 1}</td>
                    {columns.map((c) => (
                      <td key={c}>{cell(c, r[c], r)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {showSeries && roundRatings}
    </section>
  );
}
