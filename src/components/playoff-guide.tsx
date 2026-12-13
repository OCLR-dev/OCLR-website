"use client";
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
  const format = playoffFormat(slug);
  if (!format) return null;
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
          <p className="muted small">
            {tr(
              "Dates remain unassigned. Moving a match does not change its mappool.",
            )}
          </p>
          <div className={styles.grid}>
            {[...new Set(format.games.map((g) => g.week))].map((week) => (
              <div key={week}>
                <strong>{tr("Week {week}", { week })}</strong>
                {(["Saturday", "Sunday"] as const).map((day) => (
                  <span key={day}>
                    {day === "Saturday" ? tr("Saturday") : tr("Sunday")} ·{" "}
                    {format.games
                      .filter((g) => g.week === week && g.day === day)
                      .map((g) => g.label)
                      .join(" · ")}
                  </span>
                ))}
              </div>
            ))}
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
