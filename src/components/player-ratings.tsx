"use client";

import { InfoNote } from "@/components/info-note";

import { Avatar } from "./avatar";
import { PlayerClassBadge } from "./player-class-badge";
import Link from "./pending-link";
import { useAppTranslations } from "@/i18n/shared";
import type { RatingSnapshot } from "@/lib/rating-snapshot";
import styles from "./round-ratings.module.css";

export function PlayerRatings({
  report,
  slug,
  historical = false,
  compact = false,
  inRound = false,
}: {
  report: RatingSnapshot;
  slug: string;
  historical?: boolean;
  compact?: boolean;
  inRound?: boolean;
}) {
  const tr = useAppTranslations();
  const maxMra = Math.max(...report.players.map((p) => p.mra), 1);
  const methodology = (
    <p className="muted small">
      {tr(
        "MRA combines 70% ERA and 30% DRA. Higher is better. No star weighting is applied.",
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
          <div
            className={inRound ? styles.tableWrap : "table-scroll"}
            role="region"
            tabIndex={0}
            aria-label={tr("Player ratings; scroll horizontally")}
          >
            <table className={styles.ratingTable}>
              <caption>{tr("Player ratings")}</caption>
              <thead>
                <tr>
                  <th scope="col">{tr("Rank")}</th>
                  <th scope="col">{tr("Player")}</th>
                  <th scope="col" data-numeric="true">
                    {tr("Appearances")}
                  </th>
                  <th scope="col">{tr("Player evaluation")}</th>
                  <th
                    scope="col"
                    data-numeric="true"
                    title={
                      compact
                        ? undefined
                        : tr(
                            "MRA combines 70% ERA and 30% DRA. Higher is better. No star weighting is applied.",
                          )
                    }
                  >
                    {"MRA"}
                  </th>
                  <th scope="col" data-numeric="true">
                    {"ERA"}
                  </th>
                  <th scope="col" data-numeric="true">
                    {"DRA"}
                  </th>
                  <th scope="col" data-numeric="true">
                    {"RWS"}
                  </th>
                </tr>
              </thead>
              <tbody>
                {report.players.map((p) => {
                  const pct = Math.max(4, Math.round((p.mra / maxMra) * 100));
                  return (
                    <tr key={p.userId}>
                      <td>
                        <span
                          className={styles.rankPill}
                          data-rank={p.rank <= 3 ? p.rank : undefined}
                        >
                          {p.rank}
                        </span>
                      </td>
                      <th scope="row">
                        <div className={styles.playerCell}>
                          <Avatar osuId={p.userId} username={p.username} />
                          <Link
                            prefetch={false}
                            className={styles.playerLink}
                            href={`/players/${p.userId}?edition=${slug}`}
                          >
                            {p.username}
                          </Link>
                        </div>
                      </th>
                      <td data-numeric="true" className={styles.secNum}>
                        {p.appearances}
                      </td>
                      <td>
                        <PlayerClassBadge
                          classification={p.classification}
                          indices={p}
                        />
                      </td>
                      <td data-numeric="true">
                        <div className={styles.mraCell}>
                          <strong className={styles.mraValue}>
                            {p.mra.toFixed(4)}
                          </strong>
                          <span className={styles.mraTrack} aria-hidden="true">
                            <span
                              className={styles.mraFill}
                              style={{ width: `${pct}%` }}
                            />
                          </span>
                        </div>
                      </td>
                      <td data-numeric="true" className={styles.secNum}>
                        {p.era.toFixed(4)}
                      </td>
                      <td data-numeric="true" className={styles.secNum}>
                        {p.dra.toFixed(4)}
                      </td>
                      <td data-numeric="true" className={styles.rwsNum}>
                        {p.rws.toFixed(4)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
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
