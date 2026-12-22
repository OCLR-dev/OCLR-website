"use client";
import { useAppTranslations } from "@/i18n/shared";
import { mappoolDisplayName } from "@/lib/mappool-label";
import {
  playoffFormat,
  type PlayoffVersion,
  type PlayoffPlace,
} from "@/lib/playoff-format";
import styles from "./playoff-guide.module.css";

export function PlayoffGuide({
  slug,
  playoffs,
}: {
  slug: string;
  playoffs?: PlayoffVersion;
}) {
  const tr = useAppTranslations();
  const format = playoffFormat(slug, playoffs);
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
