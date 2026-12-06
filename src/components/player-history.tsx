import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import type { ParticipationHistory } from "@/lib/player-history-model";
import styles from "./player-history.module.css";

function seasonTag(slug: string) {
  return /^s\d+$/i.test(slug) ? slug.toUpperCase() : null;
}

export function PlayerHistory({
  history,
  compact = false,
}: {
  history: ParticipationHistory | null;
  compact?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <section
      className={`section-space ${compact ? styles.compactSection : ""}`}
      id="participation-history"
      aria-labelledby="history-heading"
    >
      <div
        className={`section-title ${compact ? styles.compactHeadingRow : ""}`}
      >
        <h2 id="history-heading">{tr("My participation history")}</h2>
        {compact && history && history.length > 0 && (
          <span className={styles.countPill}>{history.length}</span>
        )}
      </div>
      {history === null ? (
        <p className="notice" role="status">
          {tr("Participation history is temporarily unavailable.")}{" "}
          <a href="/dashboard#participation-history" className="context-link">
            {tr("Try again")}
          </a>
        </p>
      ) : history.length === 0 ? (
        <p className={`panel muted ${styles.empty}`}>
          {tr("No historical participation is recorded yet.")}
        </p>
      ) : (
        <ul
          className={`panel ${styles.history} ${compact ? styles.compactHistory : ""}`}
        >
          {history.map((record) => {
            const tag = compact ? seasonTag(record.editionSlug) : null;
            return (
              <li
                className={`${styles.record} ${compact ? styles.compactRecord : ""}`}
                key={record.editionSlug}
              >
                <h3 className={compact ? styles.seasonHeading : undefined}>
                  {tag && <span className={styles.seasonTag}>{tag}</span>}
                  <Link
                    href={`/tournaments/${record.editionSlug}`}
                    className="context-link"
                  >
                    {record.editionName}
                  </Link>
                </h3>
                <ul className={styles.experiences}>
                  {record.experiences.map((experience) => (
                    <li
                      className={styles.experience}
                      key={JSON.stringify([
                        experience.username,
                        experience.role,
                        experience.team?.id,
                        experience.tier,
                        experience.sourceRole,
                      ])}
                    >
                      <span className={styles.name}>{experience.username}</span>
                      <span className="badge">
                        {experience.role === "captain"
                          ? "Captain"
                          : experience.role === "coach"
                            ? tr("Coach")
                            : experience.role === "free_agent"
                              ? tr("Free agent")
                              : experience.role === "player"
                                ? (experience.sourceRole ??
                                  (experience.tier != null &&
                                  experience.tier > 0
                                    ? `Tier ${experience.tier}`
                                    : tr("Player")))
                                : tr("Role not recorded")}
                      </span>
                      {experience.team ? (
                        <Link
                          className="context-link"
                          href={`/tournaments/${record.editionSlug}/teams/${experience.team.id}`}
                        >
                          {experience.team.name}
                        </Link>
                      ) : (
                        <span className="muted small">
                          {tr("Team not recorded")}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
