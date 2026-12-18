import { getAppTranslations } from "@/i18n/server";
import type { HistoricalArchive } from "@/lib/historical-archive";
import styles from "./archive-records.module.css";

/** Name-only and replacement evidence has no account or current-membership link. */
export async function ArchiveRosterSources({
  archive: a,
  teamId,
}: {
  archive: HistoricalArchive;
  teamId?: string;
}) {
  const tr = await getAppTranslations();
  const unresolved = (a.unresolvedPlayers ?? []).filter(
    (p) => !teamId || p.teamId === teamId,
  );
  const replacements = (a.rosterReplacements ?? []).filter(
    (p) => !teamId || p.teamId === teamId,
  );
  if (!unresolved.length && !replacements.length) return null;
  const teamName = (id: string) => a.teams.find((t) => t.id === id)!.name;
  return (
    <section className="stack">
      <ul className={styles.rosterList}>
        {unresolved.map((p) => (
          <li key={p.id} className={styles.rosterItem}>
            <div>
              <strong>{p.username}</strong> · {teamName(p.teamId)} ·{" "}
              {p.role === "captain"
                ? "Captain"
                : p.role === "coach"
                  ? tr("Coach")
                  : (p.sourceRole ??
                    (p.tier === null ? tr("Not recorded") : `Tier ${p.tier}`))}
            </div>
            <div className="muted small">
              {tr("osu! ID ")}
              {tr("Not recorded")}
            </div>
          </li>
        ))}
        {replacements.map((r) => (
          <li key={r.id} className={styles.rosterItem}>
            <strong>
              {teamName(r.teamId)} ·{" "}
              {r.tier === null ? tr("Not recorded") : `Tier ${r.tier}`}
            </strong>
            <p>{r.note}</p>
            <ul className={styles.rosterSubList}>
              {r.people.map((p, i) => (
                <li key={i}>
                  {p.username} · {tr("osu! ID ")}
                  {p.osuId ?? tr("Not recorded")}
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function ArchiveSourceRecords({
  archive: a,
}: {
  archive: HistoricalArchive;
}) {
  const tr = await getAppTranslations();
  if (
    !a.sourceFacts?.length &&
    !a.qualifiers?.length &&
    !a.reviewTables?.length
  )
    return null;
  return (
    <>
      {(a.sourceFacts ?? []).map((f, i) => (
        <details key={i} className={styles.drawer}>
          <summary>{f.label}</summary>
          <div className={styles.drawerBody}>
            <p>{f.text}</p>
            <p className={styles.sourceNote}>{f.source}</p>
          </div>
        </details>
      ))}
      {(a.reviewTables ?? []).map((t, i) => (
        <details key={`table-${i}`} className={styles.drawer}>
          <summary>
            {t.name} · {tr("Unconfirmed records")}
          </summary>
          <div className={styles.drawerBody}>
            <p>{t.note}</p>
            <div
              className={`table-scroll ${styles.tableWrap}`}
              role="region"
              aria-label={t.name}
              tabIndex={0}
            >
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>{tr("Team")}</th>
                    <th className={styles.numCol}>{tr("Wins")}</th>
                    <th className={styles.numCol}>{tr("Losses")}</th>
                    <th className={styles.numCol}>{tr("Maps won")}</th>
                    <th className={styles.numCol}>{tr("Maps lost")}</th>
                  </tr>
                </thead>
                <tbody>
                  {t.rows.map((r) => (
                    <tr key={r.teamId}>
                      <td>{a.teams.find((t) => t.id === r.teamId)!.name}</td>
                      <td className={styles.numCol}>{r.wins}</td>
                      <td className={styles.numCol}>{r.losses}</td>
                      <td className={styles.numCol}>{r.mapsWon}</td>
                      <td className={styles.numCol}>{r.mapsLost}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      ))}
      {(a.qualifiers ?? []).map((q, i) => (
        <details key={`qualifier-${i}`} className={styles.drawer}>
          <summary>{q.name}</summary>
          <div className={styles.drawerBody}>
            <p className={styles.sourceNote}>{q.source}</p>
            <div
              className={`table-scroll ${styles.tableWrap}`}
              role="region"
              aria-label={q.name}
              tabIndex={0}
            >
              <table className={styles.dataTable}>
                <thead>
                  <tr>
                    <th>{tr("Players")}</th>
                    {a.pools
                      .find((p) => p.id === q.poolId)!
                      .maps.map((m) => (
                        <th key={m.slot} className={styles.numCol}>
                          {m.slot}
                        </th>
                      ))}
                    <th>{tr("Source")}</th>
                  </tr>
                </thead>
                <tbody>
                  {q.records.map((r, n) => (
                    <tr key={n}>
                      <td>{r.username}</td>
                      {a.pools
                        .find((p) => p.id === q.poolId)!
                        .maps.map((m) => {
                          const score = r.scores.find(
                            (s) => s.slot === m.slot,
                          )?.score;
                          return (
                            <td key={m.slot} className={styles.numCol}>
                              {typeof score === "number"
                                ? score.toLocaleString("en-US")
                                : (score ?? "—")}
                            </td>
                          );
                        })}
                      <td>{r.source}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </details>
      ))}
    </>
  );
}
