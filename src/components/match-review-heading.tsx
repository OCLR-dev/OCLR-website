import { useAppTranslations } from "@/i18n/shared";
import { displayTimeZone } from "@/lib/edition-time";
import { formatDate } from "@/lib/editions";
import type { ReviewedResult } from "@/lib/match-model";
import type { MatchReview } from "@/lib/result-review";
import { SheetIcon } from "./sheet-icon";
import styles from "./match-review.module.css";

type HeaderFixture = Pick<
  MatchReview["context"]["fixture"],
  "label" | "scheduledAt" | "timeZone"
>;

export function MatchReviewHeading({
  fixture,
  stage,
  status,
  badge,
  tone = "neutral",
  teams,
  series,
}: {
  fixture: HeaderFixture;
  stage: string;
  status?: string;
  badge?: string;
  tone?: "ok" | "warn" | "neutral";
  teams: readonly [{ id: string; name: string }, { id: string; name: string }];
  series?: ReviewedResult["series"];
}) {
  const tr = useAppTranslations();
  return (
    <section className={styles.commandCard} aria-labelledby="fixture-heading">
      <div className={styles.cmdTop}>
        <div className={styles.cmdIdentity}>
          <h1 id="fixture-heading" className={styles.cmdTitle}>
            {stage} <span>/</span> {fixture.label}
          </h1>
          {badge && (
            <span className={styles.statusPill} data-tone={tone}>
              {tone === "ok" && <SheetIcon kind="check" />}
              {badge}
            </span>
          )}
        </div>
        <div className={styles.when}>
          {fixture.scheduledAt
            ? formatDate(fixture.scheduledAt, fixture.timeZone, tr.locale)
            : `${tr("TBA")} · ${displayTimeZone(fixture.timeZone)}`}
          {status && <span>{status}</span>}
        </div>
      </div>
      <div className={styles.scoreboard}>
        {teams.map((team, index) => (
          <div
            className={styles.side}
            key={index}
            data-side={index ? "away" : "home"}
          >
            <div className={styles.team}>
              <div className={styles.teamLabel}>
                {index ? tr("Blue team") : tr("Red team")}
                {series?.winnerTeamId === team.id && (
                  <span className={styles.winner}>
                    <svg
                      width="15"
                      height="15"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M7 3h10v7a5 5 0 0 1-10 0ZM7 5H3v2a5 5 0 0 0 5 5M17 5h4v2a5 5 0 0 1-5 5M12 15v5M8 21h8" />
                    </svg>
                    {tr("Winner")}
                  </span>
                )}
              </div>
              <strong>{team.name}</strong>
            </div>
            {series && (
              <b className={styles.winCount}>
                {index ? series.awayWins : series.homeWins}
              </b>
            )}
          </div>
        ))}
        <span className={styles.vs}>{series ? ":" : tr("vs")}</span>
      </div>
    </section>
  );
}
