import { EmptyState, PageHeading } from "@/components/ui";
import { InfoHint } from "@/components/info-hint";
import type {
  CareerStatKey,
  PlayerCareerRankCardData,
} from "@/components/player-rank-card";
import {
  LeaderboardViewProvider,
  LeaderboardViewToggle,
} from "@/components/leaderboard-view";
import {
  PlayerLeaderboardCards,
  type LeaderboardColumn,
  type Sort,
} from "@/components/player-leaderboard-cards";
import { RankingContext } from "@/components/ranking-context";
import { SeasonFilter } from "@/components/season-filter";
import { getAppTranslations } from "@/i18n/server";
import type { CareerLeaderboardRow } from "@/lib/ranking-snapshot-model";
import { careerLeaderboard, teamLeaderboard } from "@/lib/saved-rankings";
import { scheduleCommittedRankingRefresh } from "@/lib/next-revalidation";
import { readDerivedPlayerPp } from "@/lib/player-best-scores";
import { remoteMode } from "@/lib/data-source";
import { remotePage } from "@/lib/remote-page";
import {
  playerSeasonMembership,
  playerSeasonOptions,
} from "@/lib/season-filter-data";
import { statRankPositions } from "@/lib/stat-rank-positions";

import styles from "../ranking-page.module.css";

/** Default career order: podium finishes, then tournament and map places. */
const CAREER_TIE_BREAKS: Sort[] = [
  { key: "championships", dir: "desc" },
  { key: "runnerUps", dir: "desc" },
  { key: "thirdPlaces", dir: "desc" },
  { key: "seasons", dir: "desc" },
  { key: "firstPlaces", dir: "desc" },
  { key: "secondPlaces", dir: "desc" },
  { key: "thirdPlaceMaps", dir: "desc" },
  { key: "mapsWon", dir: "desc" },
  { key: "mapsLost", dir: "desc" },
];

/** Value used to rank each career stat; percentages are displayed as 0-100. */
const CAREER_ACCESSORS: Record<
  CareerStatKey,
  (row: CareerLeaderboardRow) => number | null
> = {
  championships: (row) => row.career.championships,
  runnerUps: (row) => row.career.runnerUps,
  thirdPlaces: (row) => row.career.thirdPlaces,
  seasons: (row) => row.career.seasons,
  firstPlaces: (row) => row.career.firstPlaces,
  secondPlaces: (row) => row.career.secondPlaces,
  thirdPlaceMaps: (row) => row.career.thirdPlaceMaps,
  mapsWon: (row) => row.career.mapsWon,
  mapsLost: (row) => row.career.mapsLost,
  mapWinRate: (row) =>
    row.career.mapWinRate === null ? null : row.career.mapWinRate * 100,
  averageAccuracy: (row) =>
    row.career.averageAccuracy === null
      ? null
      : row.career.averageAccuracy * 100,
  longestWinStreak: (row) => row.career.longestWinStreak,
};

/** Build the career card props for every ranked row. */
async function rankCards(
  rows: CareerLeaderboardRow[],
): Promise<PlayerCareerRankCardData[]> {
  const derived = remoteMode()
    ? new Map<number, number | null>()
    : await readDerivedPlayerPp(rows.map((row) => row.osuId));
  const statMaps = {} as Record<CareerStatKey, Map<number, number>>;
  for (const key of Object.keys(CAREER_ACCESSORS) as CareerStatKey[]) {
    statMaps[key] = statRankPositions(
      rows,
      (row) => row.osuId,
      CAREER_ACCESSORS[key],
    );
  }
  return rows.map((row, index) => {
    const careerPositions = {} as Record<CareerStatKey, number | null>;
    for (const key of Object.keys(CAREER_ACCESSORS) as CareerStatKey[]) {
      careerPositions[key] = statMaps[key].get(row.osuId) ?? null;
    }
    const derivedPp = derived.get(row.osuId) ?? null;
    const estimated =
      (row.pp === null || row.pp <= 0) && derivedPp !== null && derivedPp > 0;
    return {
      rank: index + 1,
      osuId: row.osuId,
      username: row.username,
      pp: estimated && derivedPp !== null ? derivedPp : row.pp,
      ppEstimated: estimated,
      classification: row.classification,
      avatarUrl: row.avatarUrl,
      coverUrl: row.coverUrl,
      career: row.career,
      careerPositions,
    };
  });
}

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Career leaderboard"),
    description: tr(
      "Tournament and map career totals built from published results.",
    ),
  };
}

async function CareerContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tr = await getAppTranslations();
  const query = await searchParams;
  const [data, teamData] = await Promise.all([
    careerLeaderboard(),
    teamLeaderboard(),
  ]);
  if (data.state === "pending") scheduleCommittedRankingRefresh();
  const seasons = playerSeasonMembership(teamData.teams);
  const seasonOptions = playerSeasonOptions(seasons);
  const requested = typeof query.season === "string" ? query.season : null;
  const selected =
    requested && seasonOptions.some((option) => option.slug === requested)
      ? requested
      : null;
  const players = selected
    ? data.players.filter((row) =>
        seasons.get(selected)?.players.has(row.osuId),
      )
    : data.players;
  const cards = await rankCards(players);
  const columns: LeaderboardColumn[] = [
    { key: "uid", label: "#", tableHidden: true },
    { key: "player", label: tr("Player") },
    {
      key: "pp",
      label: tr("pp"),
      tableHidden: true,
      inlineWithPlayer: true,
    },
    { key: "type", label: tr("type"), classBadge: true },
    {
      key: "championships",
      label: tr("Champion"),
      trophy: "champion",
    },
    {
      key: "runnerUps",
      label: tr("Runner-up"),
      trophy: "runnerUp",
    },
    {
      key: "thirdPlaces",
      label: tr("Third place"),
      trophy: "third",
    },
    { key: "seasons", label: tr("Tournament appearances") },
    { key: "firstPlaces", label: tr("1st place"), trophy: "champion" },
    { key: "secondPlaces", label: tr("2nd place"), trophy: "runnerUp" },
    { key: "thirdPlaceMaps", label: tr("3rd place"), trophy: "third" },
    { key: "mapsWon", label: tr("Maps won") },
    { key: "mapsLost", label: tr("Maps lost") },
    { key: "mapWinRate", label: tr("Map win rate") },
    { key: "averageAccuracy", label: tr("Average accuracy") },
    { key: "longestWinStreak", label: tr("Longest win streak") },
  ];
  return (
    <LeaderboardViewProvider>
      <div className={`container page ${styles.page} ${styles.performance}`}>
        <RankingContext current="career" />
        <PageHeading
          title={tr("Career leaderboard")}
          info={
            <>
              <InfoHint label={tr("Explanation")}>
                <p className="muted small">
                  {tr(
                    "Championships, runner-up and third place follow each edition's published final placements. Map places rank every counted score on the map.",
                  )}
                </p>
                <p className="muted small">
                  {tr(
                    "Maps won, maps lost and map win rate follow the map result for the player's team. Average accuracy only includes counted maps with a recorded accuracy.",
                  )}
                </p>
                <p className="muted small">
                  {tr(
                    "Tournament appearances count editions with a published roster. Longest win streak counts consecutive series wins across editions.",
                  )}
                </p>
              </InfoHint>
              {data.state === "ready" && data.players.length > 0 && (
                <LeaderboardViewToggle className={styles.headingView} />
              )}
            </>
          }
        >
          <span className={`small ${styles.summary}`}>
            <span>
              {tr(
                "Tournament and map career totals built from published results.",
              )}
            </span>
            {data.state === "ready" && (
              <span className={styles.summaryStats}>
                {tr("{value0} players · {value1} editions", {
                  value0: data.players.length,
                  value1: data.editions,
                })}
                {data.unavailableEditions.length > 0 &&
                  ` · ${tr("{value0} editions unavailable", {
                    value0: data.unavailableEditions.length,
                  })}`}
              </span>
            )}
          </span>
        </PageHeading>
        {data.state === "pending" ? (
          <EmptyState title={tr("Leaderboard calculation pending")}>
            {tr(
              "The leaderboard is calculated in the background. Please check again shortly.",
            )}
          </EmptyState>
        ) : data.players.length ? (
          <>
            <SeasonFilter
              options={seasonOptions}
              totalCount={data.players.length}
              selected={selected}
              basePath="/ranking/career"
              countUnit="players"
            />
            {cards.length ? (
              <PlayerLeaderboardCards
                players={cards}
                columns={columns}
                defaultSort={{ key: "championships", dir: "desc" }}
                tieBreakSorts={CAREER_TIE_BREAKS}
                ariaLabel={tr("Career leaderboard")}
                centerStatsFromType
              />
            ) : (
              <EmptyState title={tr("No career statistics yet")}>
                {tr(
                  "The career ranking appears after a season publishes its rosters and match statistics.",
                )}
              </EmptyState>
            )}
          </>
        ) : (
          <EmptyState title={tr("No career statistics yet")}>
            {tr(
              "The career ranking appears after a season publishes its rosters and match statistics.",
            )}
          </EmptyState>
        )}
      </div>
    </LeaderboardViewProvider>
  );
}

export default function CareerLeaderboardPage(
  props: Parameters<typeof CareerContent>[0],
) {
  return remotePage(() => CareerContent(props));
}
