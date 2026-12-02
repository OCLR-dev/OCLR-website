"use client";

import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import { modColors } from "@/lib/mod-colors";
import type {
  PlayerRelationshipRow,
  summarizePlayerRelationships,
} from "@/lib/player-relationships-model";
import { Avatar } from "./avatar";
import { InfoHint } from "./info-hint";
import appearanceStyles from "./player-mappool-appearances.module.css";
import styles from "./player-relationships.module.css";

type Relationships = ReturnType<typeof summarizePlayerRelationships>;

function RelationshipList({
  id,
  title,
  rows,
  color,
  result = null,
  edition,
}: {
  id: string;
  title: string;
  rows: PlayerRelationshipRow[];
  color: string;
  result?: "dominate" | "dominatedBy" | null;
  edition: string | null;
}) {
  const tr = useAppTranslations();
  const displayed = rows.slice(0, 5);
  const barValue = (row: PlayerRelationshipRow) =>
    result === "dominate"
      ? row.wins + row.wins - row.losses
      : result === "dominatedBy"
        ? row.losses + row.losses - row.wins
        : row.times;
  const maximum = Math.max(result ? 5 : 3, ...displayed.map(barValue));

  return (
    <section className={appearanceStyles.section} aria-labelledby={id}>
      <h3 className={appearanceStyles.sectionTitle} id={id}>
        {title}
      </h3>
      {displayed.length ? (
        <ol className={`${appearanceStyles.list} ${styles.list}`}>
          {displayed.map((player) => (
            <li key={player.osuId}>
              <Link
                prefetch={false}
                className={styles.row}
                href={`/players/${player.osuId}${edition ? `?edition=${edition}` : ""}`}
              >
                <Avatar osuId={player.osuId} username={player.username} />
                <div className={styles.content}>
                  <div className={appearanceStyles.head}>
                    <span className={styles.name}>{player.username}</span>
                    <span
                      className={`${appearanceStyles.value} ${styles.value}`}
                    >
                      {result ? (
                        <>
                          <span title={tr("Wins")}>
                            {player.wins}
                            <span className={appearanceStyles.unit}>
                              {" "}
                              {tr("W")}
                            </span>
                          </span>
                          <span className={appearanceStyles.unit}>
                            {tr.locale.startsWith("zh") ? "，" : ", "}
                          </span>
                          <span title={tr("Losses")}>
                            {player.losses}
                            <span className={appearanceStyles.unit}>
                              {" "}
                              {tr("L")}
                            </span>
                          </span>
                        </>
                      ) : (
                        <>
                          {player.times}
                          <span className={appearanceStyles.unit}>
                            {" "}
                            {tr("times")}
                          </span>
                        </>
                      )}
                    </span>
                  </div>
                  <div className={appearanceStyles.track} aria-hidden="true">
                    <span
                      style={{
                        width: `${(barValue(player) / maximum) * 100}%`,
                        backgroundColor: color,
                      }}
                    />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ol>
      ) : (
        <p className={appearanceStyles.empty}>
          {tr("No matching relationship records yet.")}
        </p>
      )}
    </section>
  );
}

export function PlayerRelationships({
  osuId,
  record,
  edition,
  unavailable = false,
  dominanceEnabled = false,
}: {
  osuId: string;
  record: Relationships;
  edition: string | null;
  unavailable?: boolean;
  dominanceEnabled?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <section
      className={styles.relationships}
      aria-labelledby="player-relationships"
    >
      <div className={`section-title ${styles.heading}`}>
        <h2 id="player-relationships">{tr("Relationship")}</h2>
        <InfoHint label={tr("Explanation")}>
          {tr(
            "Relationships count shared map appearances in published or approved results. Wins and losses follow the team map result. Only opponents with at least twice as many wins as losses, or losses as wins, enter the dominance lists. Each list shows up to five players.",
          )}
        </InfoHint>
        {dominanceEnabled && (
          <Link
            prefetch={false}
            href={`/dominance?id=${encodeURIComponent(osuId)}${edition ? `&edition=${encodeURIComponent(edition)}` : ""}`}
          >
            {tr("Dominance graph")} →
          </Link>
        )}
      </div>
      <div className={styles.cards}>
        <div className={`panel ${appearanceStyles.card}`}>
          <div className={appearanceStyles.columns}>
            <RelationshipList
              id="player-frequent-teammates"
              title={tr("Frequent teammates")}
              rows={record.teammates}
              color={modColors.NM.bg}
              edition={edition}
            />
            <RelationshipList
              id="player-frequent-opponents"
              title={tr("Frequent opponents")}
              rows={record.opponents}
              color={modColors.HR.bg}
              edition={edition}
            />
          </div>
        </div>
        <div className={`panel ${appearanceStyles.card}`}>
          <div className={appearanceStyles.columns}>
            <RelationshipList
              id="player-dominate-opponent"
              title={tr("Dominate opponent")}
              rows={record.dominate}
              color={modColors.HD.bg}
              result="dominate"
              edition={edition}
            />
            <RelationshipList
              id="player-dominated-by-opponent"
              title={tr("Dominated by opponent")}
              rows={record.dominatedBy}
              color={modColors.DT.bg}
              result="dominatedBy"
              edition={edition}
            />
          </div>
        </div>
      </div>
      {unavailable && (
        <p className="notice">
          {tr("Some tournament records are temporarily unavailable.")}
        </p>
      )}
    </section>
  );
}
