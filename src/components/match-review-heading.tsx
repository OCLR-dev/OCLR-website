import { useAppTranslations } from "@/i18n/shared";
import { displayTimeZone } from "@/lib/edition-time";
import { formatDate } from "@/lib/editions";
import type { ReviewedResult } from "@/lib/match-model";
import type { MatchReview } from "@/lib/result-review";
import styles from "./match-review-heading.module.css";

type HeaderFixture = Pick<
  MatchReview["context"]["fixture"],
  "label" | "scheduledAt" | "timeZone"
>;

function SideArt({ away }: { away: boolean }) {
  return (
    <>
      <svg
        className={styles.trails}
        viewBox="0 0 380 128"
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <g fill="none" stroke="currentColor">
          <path
            d="M-20 103C125 133 155 -23 364 -27"
            strokeWidth="41"
            opacity=".13"
          />
          <path
            d="M-20 128C113 109 146 -19 364 -26"
            strokeWidth="2"
            opacity=".31"
          />
          <path d="M-30 25Q78 95 360 145" opacity=".45" />
          <path d="M-35 37Q95 96 354 151" strokeWidth="14" opacity=".10" />
          <path d="M-30 107C154 135 134 -5 383 -21" opacity=".5" />
          <circle cx="86" cy="74" r="18" opacity=".3" />
        </g>
        <circle cx="86" cy="74" r="10" fill="white" opacity=".48" />
        <circle cx="86" cy="74" r="5.5" fill="currentColor" opacity=".68" />
        <path
          fill="currentColor"
          opacity=".65"
          d="M150 16q1 7 7 8-6 1-7 8-1-7-7-8 6-1 7-8M32 28q1 5 5 6-4 1-5 6-1-5-5-6 4-1 5-6M191 91q1 6 6 7-5 1-6 7-1-6-6-7 5-1 6-7"
        />
      </svg>
      <svg
        className={styles.mark}
        viewBox="7 7 80 80"
        fill="white"
        aria-hidden="true"
      >
        {away ? (
          <>
            <path d="M45 16 53 35 76 32 57 46 57 55 47 75 38 55 39 46 18 32 40 35Z" />
            <path fill="#9fd9ff" d="m39 46 8 5 10-5-10 17Z" />
            <path fill="#72b3fe" d="M46 29 49 42 55 40 47 46 41 40 45 41Z" />
          </>
        ) : (
          <>
            <path d="M17 30 47 36 57 22 78 26 66 32 53 49 38 54 50 46 26 41ZM27 46 46 50 37 58ZM49 55 58 51 39 72Z" />
            <path fill="#ffcad7" d="m47 36 8-3-5 8-17-5Z" />
          </>
        )}
      </svg>
    </>
  );
}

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
  teams: readonly [{ id: string; name: string }, { id: string; name: string }];
  series?: ReviewedResult["series"];
  mp?: number;
}) {
  const tr = useAppTranslations();
  const side = (index: 0 | 1) => {
    const team = teams[index];
    const away = index === 1;
    return (
      <div className={styles.side} data-side={away ? "away" : "home"}>
        <SideArt away={away} />
        <div className={styles.team}>
          <div className={styles.label}>
            {away ? tr("Blue team") : tr("Red team")}
            {series?.winnerTeamId === team.id && (
              <span className={styles.winner}>
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path d="M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3v2a5 5 0 0 0 5 5M17 5h4v2a5 5 0 0 1-5 5M12 15v5M8 21h8" />
                </svg>
                {tr("Winner")}
              </span>
            )}
          </div>
          <strong>{team.name}</strong>
        </div>
      </div>
    );
  };
  return (
    <section className={styles.banner} aria-labelledby="fixture-heading">
      <div className={styles.scoreboard}>
        {side(0)}
        <div className={styles.score}>
          {series ? (
            <>
              <b>{series.homeWins}</b> : <b>{series.awayWins}</b>
            </>
          ) : (
            tr("vs")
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
        {status && <span>{status}</span>}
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
            {tr("MP #")}
            {mp} <span aria-hidden="true">↗</span>
          </a>
        )}
      </div>
    </section>
  );
}
