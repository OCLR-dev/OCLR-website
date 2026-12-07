"use client";

import { InfoNote } from "@/components/info-note";

import { PlayerRatingsTable } from "./player-ratings-table";
import { useAppTranslations } from "@/i18n/shared";
import type { MatchStandout } from "@/lib/match-standouts-model";
import type { DisplayRatingSnapshot } from "@/lib/rating-snapshot";
import styles from "./round-ratings.module.css";

export function PlayerRatings({
  report,
  slug,
  historical = false,
  compact = false,
  inRound = false,
  performances,
  extras,
  playerCovers,
}: {
  report: DisplayRatingSnapshot;
  slug: string;
  historical?: boolean;
  compact?: boolean;
  inRound?: boolean;
  performances?: ReadonlyMap<number, MatchStandout>;
  extras?: {
    team: ReadonlyMap<number, string>;
    appearances: ReadonlyMap<number, number>;
  };
  playerCovers?: Readonly<Record<number, string | null>>;
}) {
  const tr = useAppTranslations();
  const maxMra = Math.max(...report.players.map((p) => p.mra), 1);
  const methodology = (
    <p className="muted small">
      {tr(
        "MRA v4 combines 61.8% ERA and 38.2% DRA from guidance-score ratings. Higher is better. No star weighting is applied.",
      )}
    </p>
  );
  const interpretation = (
    <p className="muted small">
      {tr(
        "Player evaluations describe this comparison group only; they do not change draft Tiers or award eligibility.",
      )}
    </p>
  );
  return (
    <section
      className={
        inRound ? styles.report : compact ? "stack" : "section-space stack"
      }
      aria-label={tr("YumuRating")}
    >
      {!compact && !inRound && (
        <>
          <h2>{tr("YumuRating")}</h2>
          <InfoNote>{methodology}</InfoNote>
        </>
      )}
      {inRound ? (
        <div className={styles.reportMeta}>
          <p>
            {tr("{value0} scored games · {value1} players", {
              value0: report.gameCount,
              value1: report.playerCount,
            })}
          </p>
          <span className={styles.policyMeta}>{report.policy}</span>
        </div>
      ) : (
        <p className="muted small">
          {!compact && <>{report.policy} · </>}
          {tr("{value0} scored games · {value1} players", {
            value0: report.gameCount,
            value1: report.playerCount,
          })}
        </p>
      )}
      {!compact && !inRound && <InfoNote>{interpretation}</InfoNote>}
      {report.issues.length ? (
        <div className={inRound ? styles.emptyState : undefined}>
          <p role="status" className="notice">
            {tr("Rating unavailable; approved score data needs review.")}
          </p>
        </div>
      ) : !report.players.length ? (
        <div className={inRound ? styles.emptyState : undefined}>
          <p className="muted">
            {tr("No approved scored games available for rating.")}
          </p>
        </div>
      ) : (
        <>
          {report.playerCount < 3 && (
            <p className="notice">
              {tr("Small comparison group; interpret this rating with care.")}
            </p>
          )}
          <PlayerRatingsTable
            players={report.players}
            slug={slug}
            maxMra={maxMra}
            compact={compact}
            inRound={inRound}
            performances={performances}
            extras={extras}
            playerCovers={playerCovers}
          />
          {!compact &&
            (inRound ? (
              <div className={styles.footerDetails}>
                <details>
                  <summary>{tr("Calculation sources")}</summary>
                  <ul>
                    {report.evidence.map((g) => (
                      <li key={g.gameId}>
                        {tr("Game {value0}", { value0: g.gameId })} ·{" "}
                        {historical
                          ? g.fingerprint.slice(0, 12)
                          : tr("Revision {value0}", { value0: g.revision })}
                      </li>
                    ))}
                  </ul>
                </details>
                <details className={styles.notes}>
                  <summary>{tr("Notes")}</summary>
                  {methodology}
                  {interpretation}
                </details>
              </div>
            ) : (
              <details>
                <summary>{tr("Calculation sources")}</summary>
                <ul>
                  {report.evidence.map((g) => (
                    <li key={g.gameId}>
                      {tr("Game {value0}", { value0: g.gameId })} ·{" "}
                      {historical
                        ? g.fingerprint.slice(0, 12)
                        : tr("Revision {value0}", { value0: g.revision })}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
        </>
      )}
      {inRound && (report.issues.length > 0 || !report.players.length) && (
        <div className={styles.footerDetails}>
          <details className={styles.notes}>
            <summary>{tr("Notes")}</summary>
            {methodology}
            {interpretation}
          </details>
        </div>
      )}
    </section>
  );
}
