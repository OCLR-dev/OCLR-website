"use client";
import { selectFragment, useUrlFragment } from "./url-fragment";
import { StatisticsNotice } from "./statistics-notice";
import { PageHeading } from "./ui";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useFormatter } from "next-intl";
import {
  performanceStandout,
  rateSeasonSeries,
  seasonSeriesOptions,
  visibleSeriesPlayers,
  type SeasonSeries,
} from "@/lib/season-series-model";
import { classifyPlayer } from "@/lib/player-class";
import type { MatchStandout } from "@/lib/match-standouts-model";
import Link from "./pending-link";
import { useAppTranslations } from "@/i18n/shared";
import type { PublicArchiveStatistics } from "@/lib/archive-statistics-reads";
import { publicMatchHref } from "@/lib/public-url-aliases";
import type { EventScore } from "@/lib/event-statistics";
import {
  eventGameKey,
  eventMapKey,
  eventRoundKey,
  groupEventMaps,
} from "@/lib/event-statistics-model";
import {
  SeriesStandouts,
  type SeriesProfile,
  type SeriesStandoutPlayer,
} from "./series-standouts";
import {
  StatisticsBanPick,
  type BanPickStatsByPool,
  type BanPickPool,
} from "./statistics-ban-pick";
import { StatisticsMapCards } from "./statistics-map-cards";
import {
  StatisticsBeatmapPlayerScores,
  StatisticsBeatmapTeamScores,
  StatisticsMappoolScores,
  StatisticsPlacementMatrix,
} from "./statistics-advanced-tables";
import { PlayerRatingsTable } from "./player-ratings-table";
import { StatisticsFilterStrip } from "./statistics-filter-strip";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import cardStyles from "./match-ratings.module.css";
import styles from "./event-statistics.module.css";
export type { SeriesProfile };
type EventStatisticsCoverage = Pick<
  PublicArchiveStatistics,
  "slug" | "fixtures" | "poolFixtures" | "stages" | "teams"
>;
const views = [
  { id: "scores", label: "Player scores", sort: "Average score" },
  { id: "mappools", label: "Mappool scores", sort: "Map" },
  {
    id: "beatmap-player",
    label: "Beatmap player scores",
    sort: "Score",
  },
  {
    id: "beatmap-team",
    label: "Beatmap team scores",
    sort: "Team score",
  },
  { id: "team-placements", label: "Team placements", sort: "Average score" },
  {
    id: "player-placements",
    label: "Player placements",
    sort: "Average score",
  },
  { id: "rating", label: "Player performance", sort: "MRA" },
  { id: "ban-pick", label: "Ban & Pick", sort: "Round" },
  { id: "teams", label: "Team scores", sort: "Team score" },
];
const SERIES_VIEW = views.findIndex(({ id }) => id === "rating");
const BAN_PICK_VIEW = views.findIndex(({ id }) => id === "ban-pick");
const TEAM_SCORES_VIEW = views.findIndex(({ id }) => id === "teams");
// The rating leaderboard is shown first; the view indices stay stable for the
// table logic below.
const primaryTabCount = 5;
const tabOrder = [
  SERIES_VIEW,
  BAN_PICK_VIEW,
  0,
  TEAM_SCORES_VIEW,
  1,
  ...views
    .map((_, index) => index)
    .filter(
      (index) =>
        index !== SERIES_VIEW &&
        index !== BAN_PICK_VIEW &&
        index !== TEAM_SCORES_VIEW &&
        index !== 0 &&
        index !== 1,
    ),
];
const stageNames: Record<string, string> = {
  group: "GROUP STAGE",
  knockout: "Knockout",
  exhibition: "Exhibition",
};
const roundLabelKeys: Record<string, string> = {
  "group stage": "Group Stage",
  "semi final": "Semi-Finals",
  "semi-final": "Semi-Finals",
  "semi finals": "Semi-Finals",
  "semi-finals": "Semi-Finals",
  final: "Finals",
  finals: "Finals",
  "grand final": "Grand Finals",
  "grand finals": "Grand Finals",
};
export function EventStatistics({
  scores,
  coverage,
  matchReferences,
  series = null,
  profiles = {},
  roundRatings,
  roundArtwork,
  teamRosters,
  stages = [],
  stageArtwork = {},
  banPickPools = [],
  banPickStats = {},
  edition,
  archive = false,
}: {
  scores: EventScore[];
  coverage?: EventStatisticsCoverage;
  matchReferences?: [string, string][];
  series?: SeasonSeries | null;
  profiles?: Record<number, SeriesProfile>;
  roundRatings?: ReactNode;
  roundArtwork?: Record<string, string[]>;
  teamRosters?: Record<
    string,
    {
      avatarKey?: string | null;
      members: {
        osuId: number;
        username?: string;
        tier?: number | null;
        vice?: boolean;
      }[];
    }
  >;
  stages?: string[];
  stageArtwork?: Record<string, string[]>;
  banPickPools?: BanPickPool[];
  banPickStats?: BanPickStatsByPool;
  edition?: string;
  archive?: boolean;
}) {
  const tr = useAppTranslations();
  const fragment = useUrlFragment();
  const selected = views.findIndex(({ id }) => fragment === `#${id}`);
  const view = selected >= 0 ? selected : series ? SERIES_VIEW : 0;
  const [previousView, setPreviousView] = useState(view);
  const [round, setRound] = useState(""),
    [team, setTeam] = useState(""),
    [slot, setSlot] = useState("");
  const query = "";
  const showSeries = view === SERIES_VIEW;
  const showBanPick = view === BAN_PICK_VIEW;
  const showScores = view === 0;
  const showTeams = view === TEAM_SCORES_VIEW;
  const showMappools = view === 1;
  const showBeatmapPlayer = view === 2;
  const showBeatmapTeam = view === 3;
  const showTeamPlacements = view === 4;
  const showPlayerPlacements = view === 5;
  const mappoolsUsesStageCards =
    showMappools && stages.length > 0 && banPickPools.length > 0;
  const roundPools = useMemo(
    () => banPickPools.filter((pool) => !round || pool.roundId === round),
    [banPickPools, round],
  );
  const seriesOptions = useMemo(() => seasonSeriesOptions(series), [series]);
  const scoreRounds = useMemo(
    () => new Map(scores.map((score) => [eventRoundKey(score), score.round])),
    [scores],
  );
  const baseRoundOptions = useMemo(() => {
    if (showSeries) return seriesOptions.rounds;
    if (!coverage && seriesOptions.rounds.length)
      return seriesOptions.rounds;
    if (coverage)
      return coverage.stages.map((value) => ({ value, label: value }));
    return [...scoreRounds].map(([value, label]) => ({ value, label }));
  }, [showSeries, seriesOptions, coverage, scoreRounds]);
  const baseTeamOptions = useMemo(() => {
    if (showSeries) return seriesOptions.teams;
    if (!coverage && seriesOptions.teams.length)
      return seriesOptions.teams;
    if (coverage)
      return coverage.teams.map((team) => ({
        value: team.id,
        label: team.name,
      }));
    return [
      ...new Map(
        scores.map((score) => [
          score.teamId,
          { value: score.teamId, label: score.team },
        ]),
      ).values(),
    ];
  }, [showSeries, seriesOptions, coverage, scores]);
  const roundCards = useMemo(
    () =>
      baseRoundOptions.map((option) => {
        const labelKey =
          stageNames[option.value] ??
          roundLabelKeys[option.label.trim().toLowerCase()];
        return {
          ...option,
          ...(labelKey ? { labelKey } : {}),
          artwork: roundArtwork?.[option.value]?.length
            ? roundArtwork[option.value]
            : (stageArtwork[option.value] ?? []),
        };
      }),
    [baseRoundOptions, roundArtwork, stageArtwork],
  );
  const teamCards = useMemo(() => {
    const fallback = new Map<string, number[]>();
    for (const score of scores) {
      const ids = fallback.get(score.teamId) ?? [];
      if (!ids.includes(score.osuId)) ids.push(score.osuId);
      fallback.set(score.teamId, ids);
    }
    return baseTeamOptions.map((option) => {
      const roster = teamRosters?.[option.value];
      const teamAvatar = roster?.avatarKey
        ? `/api/teams/${option.value}/avatar?v=${roster.avatarKey}`
        : null;
      const ids =
        roster && roster.members.length
          ? roster.members.map((member) => member.osuId)
          : (fallback.get(option.value) ?? []);
      return {
        ...option,
        ...(teamAvatar ? { primaryArtwork: teamAvatar } : {}),
        artwork: ids.map((osuId) =>
          cachedImageUrl(`https://a.ppy.sh/${osuId}`),
        ),
      };
    });
  }, [baseTeamOptions, teamRosters, scores]);
  const ranking = useMemo(
    () => (showSeries ? rateSeasonSeries(series, round, slot) : null),
    [showSeries, series, round, slot],
  );
  const eligible = showSeries
    ? []
    : scores.filter(
        (s) =>
          (!round || eventRoundKey(s) === round) &&
          (showTeams || showScores || !slot || eventMapKey(s) === slot),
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
  const poolFixtures = coverage?.poolFixtures;
  function mapOptions(index: number, selectedRound: string) {
    if (index === SERIES_VIEW)
      return seriesOptions.maps.filter(
        (m) => !selectedRound || m.round === selectedRound,
      );
    const roundScores = selectedRound
      ? scores.filter((s) => eventRoundKey(s) === selectedRound)
      : scores;
    return groupEventMaps(roundScores).map(({ key, label }) => ({
      value: key,
      label,
    }));
  }
  function filters(index: number) {
    if (index === TEAM_SCORES_VIEW)
      return [
        ...(baseRoundOptions.length
          ? [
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
                options: baseRoundOptions,
              },
            ]
          : []),
        {
          label: "Team",
          value: team,
          set: setTeam,
          options: baseTeamOptions,
        },
        {
          label: "Map",
          value: slot,
          set: setSlot,
          options: mapOptions(index, round),
        },
      ];
    const isSeries = index === SERIES_VIEW;
    const scoreRounds = new Map(
      scores.map((score) => [eventRoundKey(score), score.round] as const),
    );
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
          : (coverage?.stages.map((value) => ({ value, label: value })) ??
            Array.from(scoreRounds, ([value, label]) => ({ value, label }))),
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
    if (!showScores)
      for (const { value, set, options } of filters(view)) {
        if (value && !options.some((option) => option.value === value)) set("");
      }
  }
  const maxSeriesMra = useMemo(
    () => (ranking ? Math.max(...ranking.players.map((p) => p.mra), 1) : 1),
    [ranking],
  );
  const viewFilters = filters(view);
  const roundFilter = viewFilters.find((filter) => filter.label === "Rounds");
  const teamFilter = viewFilters.find((filter) => filter.label === "Team");
  const hasActiveFilters = Boolean(round || team || slot);
  const clearAllFilters = () => {
    setRound("");
    setTeam("");
    setSlot("");
  };
  const playerEdition = coverage?.slug ?? (showSeries ? edition : undefined);
  const seriesPlayers = useMemo(() => {
    if (!ranking) return [];
    const total = ranking.players.length;
    return visibleSeriesPlayers(ranking.players, team, query).map((player) => ({
      ...player,
      classification: classifyPlayer(player, total),
    }));
  }, [ranking, team, query]);
  const seriesPerformances = useMemo(() => {
    const map = new Map<number, MatchStandout>();
    for (const player of ranking?.players ?? [])
      map.set(player.userId, performanceStandout(player, player.performance));
    return map;
  }, [ranking]);
  const seriesTeams = useMemo(
    () => new Map(seriesPlayers.map((player) => [player.userId, player.team])),
    [seriesPlayers],
  );
  const seriesAppearances = useMemo(
    () =>
      new Map(
        seriesPlayers.map((player) => [player.userId, player.appearances]),
      ),
    [seriesPlayers],
  );
  const seriesCovers = useMemo(() => {
    const covers: Record<number, string | null> = {};
    for (const [id, profile] of Object.entries(profiles))
      covers[Number(id)] = profile.coverUrl;
    return covers;
  }, [profiles]);
  const seriesPp = useMemo(() => {
    const pp: Record<number, number | null> = {};
    for (const [id, profile] of Object.entries(profiles))
      pp[Number(id)] = profile.pp;
    return pp;
  }, [profiles]);
  // Team and search only filter the visible players, so their global ranks stay
  // as they are. Highlight the selected players with their class colour instead
  // of a podium accent that may not match this view.
  const filteringSeries = Boolean(team);
  const minimumHighlights = 3;
  const seriesHighlighted =
    showSeries && ranking && seriesPlayers.length >= minimumHighlights
      ? [...seriesPlayers].sort((a, b) => a.rank - b.rank).slice(0, 3)
      : [];
  const seriesStandouts: SeriesStandoutPlayer[] = seriesHighlighted.map(
    (player) => ({
      rank: player.rank,
      userId: player.userId,
      username: player.username,
      team: player.team,
      appearances: player.appearances,
      mra: player.mra,
      rws: player.rws,
      classification: player.classification,
      indices: player,
      performance: player.performance,
    }),
  );
  const standoutIds = new Set(seriesHighlighted.map((player) => player.userId));
  const seriesTablePlayers = seriesPlayers.filter(
    (player) => !standoutIds.has(player.userId),
  );
  const seriesPopulation = useMemo(() => {
    const players = ranking?.players ?? [];
    return {
      wins: players.map((player) => player.performance.wins),
      rws: players.map((player) => player.rws),
      attendance: players.map((player) => player.performance.attendance),
      score: players.map((player) => player.performance.score),
      accuracy: players.map((player) => player.performance.accuracy),
      combo: players.map((player) => player.performance.combo),
    };
  }, [ranking]);
  return (
    <section
      className={`event-statistics ${styles.statistics}`}
      data-archive={archive || undefined}
    >
      <PageHeading
        className={archive ? "archive-section-heading" : undefined}
        eyebrow={archive ? tr("Historical archive") : undefined}
        title={tr("Statistics")}
        info={
          ranking ? (
            <div className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{tr("Matches")}</span>
                <div className={styles.kpiValue}>
                  {number(ranking.fullyRated)} /{" "}
                  {number(ranking.publicFixtures)}
                </div>
              </div>
              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{tr("Games")}</span>
                <div className={styles.kpiValue}>
                  {number(ranking.gameCount)}
                </div>
              </div>
              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{tr("Scores")}</span>
                <div className={styles.kpiValue}>
                  {number(ranking.scoreCount)}
                </div>
              </div>
              <div className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{tr("Players")}</span>
                <div className={styles.kpiValue}>
                  {number(ranking.players.length)}
                </div>
              </div>
            </div>
          ) : undefined
        }
      />
      {coverage && !showSeries && !showBanPick && !showScores && !showTeams && (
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
          <div className={styles.coverageKpiRow}>
            <span className={styles.coverageKpiChip}>
              {tr("Known accuracy")}{" "}
              <strong>
                {plays.filter((p) => p.accuracy !== null).length} /{" "}
                {plays.length}
              </strong>
            </span>
            <span className={styles.coverageKpiChip}>
              {tr("Known combo")}{" "}
              <strong>
                {plays.filter((p) => p.combo !== null).length} / {plays.length}
              </strong>
            </span>
          </div>
          <details className={styles.coverageDrawer}>
            <summary>
              <span className={styles.coverageSummaryTitle}>
                <span>{tr("Match coverage")}</span>
                <span className={styles.coverageCount}>
                  {coverageFixtures!.filter((f) => f.covered).length} /{" "}
                  {coverageFixtures!.length}
                </span>
              </span>
            </summary>
            <ul className={`statistics-coverage ${styles.coverageList}`}>
              {coverageFixtures!.map((f) => (
                <li key={f.id} className={styles.coverageItem}>
                  <div className={styles.coverageRowMain}>
                    <Link
                      href={publicMatchHref(
                        coverage.slug,
                        referencesById.get(f.id) ?? f.id,
                      )}
                    >
                      {f.stage} · {f.label}
                    </Link>
                    <span
                      className={styles.coverageBadge}
                      data-covered={String(f.covered)}
                    >
                      {f.covered ? tr("Published") : tr("Not yet covered")}
                    </span>
                  </div>
                  {f.technicalAdjudication && (
                    <p className={styles.coverageAdjudication}>
                      {tr("Technical adjudication; recorded series score")}{" "}
                      {f.score?.join(" : ")}.{" "}
                      {tr(
                        "Player statistics reflect recorded MP scores only.",
                      )}
                    </p>
                  )}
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
      {coverage && !showSeries && !showBanPick && !showScores && !showTeams && (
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
        <div
          className={`event-tabs ${styles.tabsRow}${
            showBanPick ||
            mappoolsUsesStageCards ||
            (!roundCards.length && !teamCards.length)
              ? ` ${styles.tabsRowOnly}`
              : ""
          }`}
        >
          <span className={styles.tabGroupLabel} aria-hidden="true">
            {tr("Primary")}
          </span>
          {tabOrder.slice(0, primaryTabCount).map((index) => {
            const { id, label } = views[index];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={view === index}
                onClick={() => selectFragment(`#${id}`)}
              >
                {tr(label)}
              </button>
            );
          })}
          <span className={styles.tabDivider} aria-hidden="true" />
          <span className={styles.tabGroupLabel} aria-hidden="true">
            {tr("Advanced")}
          </span>
          {tabOrder.slice(primaryTabCount).map((index) => {
            const { id, label } = views[index];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={view === index}
                onClick={() => selectFragment(`#${id}`)}
              >
                {tr(label)}
              </button>
            );
          })}
        </div>

        {!showBanPick &&
          !mappoolsUsesStageCards &&
          (roundCards.length > 0 || teamCards.length > 0) && (
            <div className={styles.filterStrips}>
              <StatisticsFilterStrip
                label={tr("Rounds")}
                allLabel={tr("All rounds")}
                options={roundCards}
                value={round}
                onChange={(next) => {
                  if (roundFilter) roundFilter.set(next);
                  else setRound(next);
                }}
              />
              <StatisticsFilterStrip
                label={tr("Team")}
                allLabel={tr("All teams")}
                options={teamCards}
                value={team}
                showAvatars
                expandable
                onChange={(next) => {
                  if (teamFilter) teamFilter.set(next);
                  else setTeam(next);
                }}
              />
            </div>
          )}
      </div>

      {showScores && (
        <StatisticsMapCards
          pools={roundPools}
          scores={plays}
          edition={coverage?.slug ?? edition}
        />
      )}

      {showTeams && (
        <StatisticsMapCards
          pools={roundPools}
          scores={eligible}
          edition={coverage?.slug ?? edition}
          mode="team"
          teamFilter={team}
          matchReferences={matchReferences}
        />
      )}

      {showBanPick && (
        <StatisticsBanPick
          stages={stages}
          artwork={stageArtwork}
          pools={banPickPools}
          statsByPool={banPickStats}
        />
      )}

      {showMappools && (
        <StatisticsMappoolScores
          stages={stages}
          stageArtwork={stageArtwork}
          pools={banPickPools}
          scores={scores}
          poolFixtures={poolFixtures}
          round={round}
          team={team}
          edition={coverage?.slug ?? edition}
        />
      )}

      {showBeatmapPlayer && (
        <StatisticsBeatmapPlayerScores
          plays={plays}
          pools={banPickPools}
          edition={coverage?.slug ?? edition}
          matchReferences={matchReferences}
        />
      )}

      {showBeatmapTeam && (
        <StatisticsBeatmapTeamScores
          eligibleScores={eligible}
          teamFilter={team}
          pools={banPickPools}
          edition={coverage?.slug ?? edition}
          matchReferences={matchReferences}
        />
      )}

      {showTeamPlacements && (
        <StatisticsPlacementMatrix
          eligibleScores={eligible}
          mode="team"
          teamFilter={team}
          edition={coverage?.slug ?? edition}
        />
      )}

      {showPlayerPlacements && (
        <StatisticsPlacementMatrix
          eligibleScores={eligible}
          mode="player"
          teamFilter={team}
          edition={coverage?.slug ?? edition}
        />
      )}

      {ranking && (
        <>
          {seriesHighlighted.length > 0 && (
            <SeriesStandouts
              players={seriesStandouts}
              profiles={profiles}
              slug={playerEdition}
              maxMra={maxSeriesMra}
              population={seriesPopulation}
              accentMode={filteringSeries ? "class" : "rank"}
            />
          )}
        </>
      )}

      {showSeries ? (
        <section
          className={styles.seriesSection}
          aria-label={tr(views[view].label)}
        >
          {ranking && (!ranking.gameCount || !seriesPlayers.length) ? (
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
          ) : seriesTablePlayers.length ? (
            <div
              className={cardStyles.team}
              style={{ "--side-color": "var(--site-accent)" } as CSSProperties}
            >
              <div className={styles.seriesTableHead}>
                <div className={styles.seriesTableTitleGroup}>
                  <h2>{tr("Player performance")}</h2>
                  <span className={styles.seriesTableMeta}>
                    {tr("{value0} players", {
                      value0: number(seriesPlayers.length),
                    })}
                  </span>
                </div>
                <span className={styles.seriesTableMeta}>
                  {tr("Click any column header to sort")}
                </span>
              </div>
              <PlayerRatingsTable
                players={seriesTablePlayers}
                slug={playerEdition ?? ""}
                maxMra={maxSeriesMra}
                compact
                minWidth="54rem"
                performances={seriesPerformances}
                playerCovers={seriesCovers}
                playerPp={seriesPp}
                extras={{ team: seriesTeams, appearances: seriesAppearances }}
              />
            </div>
          ) : null}
        </section>
      ) : null}
      {showSeries && roundRatings}
    </section>
  );
}
