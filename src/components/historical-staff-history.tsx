import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import { archiveStaffRoleTitles } from "@/lib/archive-staff-groups";
import type { HistoricalStaffHistory as StaffHistory } from "@/lib/archive-staff-history";
import styles from "./player-history.module.css";

function seasonTag(slug: string) {
  return /^s\d+$/i.test(slug) ? slug.toUpperCase() : null;
}

export function HistoricalStaffHistory({
  history,
  personal = false,
  compact = false,
}: {
  history: StaffHistory | null;
  personal?: boolean;
  compact?: boolean;
}) {
  const tr = useAppTranslations();
  const titles = archiveStaffRoleTitles(tr);
  const roleTitle = (role: string) => titles.get(role) ?? role;
  return (
    <section
      className={`section-space ${compact ? styles.compactSection : ""}`}
      id="historical-staff-history"
      aria-labelledby="historical-staff-heading"
    >
      <div
        className={`section-title ${compact ? styles.compactHeadingRow : ""}`}
      >
        <h2 id="historical-staff-heading">
          {personal
            ? tr("My historical staff record")
            : tr("Historical staff record")}
        </h2>
        {compact && history && history.length > 0 && (
          <span className={styles.countPill}>{history.length}</span>
        )}
      </div>
      {history === null ? (
        <p className="notice" role="status">
          {tr("Historical staff records are temporarily unavailable.")}
        </p>
      ) : history.length === 0 ? (
        <p className={`panel muted ${styles.empty}`}>
          {tr("No historical staff duties are recorded yet.")}
        </p>
      ) : (
        <ul
          className={`panel ${styles.history} ${compact ? styles.compactHistory : ""}`}
        >
          {history.map((record) => {
            const tag = compact ? seasonTag(record.editionSlug) : null;
            return (
              <li className={styles.staffRowItem} key={record.editionSlug}>
                <Link
                  href={`/tournaments/${record.editionSlug}/staff`}
                  className={`${styles.record} ${styles.staffRecord} ${styles.staffRecordLink} ${compact ? styles.compactRecord : ""}`}
                >
                  <h3 className={compact ? styles.seasonHeading : undefined}>
                    {tag && <span className={styles.seasonTag}>{tag}</span>}
                    <span className={styles.staffEditionName}>
                      {record.editionName}
                    </span>
                  </h3>
                  <div className={styles.staffRecordTrailing}>
                    <div className={styles.experience}>
                      {record.roles.map((role) => (
                        <span className="badge" key={role}>
                          {roleTitle(role)}
                        </span>
                      ))}
                    </div>
                    <span className={styles.staffRowArrow} aria-hidden="true">
                      →
                    </span>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
