import type { AppTranslator } from "@/i18n/translate";
import type { PickemRank } from "@/lib/pickem-types";
import { Avatar } from "./avatar";
import styles from "./pickem.module.css";

function hitPercentage(correct: number, settled: number) {
  return settled > 0 ? Math.round((correct / settled) * 100) : 0;
}

function rankMedal(position: number) {
  return position <= 3 ? position : undefined;
}

function LeaderboardAvatar({
  osuId,
  username,
  rank,
  mine,
  size = "sm",
}: {
  osuId?: number;
  username: string;
  rank?: number;
  mine?: boolean;
  size?: "xs" | "sm" | "lg";
}) {
  return (
    <span
      className={styles.leaderboardAvatar}
      data-size={size}
      data-rank={rank}
      data-mine={mine || undefined}
      aria-hidden="true"
    >
      {typeof osuId === "number" ? (
        <Avatar osuId={osuId} username={username} />
      ) : (
        <span className={styles.avatarFallback}>
          {username.replace(/^[\[\]\-_]+/, "").slice(0, 2) ||
            username.slice(0, 2)}
        </span>
      )}
    </span>
  );
}

export { LeaderboardAvatar };

export function PickemLeaderboardTable({
  rows,
  tr,
  preview = false,
  pinnedMine = null,
}: {
  rows: PickemRank[];
  tr: AppTranslator;
  preview?: boolean;
  pinnedMine?: PickemRank | null;
}) {
  if (!rows.length)
    return (
      <p className={styles.emptyNote}>{tr("No scored predictions yet.")}</p>
    );

  if (preview) {
    const showPinned = Boolean(pinnedMine && !rows.some((row) => row.mine));
    const cutoffPoints = rows[rows.length - 1]?.points ?? 0;
    const gapToTopFive = pinnedMine
      ? Math.max(0, cutoffPoints - pinnedMine.points)
      : 0;

    const renderPreviewItem = (row: PickemRank, key: string | number) => {
      const medal = rankMedal(row.position);
      const isTop = row.position === 1 && row.points > 0;
      return (
        <li
          key={key}
          className={styles.previewRow}
          data-rank={medal}
          data-mine={row.mine || undefined}
        >
          <div
            className={styles.previewRank}
            title={
              row.tied ? `${row.position} (${tr("Tied")})` : String(row.position)
            }
          >
            {medal ? (
              <span className={styles.rankBadge} data-rank={medal}>
                {row.position}
              </span>
            ) : (
              <span className={styles.rankPlain}>{row.position}</span>
            )}
            {row.tied && (
              <span
                className={styles.previewTieMark}
                aria-label={tr("Tied")}
              >
                =
              </span>
            )}
          </div>
          <LeaderboardAvatar
            osuId={row.osuId}
            username={row.username}
            rank={medal}
            mine={row.mine}
            size="xs"
          />
          <div className={styles.previewIdentity}>
            <span className={styles.previewNameLine}>
              <span className={styles.playerNameText}>{row.username}</span>
              {row.mine && <span className={styles.youTag}>{tr("You")}</span>}
            </span>
            <span className={styles.previewStats}>
              <span>
                {row.correct}/{row.settled}
              </span>
              {row.exact > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className={styles.previewExact}>
                    {tr("Exact {count}", { count: row.exact })}
                  </span>
                </>
              )}
            </span>
          </div>
          <span
            className={styles.scorePill}
            data-compact="true"
            data-positive={row.points > 0 || undefined}
            data-top={isTop || undefined}
          >
            {row.points}
          </span>
        </li>
      );
    };

    return (
      <div className={styles.previewLeaderboard}>
        <ol className={styles.previewList}>
          {rows.map((row, index) =>
            renderPreviewItem(row, row.osuId ?? `${row.username}-${index}`),
          )}
        </ol>
        {showPinned && pinnedMine && (
          <>
            <hr className={styles.previewDivider} />
            <div className={styles.previewFooterMeta}>
              <span>{tr("Your standing")}</span>
              {gapToTopFive > 0 && (
                <span>
                  {tr("{count, plural, one {# pt behind top 5} other {# pts behind top 5}}", {
                    count: gapToTopFive,
                  })}
                </span>
              )}
            </div>
            <ol className={styles.previewList}>
              {renderPreviewItem(pinnedMine, "pinned-mine")}
            </ol>
          </>
        )}
      </div>
    );
  }

  const detailColumn = `${styles.numericCell} ${styles.leaderboardDetailColumn}`;
  return (
    <div className={styles.tableWrap}>
      <table className={`${styles.table} ${styles.leaderboardTable}`}>
        <colgroup>
          <col className={styles.colRank} />
          <col className={styles.colPlayer} />
          <col className={styles.colPoints} />
          <col className={styles.colCorrect} />
          <col className={styles.colExact} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{tr("Rank")}</th>
            <th scope="col">{tr("osu! name")}</th>
            <th scope="col" className={styles.numericCell}>
              {tr("Points")}
            </th>
            <th scope="col" className={detailColumn}>
              {tr("Correct predictions")}
            </th>
            <th scope="col" className={detailColumn}>
              {tr("Exact scores")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const medal = rankMedal(row.position);
            const pct = hitPercentage(row.correct, row.settled);
            const tierBreak = index > 0 && rows[index - 1].points !== row.points;
            const isTop = row.position === 1 && row.points > 0;
            return (
              <tr
                key={row.osuId ?? `${row.username}-${index}`}
                id={row.mine ? "my-rank" : undefined}
                data-rank={medal}
                data-mine={row.mine || undefined}
                data-tier-break={tierBreak || undefined}
                tabIndex={row.mine ? -1 : undefined}
              >
                <td className={styles.rankCell}>
                  <span className={styles.rankWrap}>
                    {medal ? (
                      <span className={styles.rankBadge} data-rank={medal}>
                        {row.position}
                      </span>
                    ) : (
                      <span className={styles.rankPlain}>{row.position}</span>
                    )}
                    {row.tied && (
                      <small className={styles.tiedTag}>{tr("Tied")}</small>
                    )}
                  </span>
                </td>
                <th scope="row">
                  <div className={styles.playerCell}>
                    <LeaderboardAvatar
                      osuId={row.osuId}
                      username={row.username}
                      rank={medal}
                      mine={row.mine}
                      size="sm"
                    />
                    <div className={styles.playerMeta}>
                      <span className={styles.playerName}>
                        <span className={styles.playerNameText}>
                          {row.username}
                        </span>
                        {row.mine && (
                          <span className={styles.youTag}>{tr("You")}</span>
                        )}
                      </span>
                      <small className={styles.leaderboardDetails}>
                        <span>
                          {tr("Correct predictions")} {row.correct}/{row.settled}{" "}
                          ({pct}%)
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            row.exact > 0 ? styles.detailExactHighlight : undefined
                          }
                        >
                          {tr("Exact {count}", { count: row.exact })}
                        </span>
                      </small>
                    </div>
                  </div>
                </th>
                <td className={styles.numericCell}>
                  <span
                    className={styles.scorePill}
                    data-positive={row.points > 0 || undefined}
                    data-top={isTop || undefined}
                  >
                    {row.points}
                  </span>
                </td>
                <td className={detailColumn}>
                  <div className={styles.accuracyCell}>
                    <span className={styles.accuracyBar} aria-hidden="true">
                      <span
                        className={styles.accuracyFill}
                        data-full={
                          pct === 100 && row.settled > 0 ? "true" : undefined
                        }
                        style={{ width: `${pct}%` }}
                      />
                    </span>
                    <span
                      className={styles.accuracyRatio}
                      data-zero={row.correct === 0 || undefined}
                    >
                      {row.correct}/{row.settled}
                    </span>
                    <span className={styles.accuracyPct}>{pct}%</span>
                  </div>
                </td>
                <td className={detailColumn}>
                  {row.exact > 0 ? (
                    <span className={styles.exactPill}>{row.exact}</span>
                  ) : (
                    <span className={styles.exactZero}>0</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
