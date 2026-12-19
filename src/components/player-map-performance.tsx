"use client";

import Link from "next/link";
import { useAppTranslations } from "@/i18n/shared";
import { InfoHint } from "@/components/info-hint";
import { PlayerMappoolAppearances } from "@/components/player-mappool-appearances";
import { PlayerModUsage } from "@/components/player-mod-usage";
import { PlayerRelationships } from "@/components/player-relationships";
import { PlayerPerformanceSummary } from "@/components/player-performance-summary";
import { fixedDecimal } from "@/lib/decimal-format";
import type {
  PlayerMapEdition,
  PlayerMapPerformance,
} from "@/lib/player-map-performance";
import styles from "./player-map-performance.module.css";

const share = (value: number | null) =>
  value === null ? "—" : `${fixedDecimal(value * 100)}%`;

const ratio = (value: number | null) =>
  value === null ? "—" : value.toFixed(3);

type Totals = {
  maps: number;
  averagePlacement: number | null;
  firstPlaces: number;
  averageAccuracy: number | null;
  averageEffectiveRating: number | null;
  ratedMaps: number;
};

function totals(tr: ReturnType<typeof useAppTranslations>, value: Totals) {
  return [
    { label: tr("Maps played"), value: value.maps },
    {
      label: tr("Average placement"),
      value:
        value.averagePlacement === null
          ? "—"
          : fixedDecimal(value.averagePlacement),
    },
    { label: tr("First-place maps"), value: value.firstPlaces },
    { label: tr("Average accuracy"), value: share(value.averageAccuracy) },
    {
      label: tr("Average effective rating"),
      value: ratio(value.averageEffectiveRating),
    },
    { label: tr("Rated maps"), value: value.ratedMaps },
  ];
}

export function PlayerMapPerformance({
  record: summary,
  mra,
  career,
  relationships,
}: {
  record: PlayerMapPerformance;
  mra: number | null;
  career: boolean;
  relationships?: Parameters<typeof PlayerRelationships>[0];
}) {
  const tr = useAppTranslations();
  const unavailable = summary.editions.filter((e) => e.unavailable).length;
  return (
    <section className="spaced" aria-labelledby="map-performance">
      <div className={styles.heading}>
        <h2 id="map-performance">{tr("Performance")}</h2>
        <InfoHint label={tr("Explanation")}>
          {tr(
            "Only published or approved MP map scores are counted: archived seasons use their published statistics, live seasons use reviewed results. Effective rating is the player's score divided by that map's average score; maps with an unusable average are skipped. Relative score, combo, misses, pass rate, team share and failed-score counts are intentionally omitted.",
          )}
        </InfoHint>
      </div>
      {summary.mapsPlayed ? (
        <div className={styles.summaryGrid}>
          <PlayerPerformanceSummary
            record={summary}
            mra={mra}
            career={career}
          />
        </div>
      ) : (
        <p className="notice">
          {tr("No published map scores are attributed to this player yet.")}
        </p>
      )}
      {unavailable > 0 && (
        <p className="notice">
          {tr("Some tournament records are temporarily unavailable.")}
        </p>
      )}
      {summary.mapsPlayed > 0 && (
        <section aria-labelledby="player-mods">
          <h2 className={styles.modsTitle} id="player-mods">
            {tr("Mods overview")}
          </h2>
          <div className={styles.usageGrid}>
            <PlayerModUsage record={summary} />
            <PlayerMappoolAppearances record={summary} />
          </div>
        </section>
      )}
      {relationships && <PlayerRelationships {...relationships} />}
      {summary.mapsPlayed > 0 && (
        <>
          <div className="section-title">
            <h2 id="season-record">{tr("Season record")}</h2>
          </div>
          <ul className={`panel ${styles.editions}`}>
            {summary.editions
              .filter((edition) => edition.maps.length > 0)
              .map((edition) => (
                <li className={styles.edition} key={edition.editionSlug}>
                  <div className={styles.head}>
                    <h3>
                      <Link
                        className="context-link"
                        href={`/tournaments/${edition.editionSlug}`}
                      >
                        {edition.editionName}
                      </Link>
                    </h3>
                  </div>
                  <dl className={styles.facts}>
                    {totals(tr, {
                      maps: edition.maps.length,
                      averagePlacement: edition.averagePlacement,
                      firstPlaces: edition.firstPlaces,
                      averageAccuracy: edition.averageAccuracy,
                      averageEffectiveRating: edition.averageEffectiveRating,
                      ratedMaps: edition.ratedMaps,
                    }).map((item) => (
                      <div key={item.label}>
                        <dt>{item.label}</dt>
                        <dd>{item.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {edition.maps.length > 0 && <MapTable edition={edition} />}
                </li>
              ))}
          </ul>
        </>
      )}
    </section>
  );
}

function stageLabel(tr: ReturnType<typeof useAppTranslations>, stage: string) {
  if (stage === "group") return tr("Group stage");
  if (stage === "knockout") return tr("Knockout");
  return stage || "—";
}

function MapTable({ edition }: { edition: PlayerMapEdition }) {
  const tr = useAppTranslations();
  const date = new Intl.DateTimeFormat(tr.locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return (
    <details className={styles.details}>
      <summary>
        <span className={styles.detailsSummaryTitle}>
          <span>{tr("Map details")}</span>
          <span className={styles.detailsCount}>{edition.maps.length}</span>
        </span>
      </summary>
      <div className={styles.scroll}>
        <table className={`table ${styles.mapTable}`}>
          <thead>
            <tr>
              <th>{tr("Map")}</th>
              <th>{tr("Stage")}</th>
              <th>{tr("Date")}</th>
              <th className={styles.numCol}>{tr("Rank")}</th>
              <th className={styles.numCol}>{tr("Accuracy")}</th>
              <th className={styles.numCol}>{tr("Effective rating")}</th>
            </tr>
          </thead>
          <tbody>
            {edition.maps.map((row) => (
              <tr key={`${row.fixtureId}-${row.gameId}`}>
                <td>
                  <span className={styles.mapTitleCell}>
                    <span>{row.title}</span>
                    {row.slot !== "—" && (
                      <span className={styles.slotChip}>{row.slot}</span>
                    )}
                  </span>
                </td>
                <td>
                  <span
                    className={styles.stagePill}
                    data-stage={row.stage || undefined}
                  >
                    {stageLabel(tr, row.stage)}
                  </span>
                </td>
                <td className={styles.dateCol}>
                  {row.at ? date.format(new Date(row.at)) : "—"}
                </td>
                <td
                  className={`${styles.numCol} ${styles.rankCol}`}
                  data-top={
                    row.placement === 1 || row.placement === 2 || row.placement === 3
                      ? String(row.placement)
                      : undefined
                  }
                >
                  {row.placement ?? "—"}
                </td>
                <td className={styles.numCol}>{share(row.accuracy)}</td>
                <td className={`${styles.numCol} ${styles.ratingCol}`}>
                  {ratio(row.effectiveRating)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
