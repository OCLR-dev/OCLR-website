"use client";
import { useState } from "react";
import { FixtureFilterChip } from "./fixture-controls";
import controls from "./fixture-controls.module.css";
import { useAppTranslations } from "@/i18n/shared";
import { mappoolDisplayName } from "@/lib/mappool-label";
import { playoffFormat, type PlayoffPlace } from "@/lib/playoff-format";
import styles from "./playoff-guide.module.css";

export function PlayoffGuide({
  slug,
  admin = false,
}: {
  slug: string;
  admin?: boolean;
}) {
  const tr = useAppTranslations();
  const [scheduleIndex, setScheduleIndex] = useState(0);
  const format = playoffFormat(slug);
  if (!format) return null;
  const games = new Map(format.games.map((game) => [game.label, game]));
  const order = (labels: readonly string[]) =>
    labels.map((label) => games.get(label)?.scheduleLabel ?? label).join(" → ");
  return (
    <section className={`panel ${styles.guide}`}>
      <h3>{tr("Playoff format")}</h3>
      <p>{format.summary(tr)}</p>
      <div className={styles.grid}>
        {format.pools.map((name, index) => (
          <div key={name}>
            <strong>{mappoolDisplayName(tr, name)}</strong>
            <span className="muted small">
              {format.games
                .filter((g) => g.pool === index)
                .map((g) => g.label)
                .join(" · ")}
            </span>
          </div>
        ))}
      </div>
      {admin && (
        <details>
          <summary>{tr("Suggested schedule")}</summary>
          <div className={styles.schedule}>
            <div
              className={controls.quickChips}
              role="group"
              aria-label={tr("Suggested schedule")}
            >
              {format.schedules.map((weeks, index) => (
                <FixtureFilterChip
                  key={weeks.length}
                  label={tr("{value0} weeks", { value0: weeks.length })}
                  pressed={index === scheduleIndex}
                  onClick={() => setScheduleIndex(index)}
                />
              ))}
            </div>
            <div className={styles.grid} aria-live="polite">
              {format.schedules[scheduleIndex].map(
                ([saturday, sunday], index) => {
                  const pool = games.get(saturday[0])!.pool;
                  return (
                    <div key={index}>
                      <div className={styles.week}>
                        <strong>
                          {tr("Week {week}", { week: index + 1 })}
                        </strong>
                        <span className="muted small">
                          {tr("{count} matches", {
                            count: saturday.length + sunday.length,
                          })}
                        </span>
                      </div>
                      <strong>
                        {mappoolDisplayName(tr, format.pools[pool])}
                      </strong>
                      <span>
                        <span className="muted small">{tr("Saturday")} · </span>
                        {order(saturday)}
                      </span>
                      <span>
                        <span className="muted small">{tr("Sunday")} · </span>
                        {order(sunday)}
                      </span>
                    </div>
                  );
                },
              )}
            </div>
            <p className="muted small">
              {tr(
                "Dates remain unassigned. Moving a match does not change its mappool.",
              )}
            </p>
          </div>
        </details>
      )}
    </section>
  );
}

export function PlayoffStandings({ places }: { places: PlayoffPlace[] }) {
  const tr = useAppTranslations();
  if (!places.length) return null;
  return (
    <section className={`panel ${styles.guide}`}>
      <h2>{tr("Final standings")}</h2>
      <ol className={styles.standings}>
        {places.map((p) => (
          <li key={p.teamId}>
            <strong>
              {p.start === p.end ? p.start : `${p.start}–${p.end}`}
            </strong>
            <span>{p.name}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
