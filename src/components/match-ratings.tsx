"use client";

import { useAppTranslations } from "@/i18n/shared";
import type { MatchDetails } from "@/lib/match-details-model";
import {
  matchPerformances,
  type MatchStandout,
} from "@/lib/match-standouts-model";
import type { DisplayRatingSnapshot } from "@/lib/rating-snapshot";
import { PlayerRatings } from "./player-ratings";
import { PlayerRatingsTable } from "./player-ratings-table";
import styles from "./match-ratings.module.css";

function TeamRatings({
  side,
  name,
  players,
  slug,
  performances,
  playerCovers,
}: {
  side: "home" | "away";
  name: string;
  players: DisplayRatingSnapshot["players"];
  slug: string;
  performances: ReadonlyMap<number, MatchStandout>;
  playerCovers?: Readonly<Record<number, string | null>>;
}) {
  const tr = useAppTranslations();
  const sideLabel = side === "home" ? tr("Red team") : tr("Blue team");
  const maxMra =
    players.reduce(
      (max, player) =>
        Number.isFinite(player.mra) ? Math.max(max, player.mra) : max,
      0,
    ) || 1;
  return (
    <section
      className={styles.team}
      data-side={side}
      aria-label={`${sideLabel} · ${name}`}
    >
      <PlayerRatingsTable
        teamLabel={sideLabel}
        players={players}
        slug={slug}
        maxMra={maxMra}
        performances={performances}
        playerCovers={playerCovers}
        compact
      />
    </section>
  );
}

export function MatchRatings({
  details,
  teams,
  slug,
  excludedPlayerIds = [],
  playerCovers,
}: {
  details: MatchDetails;
  teams: { id: string; name: string }[];
  slug: string;
  excludedPlayerIds?: number[];
  playerCovers?: Readonly<Record<number, string | null>>;
}) {
  const tr = useAppTranslations();
  const report = details.rating;
  if (!report) return null;
  if (report.issues.length || !report.players.length)
    return <PlayerRatings report={report} slug={slug} compact />;

  const evidence = new Set(report.evidence.map((game) => game.gameId));
  const playerTeams = new Map<number, Set<string>>();
  for (const game of details.games) {
    if (!game.included || !evidence.has(game.gameId)) continue;
    for (const score of game.scores) {
      if (!score.included || score.effectiveTotal === null || !score.teamId)
        continue;
      const ids = playerTeams.get(score.osuId) ?? new Set<string>();
      ids.add(score.teamId);
      playerTeams.set(score.osuId, ids);
    }
  }
  // Never infer a reviewed team from the recorded lobby side.
  const teamForPlayer = new Map<number, string | null>(
    report.players.map((player) => {
      const ids = playerTeams.get(player.userId);
      return [player.userId, ids?.size === 1 ? [...ids][0] : null];
    }),
  );
  if (
    report.players.some((player) => {
      const teamId = teamForPlayer.get(player.userId);
      return !teamId || !details.teamIds.includes(teamId);
    })
  )
    return (
      <p role="status" className="notice">
        {tr("Rating unavailable; approved score data needs review.")}
      </p>
    );

  const excluded = new Set(excludedPlayerIds);
  const performances = new Map(
    matchPerformances(details).map((player) => [player.userId, player]),
  );
  return (
    <>
      {report.playerCount < 3 && (
        <p className="notice">
          {tr("Small comparison group; interpret this rating with care.")}
        </p>
      )}
      <div className={styles.teams}>
        {details.teamIds.map((teamId, index) => (
          <TeamRatings
            key={teamId}
            side={index === 0 ? "home" : "away"}
            name={
              teams.find((team) => team.id === teamId)?.name ?? tr("Unresolved")
            }
            players={report.players.filter(
              (player) =>
                teamForPlayer.get(player.userId) === teamId &&
                !excluded.has(player.userId),
            )}
            slug={slug}
            performances={performances}
            playerCovers={playerCovers}
          />
        ))}
      </div>
    </>
  );
}
