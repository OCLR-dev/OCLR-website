"use client";

import { Fragment, useMemo, useState, type CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { fixedDecimal } from "@/lib/decimal-format";
import type { EventScore } from "@/lib/event-statistics";
import { gradeColors, gradeGradient, gradeInk } from "@/lib/grade-colors";
import type { StandoutGrade } from "@/lib/match-standouts-model";
import { getModInfo, slotModInfo } from "@/lib/mod-colors";
import { slotLabel } from "@/lib/mappool-model";
import { RATING_COLORS } from "@/lib/rating-colors";
import { Avatar } from "./avatar";
import { MapCardBand } from "./map-card-band";
import Link from "./pending-link";
import type { BanPickPool } from "./statistics-ban-pick";
import styles from "./statistics-map-cards.module.css";

type PoolEntry = BanPickPool["entries"][number];

const hitJudgements = [
  { key: "great", label: "300", colors: RATING_COLORS.blue },
  { key: "ok", label: "100", colors: RATING_COLORS.green },
  { key: "meh", label: "50", colors: RATING_COLORS.yellow },
  { key: "miss", label: "MISS", colors: RATING_COLORS.red },
] as const;
const hitColor = ([from, to]: readonly [string, string]) =>
  `light-dark(color-mix(in srgb, ${from} 52%, #000), color-mix(in srgb, ${to} 60%, #fff))`;
const gradeNames = new Set<string>([
  "SSH",
  "SS",
  "SH",
  "S",
  "A",
  "B",
  "C",
  "D",
  "F",
]);

/**
 * One card per published pool beatmap. The card keeps the match-detail
 * beatmap header, then lists each player's best counted public score on that
 * beatmap in descending score order without the lobby-side controls.
 */
export function StatisticsMapCards({
  pools,
  scores,
  edition,
}: {
  pools: BanPickPool[];
  scores: EventScore[];
  edition?: string;
}) {
  const tr = useAppTranslations();
  const [selectedSlot, setSelectedSlot] = useState("");
  const slots = useMemo(() => {
    const seen = new Set<string>();
    return pools.flatMap((pool) =>
      pool.entries.flatMap((entry) => {
        const slot = slotLabel(entry.category, entry.position);
        if (seen.has(slot)) return [];
        seen.add(slot);
        return [slot];
      }),
    );
  }, [pools]);
  // A stage switch can remove the chosen slot; treat it as unfiltered instead
  // of leaving every card hidden.
  const activeSlot = slots.includes(selectedSlot) ? selectedSlot : "";
  const scoresByBeatmap = useMemo(() => {
    const byBeatmap = new Map<number, EventScore[]>();
    const bestByPlayer = new Map<number, Map<number, EventScore>>();
    for (const score of scores) {
      if (score.mapId === null) continue;
      let players = bestByPlayer.get(score.mapId);
      if (!players) {
        players = new Map<number, EventScore>();
        bestByPlayer.set(score.mapId, players);
      }
      const best = players.get(score.osuId);
      if (!best || score.score > best.score) players.set(score.osuId, score);
    }
    for (const [mapId, players] of bestByPlayer) {
      byBeatmap.set(
        mapId,
        [...players.values()].sort(
          (a, b) =>
            b.score - a.score ||
            a.player.localeCompare(b.player) ||
            a.osuId - b.osuId,
        ),
      );
    }
    return byBeatmap;
  }, [scores]);

  if (!pools.length) return null;
  return (
    <>
      <div
        className={styles.slotFilters}
        role="group"
        aria-label={tr("Slot")}
      >
        {slots.map((slot) => {
          const color = slotModInfo(slot);
          const active = activeSlot === slot;
          return (
            <button
              key={slot}
              type="button"
              className={styles.slotFilter}
              aria-pressed={active}
              style={{ background: color.bg, color: color.color }}
              onClick={() => setSelectedSlot(active ? "" : slot)}
            >
              {slot}
            </button>
          );
        })}
      </div>
      <div className={styles.pools}>
        {pools.map((pool) => {
          const entries = activeSlot
            ? pool.entries.filter(
                (entry) =>
                  slotLabel(entry.category, entry.position) === activeSlot,
              )
            : pool.entries;
          if (!entries.length) return null;
          return (
            <section
              className={styles.pool}
              key={pool.id}
              aria-label={pool.name}
            >
              <div className={styles.cards}>
                {entries.map((entry) => (
                  <StatisticsMapCard
                    key={entry.id}
                    entry={entry}
                    scores={scoresByBeatmap.get(entry.beatmapId) ?? []}
                    edition={edition}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}

function StatisticsMapCard({
  entry,
  scores,
  edition,
}: {
  entry: PoolEntry;
  scores: EventScore[];
  edition?: string;
}) {
  const tr = useAppTranslations();
  const { metadata } = entry;
  const slot = slotLabel(entry.category, entry.position);
  const label = `${slot} · ${metadata.title}`;
  return (
    <section className={styles.statisticsMapCard} aria-label={label}>
      <MapCardBand
        id={`statistics-map-${entry.poolId}-${entry.id}`}
        dataCategory={entry.category}
        slot={slot}
        title={metadata.title}
        artist={metadata.artist}
        difficulty={metadata.difficulty}
        mapper={metadata.mapper}
        beatmapId={entry.beatmapId}
        setId={metadata.setId}
        downloadMirror={entry.downloadMirror}
        stars={metadata.stars}
        bpm={metadata.bpm}
        durationSeconds={metadata.duration}
        cs={metadata.cs}
        ar={metadata.ar}
        od={metadata.od}
        headingLevel={4}
        openLabel={tr("osu! beatmap")}
        showMode={false}
        showStats={false}
      />
      {scores.length ? (
        <ScoreTable
          scores={scores}
          edition={edition}
          label={label}
        />
      ) : (
        <p className={styles.empty}>
          {tr("No public player scores available.")}
        </p>
      )}
    </section>
  );
}

function ScoreTable({
  scores,
  edition,
  label,
}: {
  scores: EventScore[];
  edition?: string;
  label: string;
}) {
  const tr = useAppTranslations();
  const withMultiplier = scores.some(
    (score) => (score.scoreMultiplier ?? 1) !== 1,
  );
  return (
    <div className={styles.tableContainer}>
      <div
        className="table-scroll"
        role="region"
        tabIndex={0}
        aria-label={`${label} · ${tr("Player scores; scroll horizontally")}`}
      >
        <table className="event-table">
          <thead>
            <tr>
              <th scope="col">{tr("Player")}</th>
              <th scope="col">{tr("Score")}</th>
              {withMultiplier && (
                <>
                  <th scope="col">{tr("Raw MP score")}</th>
                  <th scope="col">{tr("Score multiplier")}</th>
                </>
              )}
              <th scope="col">{tr("Accuracy")}</th>
              <th scope="col">{tr("Combo")}</th>
              <th scope="col">{tr("Team")}</th>
              <th scope="col">
                <span className={styles.hitBreakdown}>
                  {hitJudgements.map(({ key, label, colors }, index) => (
                    <Fragment key={key}>
                      {index > 0 && (
                        <span
                          className={styles.hitSeparator}
                          aria-hidden="true"
                        >
                          -
                        </span>
                      )}
                      <span
                        className={styles.hitCount}
                        style={
                          {
                            "--hit-color": hitColor(colors),
                          } as CSSProperties
                        }
                      >
                        {label}
                      </span>
                    </Fragment>
                  ))}
                </span>
              </th>
              <th scope="col">{tr("standout_mods")}</th>
              <th scope="col">{tr("Grade")}</th>
            </tr>
          </thead>
          <tbody>
            {scores.map((score, index) => {
              const grade =
                score.grade && gradeNames.has(score.grade)
                  ? (score.grade as StandoutGrade)
                  : null;
              const accent = grade ? gradeColors[grade][0] : null;
              const mods = score.mods.trim()
                ? score.mods.trim().split(/\s+/)
                : ["NM"];
              return (
                <tr key={`${score.osuId}:${score.game}`}>
                  <th
                    scope="row"
                    className={styles.playerCell}
                    style={
                      accent
                        ? ({
                            "--player-accent": accent,
                          } as CSSProperties)
                        : undefined
                    }
                  >
                    <span className={styles.player}>
                      <span className={styles.playerAvatar}>
                        <Avatar osuId={score.osuId} username={score.player} />
                        <span className={styles.rankBadge}>{index + 1}</span>
                      </span>
                      {edition ? (
                        <Link
                          href={`/players/${score.osuId}?edition=${edition}`}
                        >
                          {score.player}
                        </Link>
                      ) : (
                        <span>{score.player}</span>
                      )}
                    </span>
                  </th>
                  <td data-clean={score.hits?.miss === 0 ? "true" : undefined}>
                    {score.score.toLocaleString(tr.locale)}
                  </td>
                  {withMultiplier && (
                    <>
                      <td>
                        {(score.rawScore ?? score.score).toLocaleString(
                          tr.locale,
                        )}
                      </td>
                      <td>{fixedDecimal(score.scoreMultiplier ?? 1, 4)}</td>
                    </>
                  )}
                  <td>
                    {score.accuracy === null
                      ? tr("Not recorded")
                      : `${fixedDecimal(score.accuracy * 100)}%`}
                  </td>
                  <td>
                    {score.combo === null
                      ? tr("Not recorded")
                      : score.combo.toLocaleString(tr.locale)}
                  </td>
                  <td>{score.team}</td>
                  <td>
                    <span className={styles.hitBreakdown}>
                      {hitJudgements.map(({ key, colors }, hitIndex) => {
                        const value = score.hits?.[key] ?? null;
                        return (
                          <Fragment key={key}>
                            {hitIndex > 0 && (
                              <span
                                className={styles.hitSeparator}
                                aria-hidden="true"
                              >
                                -
                              </span>
                            )}
                            <span
                              className={styles.hitCount}
                              data-zero={value === 0 ? "true" : undefined}
                              data-missing={value === null ? "true" : undefined}
                              title={
                                value === null ? tr("Not recorded") : undefined
                              }
                              aria-label={
                                value === null ? tr("Not recorded") : undefined
                              }
                              style={
                                value === null || value === 0
                                  ? undefined
                                  : { color: hitColor(colors) }
                              }
                            >
                              {value === null
                                ? "?"
                                : value.toLocaleString(tr.locale)}
                            </span>
                          </Fragment>
                        );
                      })}
                    </span>
                  </td>
                  <td>
                    <span className={styles.modChipGroup}>
                      {mods.map((mod, modIndex) => {
                        const info = getModInfo(mod);
                        return (
                          <span
                            key={`${mod}:${modIndex}`}
                            className={styles.modChip}
                            style={{
                              background: info.bg,
                              color: info.color,
                            }}
                            title={info.name}
                          >
                            {mod}
                          </span>
                        );
                      })}
                    </span>
                  </td>
                  <td>
                    {grade ? (
                      <span
                        className={styles.playGrade}
                        style={{
                          backgroundImage: gradeGradient(grade),
                          color: gradeInk(grade),
                        }}
                      >
                        {grade}
                      </span>
                    ) : (
                      (score.grade ?? "—")
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
