import { InfoHint } from "@/components/info-hint";
import {
  LeaderboardViewProvider,
  LeaderboardViewToggle,
} from "@/components/leaderboard-view";
import { PlayerLeaderboardCards } from "@/components/player-leaderboard-cards";
import type {
  TeamRankCardData,
  TeamStatKey,
} from "@/components/player-rank-card";
import { RankingContext } from "@/components/ranking-context";
import { EmptyState, PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { scheduleCommittedRankingRefresh } from "@/lib/next-revalidation";
import { remotePage } from "@/lib/remote-page";
import { teamLeaderboard } from "@/lib/saved-rankings";
import { statRankPositions } from "@/lib/stat-rank-positions";
import styles from "../ranking-page.module.css";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Team leaderboard") };
}

async function TeamRanking() {
  const tr = await getAppTranslations();
  const data = await teamLeaderboard();
  if (data.state === "pending") scheduleCommittedRankingRefresh();
  const columns: { key: TeamStatKey | "mra" | "placement"; label: string }[] = [
    { key: "mra", label: tr("standout_mra") },
    { key: "placement", label: tr("Rank") },
    { key: "wins", label: tr("Wins") },
    { key: "losses", label: tr("Losses") },
    { key: "appearances", label: tr("Appearances") },
    { key: "winRate", label: tr("Win rate") },
    { key: "mapsWon", label: tr("Maps won") },
    { key: "mapsLost", label: tr("Maps lost") },
    { key: "mapWinRate", label: tr("Map win rate") },
    { key: "averageAccuracy", label: tr("Average accuracy") },
    { key: "averageCombo", label: tr("Average combo") },
  ];
  const cards: TeamRankCardData[] = data.teams.map((team, index) => ({
    team,
    rank: index + 1,
    mraClass: team.mra === null ? "UN" : (team.classCategory ?? null),
    statPositions: {} as TeamRankCardData["statPositions"],
  }));
  for (const { key } of columns) {
    if (key === "placement") continue;
    const positions = statRankPositions(
      cards,
      (card) => card.rank,
      (card) => card.team[key],
    );
    for (const card of cards)
      card.statPositions[key] = positions.get(card.rank) ?? null;
  }
  return (
    <LeaderboardViewProvider>
      <div className={`container page ${styles.page} ${styles.performance}`}>
        <RankingContext current="team" />
        <PageHeading
          title={tr("Team leaderboard")}
          info={
            <>
              <InfoHint label={tr("Explanation")}>
                <p className="muted small">
                  {tr(
                    "Each map contributes one raw rating per team. Divide the team's average score by the map guidance score, then apply MRA v4.",
                  )}
                </p>
                <p className="muted small">
                  {tr(
                    "Wins, losses and appearances count matches. Accuracy and combo are averaged within each match, then across matches with equal weight.",
                  )}
                </p>
              </InfoHint>
              {cards.length > 0 && (
                <LeaderboardViewToggle className={styles.headingView} />
              )}
            </>
          }
        >
          <span className={`small ${styles.summary}`}>
            <span>
              {tr("Team rankings by season based on published results.")}
            </span>
            {data.state === "ready" && (
              <span className={styles.summaryStats}>
                {tr("{count} teams", { count: cards.length })} ·{" "}
                {tr("{count} editions", { count: data.editions })}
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
        ) : cards.length ? (
          <PlayerLeaderboardCards
            players={cards}
            columns={[{ key: "player", label: tr("Team") }, ...columns]}
            centerStatsFromType
            ariaLabel={tr("Team leaderboard")}
          />
        ) : (
          <EmptyState title={tr("No team statistics yet")}>
            {tr(
              "The leaderboard appears after a season publishes its match statistics.",
            )}
          </EmptyState>
        )}
      </div>
    </LeaderboardViewProvider>
  );
}

export default function TeamLeaderboardPage() {
  return remotePage(() => TeamRanking());
}
