"use client";

import { useAppTranslations } from "@/i18n/shared";
import { displayTimeZone } from "@/lib/edition-time";
import { formatDate } from "@/lib/editions";
import type { ReviewedResult } from "@/lib/match-model";
import type { MatchReview } from "@/lib/result-review";
import { TeamAvatar } from "./team-avatar";
import styles from "./match-review-heading.module.css";

type HeaderFixture = Pick<
  MatchReview["context"]["fixture"],
  "label" | "scheduledAt" | "timeZone"
>;

type HeaderTeam = {
  id: string;
  name: string;
  avatarKey?: string | null;
  captainId?: number | null;
};

export function MatchReviewHeading({
  fixture,
  stage,
  status,
  badge,
  tone = "neutral",
  teams,
  series,
  mp,
}: {
  fixture: HeaderFixture;
  stage: string;
  status?: string;
  badge?: string;
  tone?: "ok" | "warn" | "neutral";
  teams: readonly [HeaderTeam, HeaderTeam];
  series?: ReviewedResult["series"];
  mp?: number;
}) {
  const tr = useAppTranslations();
  const winnerTeamId = series?.winnerTeamId ?? null;
  const side = (index: 0 | 1) => {
    const team = teams[index];
    const away = index === 1;
    const isWinner = winnerTeamId !== null && winnerTeamId === team.id;
    const isLoser = winnerTeamId !== null && winnerTeamId !== team.id;
    return (
      <div
        className={styles.side}
        data-side={away ? "away" : "home"}
        data-winner={isWinner || undefined}
        data-loser={isLoser || undefined}
      >
        <div className={styles.team}>
          <div className={styles.label}>
            <span>{away ? tr("Blue team") : tr("Red team")}</span>
            {isWinner && (
              <span className={styles.winner}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3v2a5 5 0 0 0 5 5M17 5h4v2a5 5 0 0 1-5 5M12 15v5M8 21h8" />
                </svg>
                {tr("Winner")}
              </span>
            )}
          </div>
          <strong title={team.name}>{team.name}</strong>
        </div>
        <div className={styles.avatar}>
          <TeamAvatar team={team} />
        </div>
      </div>
    );
  };

  const homeWon = winnerTeamId !== null && winnerTeamId === teams[0].id;
  const awayWon = winnerTeamId !== null && winnerTeamId === teams[1].id;

  return (
    <section className={styles.banner} aria-labelledby="fixture-heading">
      <div className={styles.accentBar} aria-hidden="true">
        <span className={styles.accentRed} />
        <span className={styles.accentBlue} />
      </div>
      <div className={styles.scoreboard}>
        {side(0)}
        <div className={styles.score} data-empty={!series || undefined}>
          {series ? (
            <>
              <b
                data-side="home"
                data-winner={homeWon || undefined}
                data-loser={awayWon || undefined}
              >
                {series.homeWins}
              </b>
              <span className={styles.scoreSep} aria-hidden="true">
                :
              </span>
              <b
                data-side="away"
                data-winner={awayWon || undefined}
                data-loser={homeWon || undefined}
              >
                {series.awayWins}
              </b>
            </>
          ) : (
            <span className={styles.vs}>{tr("vs")}</span>
          )}
        </div>
        {side(1)}
      </div>
      <div className={styles.meta}>
        <h1 id="fixture-heading">
          {stage} / {fixture.label}
        </h1>
        {badge && (
          <span className={styles.badge} data-tone={tone}>
            {badge}
          </span>
        )}
        {status && <span className={styles.statusText}>{status}</span>}
        <span className={styles.date}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <rect x="3" y="5" width="18" height="16" rx="3" />
            <path d="M7 3v4m10-4v4M3 10h18" />
          </svg>
          {fixture.scheduledAt
            ? formatDate(fixture.scheduledAt, fixture.timeZone, tr.locale)
            : `${tr("TBA")} · ${displayTimeZone(fixture.timeZone)}`}
        </span>
        {mp !== undefined && mp > 0 && (
          <a
            href={`https://osu.ppy.sh/community/matches/${mp}`}
            target="_blank"
            rel="noreferrer"
          >
            {`MP #${mp} ↗`}
          </a>
        )}
      </div>
    </section>
  );
}
