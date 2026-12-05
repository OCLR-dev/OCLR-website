"use client";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { publicRoundRatings } from "@/lib/ratings";
import { PlayerRatings } from "./player-ratings";
import styles from "./round-ratings.module.css";

export function RoundRatings({
  data,
  slug,
}: {
  data: Awaited<ReturnType<typeof publicRoundRatings>>;
  slug: string;
}) {
  const tr = useAppTranslations();
  const [selected, setSelected] = useState("");
  const current =
    data.find((r) => `${r.roundId}/${r.groupKey}` === selected) ?? data[0];
  if (!current) return null;

  const sameRoundScopes = data.filter((r) => r.roundId === current.roundId);
  const distinctRounds = [...new Map(data.map((r) => [r.roundId, r])).values()];
  const coverage = tr(
    "{value0} of {value1} published fixtures have rating data.",
    {
      value0: current.ratedFixtures,
      value1: current.publishedFixtures,
    },
  );
  const stageName =
    current.stage === "group" ? tr("Group Stage") : tr("Knockout Stage");

  return (
    <section
      className={`panel ${styles.section}`}
      aria-label={tr("Round YumuRating")}
    >
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h2>{tr("Round YumuRating")}</h2>
          <span className={styles.roundChip}>
            {stageName} · {current.roundName}
          </span>
        </div>
        <div
          className={styles.coverageInline}
          role="status"
          data-complete={current.complete}
        >
          <span>{tr("Rating coverage")}</span>
          <span className="sr-only">{coverage}</span>
          <strong aria-hidden="true">
            {current.ratedFixtures} / {current.publishedFixtures}
          </strong>
          {current.publishedFixtures > 0 && (
            <progress
              value={current.ratedFixtures}
              max={current.publishedFixtures}
              aria-hidden="true"
            />
          )}
          <span className={styles.statusPill}>
            {current.complete ? tr("Complete") : tr("Provisional")}
          </span>
        </div>
      </div>

      <div className={styles.toolbar}>
        <div className={styles.scopeRow}>
          {distinctRounds.length > 1 || sameRoundScopes.length > 8 ? (
            <label className={styles.scopeField}>
              <span>{tr("Competition round")}</span>
              <select
                className={styles.scopeSelect}
                data-select-compact=""
                value={`${current.roundId}/${current.groupKey}`}
                onChange={(e) => setSelected(e.target.value)}
              >
                {data.map((r) => (
                  <option
                    key={`${r.roundId}/${r.groupKey}`}
                    value={`${r.roundId}/${r.groupKey}`}
                  >
                    {r.stage === "group"
                      ? tr("Group Stage")
                      : tr("Knockout Stage")}{" "}
                    · {r.roundName} · {r.groupName || tr("All groups")}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {sameRoundScopes.length > 1 && sameRoundScopes.length <= 8 && (
            <div
              className={styles.groupPills}
              role="group"
              aria-label={tr("Competition round")}
            >
              {sameRoundScopes.map((r) => {
                const key = `${r.roundId}/${r.groupKey}`;
                const active = key === `${current.roundId}/${current.groupKey}`;
                return (
                  <button
                    key={key}
                    type="button"
                    className={styles.groupPill}
                    aria-pressed={active}
                    onClick={() => setSelected(key)}
                  >
                    <span>{r.groupName || tr("All groups")}</span>
                    <span className={styles.groupCount}>
                      {r.report.playerCount}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
        <p className={styles.coverageNote}>
          {current.complete
            ? tr("All fixtures in this scope have approved rating data.")
            : tr(
                "Provisional: this round has incomplete or unavailable rating data.",
              )}
        </p>
      </div>

      <PlayerRatings report={current.report} slug={slug} inRound />
    </section>
  );
}
