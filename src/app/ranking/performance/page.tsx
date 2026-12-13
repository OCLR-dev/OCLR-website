import { EmptyState, PageHeading } from "@/components/ui";
import { InfoHint } from "@/components/info-hint";
import {
  type PlayerRankCardData,
  type RankStatKey,
} from "@/components/player-rank-card";
import {
  LeaderboardViewProvider,
  LeaderboardViewToggle,
} from "@/components/leaderboard-view";
import { PlayerLeaderboardCards } from "@/components/player-leaderboard-cards";
import { RankingContext } from "@/components/ranking-context";
import { SeasonFilter } from "@/components/season-filter";
import { getAppTranslations } from "@/i18n/server";
import {
  playerLeaderboard,
  type PlayerLeaderboardRow,
} from "@/lib/player-leaderboard";
import { readDerivedPlayerPp } from "@/lib/player-best-scores";
import { remoteMode } from "@/lib/data-source";
import { scheduleCommittedRankingRefresh } from "@/lib/next-revalidation";
import type { DirectoryArt } from "@/lib/osu-profiles";
import { remotePage } from "@/lib/remote-page";
import {
  playerSeasonMembership,
  playerSeasonOptions,
} from "@/lib/season-filter-data";
import { teamLeaderboard } from "@/lib/saved-rankings";
import { statRankPositions } from "@/lib/stat-rank-positions";

import styles from "../ranking-page.module.css";

/** Value used to rank each stat; lower values get the cool end of the scale. */
const STAT_ACCESSORS: Record<
  RankStatKey,
  (row: PlayerLeaderboardRow) => number | null
> = {
  rws: (row) => (row.rws === null ? null : row.rws * 100),
  wins: (row) => row.wins,
  losses: (row) => row.losses,
  appearances: (row) => row.appearances,
  winRate: (row) => (row.winRate === null ? null : row.winRate * 100),
  participation: (row) =>
    row.participation === null ? null : row.participation * 100,
  nm: (row) => row.nm,
  mod: (row) => row.mod,
  hd: (row) => row.hd,
  hr: (row) => row.hr,
  dt: (row) => row.dt,
};

/** Saved rows from older backends omit all three indices. */
function hasClassIndices(row: PlayerLeaderboardRow) {
  return (
    row.eraIndex !== undefined ||
    row.draIndex !== undefined ||
    row.rwsIndex !== undefined
  );
}

/** Build the card props for every ranked row, using the bulk saved artwork. */
async function rankCards(
  rows: PlayerLeaderboardRow[],
  art: Map<number, DirectoryArt>,
): Promise<PlayerRankCardData[]> {
  const derived = remoteMode()
    ? new Map<number, number | null>()
    : await readDerivedPlayerPp(rows.map((row) => row.osuId));
  const mraPositions = statRankPositions(
    rows,
    (row) => row.osuId,
    (row) => row.mra,
  );
  const statMaps = {} as Record<RankStatKey, Map<number, number>>;
  for (const key of Object.keys(STAT_ACCESSORS) as RankStatKey[]) {
    statMaps[key] = statRankPositions(
      rows,
      (row) => row.osuId,
      STAT_ACCESSORS[key],
    );
  }
  return rows.map((row, index) => {
    const saved = art.get(row.osuId);
    const statPositions = {} as Record<RankStatKey, number | null>;
    for (const key of Object.keys(STAT_ACCESSORS) as RankStatKey[]) {
      statPositions[key] = statMaps[key].get(row.osuId) ?? null;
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
      mra: row.mra,
      stats: {
        rws: row.rws,
        wins: row.wins,
        losses: row.losses,
        appearances: row.appearances,
        winRate: row.winRate,
        participation: row.participation,
        nm: row.nm,
        mod: row.mod,
        hd: row.hd,
        hr: row.hr,
        dt: row.dt,
      },
      mraPosition: mraPositions.get(row.osuId) ?? 0.5,
      statPositions,
      classification: row.classification,
      classIndices: hasClassIndices(row)
        ? {
            eraIndex: row.eraIndex ?? null,
            draIndex: row.draIndex ?? null,
            rwsIndex: row.rwsIndex ?? null,
          }
        : null,
      avatarUrl: saved?.avatarUrl ?? null,
      coverUrl: saved?.coverUrl ?? null,
    };
  });
}

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return {
    title: tr("Player leaderboard"),
    description: tr(
      "Career YumuRating MRA v4 ranking built from published match statistics.",
    ),
  };
}

async function LeaderboardContent({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const tr = await getAppTranslations();
  const query = await searchParams;
  const [data, teamData] = await Promise.all([
    playerLeaderboard(),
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
  const cards = await rankCards(players, data.art);
  const description = tr(
    "Career YumuRating MRA v4 ranking built from published match statistics.",
  );
  const stats =
    data.state === "ready"
      ? [
          tr("{value0} players · {value1} editions · {value2} maps", {
            value0: data.players.length,
            value1: data.editions,
            value2: data.maps,
          }),
          ...(data.skippedMaps > 0
            ? [
                tr("{value0} maps skipped for missing maximum combo", {
                  value0: data.skippedMaps,
                }),
              ]
            : []),
        ].join(" · ")
      : "";
  return (
    <LeaderboardViewProvider>
      <div className={`container page ${styles.page} ${styles.performance}`}>
        <RankingContext />
        <PageHeading
          title={tr("Player leaderboard")}
          info={
            <>
              <InfoHint label={tr("Explanation")}>
                <p className="muted small">
                  {tr(
                    "MRA v4 converts each ScoreV1 score into a guidance score from its combo and accuracy, then compares it with the map's average guidance score; raw v1 totals are never compared directly. Score v2 maps compare stored totals with their average counted total instead. EZ scores use the edition EZ multiplier, defaulting to 1.5 when unset; no other mod bonus is applied. Maps without a maximum combo are excluded unless they are Score v2.",
                  )}
                </p>
                <p className="muted small">
                  {tr(
                    "Player type is calculated from a player's career DRA, ERA and RWS percentile ranks. Participation is a player's counted maps divided by their team's maps.",
                  )}
                </p>
                <p className="muted small">
                  {tr(
                    "PP is the player's latest published osu! pp. Wins, losses, appearances and participation are counted per map.",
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
            <span>{description}</span>
            {stats && <span className={styles.summaryStats}>{stats}</span>}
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
              basePath="/ranking/performance"
              countUnit="players"
            />
            {cards.length ? (
              <PlayerLeaderboardCards players={cards} centerStatsFromType />
            ) : (
              <EmptyState title={tr("No player statistics yet")}>
                {tr(
                  "The leaderboard appears after a season publishes its match statistics.",
                )}
              </EmptyState>
            )}
          </>
        ) : (
          <EmptyState title={tr("No player statistics yet")}>
            {tr(
              "The leaderboard appears after a season publishes its match statistics.",
            )}
          </EmptyState>
        )}
      </div>
    </LeaderboardViewProvider>
  );
}

export default function PlayerLeaderboardPage(
  props: Parameters<typeof LeaderboardContent>[0],
) {
  return remotePage(() => LeaderboardContent(props));
}
