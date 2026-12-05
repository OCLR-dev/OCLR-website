import type { AppTranslator } from "@/i18n/translate";
import type { PickemRank } from "@/lib/pickem-types";
import styles from "./pickem.module.css";

export function PickemLeaderboardTable({
  rows,
  tr,
  preview = false,
}: {
  rows: PickemRank[];
  tr: AppTranslator;
  preview?: boolean;
}) {
  if (!rows.length)
    return (
      <p className={styles.emptyNote}>{tr("No scored predictions yet.")}</p>
    );

  const detailColumn = `${styles.numericCell} ${styles.leaderboardDetailColumn}`;
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} ${styles.leaderboardTable}`}>
        <thead>
          <tr>
            <th scope="col">{tr("Rank")}</th>
            <th scope="col">{tr("osu! name")}</th>
            <th scope="col" className={styles.numericCell}>
              {tr("Points")}
            </th>
            {!preview && (
              <>
                <th scope="col" className={detailColumn}>
                  {tr("Correct predictions")}
                </th>
                <th scope="col" className={detailColumn}>
                  {tr("Exact scores")}
                </th>
              </>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr
              key={index}
              id={!preview && row.mine ? "my-rank" : undefined}
              data-mine={row.mine || undefined}
              tabIndex={!preview && row.mine ? -1 : undefined}
            >
              <td className={styles.rankCell}>
                <span
                  className={styles.rankBadge}
                  data-rank={row.position <= 3 ? row.position : undefined}
                >
                  {row.position}
                </span>
                {row.tied && (
                  <small className={styles.tiedTag}>{tr("Tied")}</small>
                )}
              </td>
              <th scope="row">
                <span className={styles.playerName}>
                  {row.username}
                  {row.mine && (
                    <span className={styles.youTag}>{tr("You")}</span>
                  )}
                </span>
                {!preview && (
                  <small className={styles.leaderboardDetails}>
                    <span>
                      {tr("Correct predictions")} {row.correct}/{row.settled}
                    </span>
                    <span>
                      {tr("Exact scores")} {row.exact}
                    </span>
                  </small>
                )}
              </th>
              <td className={`${styles.numericCell} ${styles.pointsStrong}`}>
                {row.points}
              </td>
              {!preview && (
                <>
                  <td className={detailColumn}>
                    {row.correct}/{row.settled}
                  </td>
                  <td className={detailColumn}>{row.exact}</td>
                </>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
