"use client";
import { useAppTranslations } from "@/i18n/shared";
import { GROUP_TONE_COUNT } from "@/lib/group-tone";
import type { PublicGroup } from "@/lib/public-competition";
import Link from "./pending-link";
import { MarqueeText } from "./marquee-text";
import styles from "./public-standings.module.css";

export function GroupStandings({
  groups,
  slug,
  groupTones,
}: {
  groups: PublicGroup[];
  slug: string;
  groupTones?: Record<string, number>;
}) {
  const tr = useAppTranslations();
  const orders = new Map<
    string,
    { criteria: NonNullable<PublicGroup["criteria"]>; groups: string[] }
  >();
  for (const group of groups) {
    if (!group.criteria) continue;
    const key = group.criteria.join(",");
    const order = orders.get(key) ?? { criteria: group.criteria, groups: [] };
    order.groups.push(group.name);
    orders.set(key, order);
  }
  const labels = {
    points: tr("Points"),
    map_difference: tr("Difference"),
    maps_won: tr("Maps won"),
    wins: tr("Wins"),
  };

  return (
    <section
      className={`section-space ${styles.standings}`}
      aria-labelledby="standings-heading"
    >
      <header className={styles.heading}>
        <p className="eyebrow">{tr("GROUP STAGE")}</p>
        <h2 id="standings-heading">{tr("Standings")}</h2>
      </header>
      {orders.size > 0 && (
        <div className={styles.order}>
          <h3>{tr("Ranking order")}</h3>
          {[...orders].map(([key, order]) => (
            <div className={styles.orderRow} key={key}>
              {orders.size > 1 && <strong>{order.groups.join(" · ")}</strong>}
              <ol className={styles.criteria} role="list">
                {order.criteria.map((criterion, i) => (
                  <li key={criterion}>
                    {i > 0 && <span aria-hidden="true">→</span>}
                    <strong>{labels[criterion]}</strong>
                  </li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      )}
      <p className={`muted small ${styles.note}`}>
        {tr(
          "Only approved, published match results count. Equal ranks remain tied until the configured criteria resolve them.",
        )}
      </p>
      {!groups.length && (
        <p className="notice">
          {tr(
            "Groups and ranking rules await publication. No ranking is assumed.",
          )}
        </p>
      )}
      {groups.map((g, index) => {
        const tone =
          groupTones?.[g.key] ??
          (groups.length >= 2 ? index % GROUP_TONE_COUNT : undefined);
        return (
          <article className={styles.group} data-group-tone={tone} key={g.key}>
            <h3>
              {tone !== undefined && (
                <span className="group-swatch" aria-hidden="true" />
              )}
              <span>{g.name}</span>
            </h3>
            {g.rankingPending && (
              <p className="notice">
                {tr(
                  "Ranking pending: confirmed fixtures, points or tiebreak rules are incomplete or inconsistent.",
                )}
              </p>
            )}
            <div
              className={styles.scroll}
              role="region"
              tabIndex={0}
              aria-label={tr("{value0} standings; scroll horizontally", {
                value0: g.name,
              })}
            >
              <table>
                <caption className="sr-only">{g.name}</caption>
                <colgroup>
                  <col className={styles.rankColumn} />
                  <col className={styles.teamColumn} />
                  <col span={4} />
                  <col span={3} className={styles.recordColumn} />
                  <col />
                </colgroup>
                <thead>
                  <tr>
                    <th scope="col">{tr("Rank")}</th>
                    <th scope="col">{tr("Team")}</th>
                    <th scope="col">{labels.points}</th>
                    <th scope="col">{labels.map_difference}</th>
                    <th scope="col">{labels.maps_won}</th>
                    <th scope="col">{tr("Matches played")}</th>
                    <th scope="col">W</th>
                    <th scope="col">L</th>
                    <th scope="col">D</th>
                    <th scope="col">{tr("Maps lost")}</th>
                  </tr>
                </thead>
                <tbody>
                  {g.rows.map((r) => {
                    const podium =
                      r.rank === 1 || r.rank === 2 || r.rank === 3
                        ? r.rank
                        : undefined;
                    const diffTone =
                      r.mapDifference > 0
                        ? "pos"
                        : r.mapDifference < 0
                          ? "neg"
                          : "zero";
                    return (
                      <tr key={r.team.id} data-rank={podium}>
                        <td>{r.rank ?? "—"}</td>
                        <th scope="row">
                          <Link
                            className={`text-link ${styles.teamLink}`}
                            href={`/tournaments/${slug}/teams/${r.team.id}`}
                          >
                            <MarqueeText text={r.team.name} />
                          </Link>
                        </th>
                        <td>{r.points ?? "—"}</td>
                        <td className={styles.diffCell} data-diff={diffTone}>
                          {r.mapDifference > 0
                            ? `+${r.mapDifference}`
                            : r.mapDifference}
                        </td>
                        <td>{r.mapsWon}</td>
                        <td>{r.played}</td>
                        <td>{r.wins}</td>
                        <td>{r.losses}</td>
                        <td>{r.draws}</td>
                        <td>{r.mapsLost}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>
        );
      })}
    </section>
  );
}
