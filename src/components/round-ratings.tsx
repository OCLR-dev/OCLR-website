"use client";

import { useState, type CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { publicRoundRatings } from "@/lib/ratings";
import {
  performanceStandout,
  type SeriesPerformance,
} from "@/lib/season-series-model";
import { PlayerRatings } from "./player-ratings";
import cardStyles from "./match-ratings.module.css";
import styles from "./round-ratings.module.css";

type RoundRatingData = Awaited<ReturnType<typeof publicRoundRatings>>;

/** Every round scope as its own section, used by the statistics tab. */
function RoundRatingSections({
  data,
  slug,
  performances,
  teams,
  covers,
  pp,
  equivalent = false,
}: {
  data: RoundRatingData;
  slug: string;
  performances?: Record<string, Record<number, SeriesPerformance>>;
  teams?: Record<string, Record<number, string>>;
  covers?: Record<number, string | null>;
  pp?: Record<number, number | null>;
  /** Replace the table with a note when the only pool matches the overall table. */
  equivalent?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <div className={styles.rounds}>
      {data.map((scope) => {
        const key = `${scope.roundId}/${scope.groupKey}`;
        const stageName =
          scope.stage === "group" ? tr("Group Stage") : tr("Knockout Stage");
        const coverage = tr(
          "{value0} of {value1} published fixtures have rating data.",
          {
            value0: scope.ratedFixtures,
            value1: scope.publishedFixtures,
          },
        );
        const performance = performances?.[key];
        const standout = new Map(
          scope.report.players.flatMap((player) => {
            const value = performance?.[player.userId];
            return value
              ? [
                  [
                    player.userId,
                    performanceStandout(player, value),
                  ] as const,
                ]
              : [];
          }),
        );
        const team = new Map(
          Object.entries(teams?.[key] ?? {}).map(([userId, name]) => [
            Number(userId),
            name,
          ]),
        );
        const appearances = new Map(
          scope.report.players.map((player) => [
            player.userId,
            player.appearances,
          ]),
        );
        return (
          <section
            key={key}
            className={styles.roundSection}
            aria-label={tr("Round MRA")}
          >
            <header className={styles.flatHeader}>
              <div className={styles.titleGroup}>
                <h2>{tr("Round MRA")}</h2>
                <span className={styles.roundChip}>{scope.roundName}</span>
              </div>
              <div
                className={styles.coverageInline}
                role="status"
                data-complete={scope.complete}
              >
                <span>{tr("Rating coverage")}</span>
                <span className="sr-only">{coverage}</span>
                <strong aria-hidden="true">
                  {scope.ratedFixtures} / {scope.publishedFixtures}
                </strong>
                {scope.publishedFixtures > 0 && (
                  <progress
                    value={scope.ratedFixtures}
                    max={scope.publishedFixtures}
                    aria-hidden="true"
                  />
                )}
                <span className={styles.statusPill}>
                  {scope.complete ? tr("Complete") : tr("Provisional")}
                </span>
              </div>
            </header>
            <p className={styles.subtitle}>
              {stageName} · {scope.groupName || tr("All groups")} · {coverage}
            </p>
            {equivalent ? (
              <p className={styles.equivalentNote}>
                {tr(
                  "The current MRA matches the overall table, so no separate breakdown is shown.",
                )}
              </p>
            ) : (
              <div
                className={cardStyles.team}
                style={
                  { "--side-color": "var(--site-accent)" } as CSSProperties
                }
              >
                <PlayerRatings
                  report={scope.report}
                  slug={slug}
                  inRound
                  compact
                  performances={standout}
                  extras={{ team, appearances }}
                  playerPp={pp}
                  playerCovers={covers}
                  minWidth="54rem"
                />
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function RoundRatings({
  data,
  slug,
  flat = false,
  performances,
  teams,
  covers,
  pp,
}: {
  data: RoundRatingData;
  slug: string;
  flat?: boolean;
  performances?: Record<string, Record<number, SeriesPerformance>>;
  teams?: Record<string, Record<number, string>>;
  covers?: Record<number, string | null>;
  pp?: Record<number, number | null>;
}) {
  const tr = useAppTranslations();
  const [selected, setSelected] = useState("");
  if (!data.length) return null;
  // With a single published pool, per-pool ratings cannot differ from the
  // overall series table. Rounds without a pool still show their own table.
  const equivalent = flat && data.length === 1 && !!data[0].groupKey;
  if (flat)
    return (
      <RoundRatingSections
        data={data}
        slug={slug}
        performances={performances}
        teams={teams}
        covers={covers}
        pp={pp}
        equivalent={equivalent}
      />
    );

  const current =
    data.find((r) => `${r.roundId}/${r.groupKey}` === selected) ?? data[0];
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
      aria-label={tr("Round MRA")}
    >
      <div className={styles.header}>
        <div className={styles.titleGroup}>
          <h2>{tr("Round MRA")}</h2>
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
