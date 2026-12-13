import { InfoHint } from "@/components/info-hint";
import {
  LeaderboardViewProvider,
  LeaderboardViewToggle,
} from "@/components/leaderboard-view";
import { TeamLeaderboardBoard } from "@/components/team-leaderboard-board";
import { RankingContext } from "@/components/ranking-context";
import { EmptyState, PageHeading } from "@/components/ui";
import { getAppTranslations } from "@/i18n/server";
import { scheduleCommittedRankingRefresh } from "@/lib/next-revalidation";
import { seasonAppearanceFor } from "@/lib/player-timeline";
import { remotePage } from "@/lib/remote-page";
import { teamLeaderboard } from "@/lib/saved-rankings";
import styles from "../ranking-page.module.css";

export async function generateMetadata() {
  const tr = await getAppTranslations();
  return { title: tr("Team leaderboard") };
}

async function TeamRanking() {
  const tr = await getAppTranslations();
  const data = await teamLeaderboard();
  if (data.state === "pending") scheduleCommittedRankingRefresh();
  const appearances: Record<
    string,
    ReturnType<typeof seasonAppearanceFor>
  > = {};
  for (const team of data.teams)
    appearances[team.slug] ??= seasonAppearanceFor(team.season);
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
              {data.teams.length > 0 && (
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
                {tr("{count} teams", { count: data.teams.length })} ·{" "}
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
        ) : data.teams.length ? (
          <TeamLeaderboardBoard
            teams={data.teams}
            appearances={appearances}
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
