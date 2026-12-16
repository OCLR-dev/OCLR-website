"use client";

import { Fragment, useMemo, useState, type CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { fixedDecimal } from "@/lib/decimal-format";
import type { EventScore } from "@/lib/event-statistics";
import { gradeColors, gradeGradient, gradeInk } from "@/lib/grade-colors";
import type { StandoutGrade } from "@/lib/match-standouts-model";
import { eventGameKey, eventTeamGameKey } from "@/lib/event-statistics-model";
import { displayMods, getModInfo, slotModInfo } from "@/lib/mod-colors";
import { publicMatchHref } from "@/lib/public-url-aliases";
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
  mode = "player",
  teamFilter = "",
  matchReferences = [],
}: {
  pools: BanPickPool[];
  scores: EventScore[];
  edition?: string;
  mode?: "player" | "team";
  teamFilter?: string;
  matchReferences?: [string, string][];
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
  const scoresByBeatmap = useMemo(() => {
    const byBeatmap = new Map<number, EventScore[]>();
    if (mode === "team") {
      // Team totals need every play of the game, not one best row per player.
      for (const score of scores) {
        if (score.mapId === null) continue;
        const plays = byBeatmap.get(score.mapId);
        if (plays) plays.push(score);
        else byBeatmap.set(score.mapId, [score]);
      }
      return byBeatmap;
    }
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
  }, [scores, mode]);
  const teamGroupsByBeatmap = useMemo(() => {
    if (mode !== "team") return null;
    const byBeatmap = new Map<number, TeamScoreGroup[]>();
    for (const [mapId, plays] of scoresByBeatmap) {
      const groups = groupTeamScores(plays, teamFilter);
      if (groups.length) byBeatmap.set(mapId, groups);
    }
    return byBeatmap;
  }, [mode, scoresByBeatmap, teamFilter]);
  const hasScores = (beatmapId: number) =>
    mode === "team"
      ? Boolean(teamGroupsByBeatmap?.get(beatmapId)?.length)
      : Boolean(scoresByBeatmap.get(beatmapId)?.length);
  // A stage, round or team change can leave a slot without any public score.
  const availableSlots = new Set<string>();
  for (const pool of pools)
    for (const entry of pool.entries)
      if (hasScores(entry.beatmapId))
        availableSlots.add(slotLabel(entry.category, entry.position));
  // A stage switch can remove the chosen slot; treat it as unfiltered instead
  // of leaving every card hidden.
  const activeSlot =
    slots.includes(selectedSlot) && availableSlots.has(selectedSlot)
      ? selectedSlot
      : "";

  if (!pools.length) return null;
  return (
    <>
      <div className={styles.slotFilters} role="group" aria-label={tr("Slot")}>
        {slots.map((slot) => {
          const color = slotModInfo(slot);
          const active = activeSlot === slot;
          const unavailable = !availableSlots.has(slot);
          return (
            <button
              key={slot}
              type="button"
              className={styles.slotFilter}
              aria-pressed={active}
              disabled={unavailable}
              style={{ "--slot-mod": color.bg } as CSSProperties}
              onClick={() => setSelectedSlot(active ? "" : slot)}
            >
              {slot}
            </button>
          );
        })}
      </div>
      <div className={styles.pools}>
        {pools.map((pool) => {
          const entries = pool.entries.filter((entry) => {
            if (!hasScores(entry.beatmapId)) return false;
            return (
              !activeSlot ||
              slotLabel(entry.category, entry.position) === activeSlot
            );
          });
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
                    groups={
                      mode === "team"
                        ? (teamGroupsByBeatmap?.get(entry.beatmapId) ?? [])
                        : undefined
                    }
                    edition={edition}
                    mode={mode}
                    matchReferences={matchReferences}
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
  groups,
  edition,
  mode,
  matchReferences,
}: {
  entry: PoolEntry;
  scores: EventScore[];
  groups?: TeamScoreGroup[];
  edition?: string;
  mode: "player" | "team";
  matchReferences: [string, string][];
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
      {mode === "team" ? (
        groups?.length ? (
          <TeamScoreTable
            groups={groups}
            edition={edition}
            label={label}
            matchReferences={matchReferences}
          />
        ) : (
          <p className={styles.empty}>
            {tr("No public player scores available.")}
          </p>
        )
      ) : scores.length ? (
        <ScoreTable scores={scores} edition={edition} label={label} />
      ) : (
        <p className={styles.empty}>
          {tr("No public player scores available.")}
        </p>
      )}
    </section>
  );
}

type TeamScoreGroup = {
  key: string;
  gameKey: string;
  fixture: string;
  fixtureLabel?: string;
  fixturePosition?: number;
  roundId?: string;
  teamId: string;
  team: string;
  total: number;
  averageAccuracy: number | null;
  averageCombo: number | null;
  opponent: string | null;
  outcome: "win" | "loss" | "draw" | null;
  scores: EventScore[];
};

function average(values: (number | null)[]) {
  const known = values.flatMap((value) => (value === null ? [] : [value]));
  return known.length
    ? known.reduce((sum, value) => sum + value, 0) / known.length
    : null;
}

/** Team mods: drop NF (and no-mod), keep a shared mod, otherwise show FM. */
function teamMods(scores: EventScore[]) {
  const byPlayer = scores.map((score) => {
    const tokens = score.mods.trim() ? score.mods.trim().split(/\s+/) : [];
    return [
      ...new Set(
        displayMods(tokens)
          .map((mod) => mod.toUpperCase())
          .filter((mod) => mod !== "NM"),
      ),
    ].sort();
  });
  if (!byPlayer.length) return [];
  const common = byPlayer[0].join("+");
  if (byPlayer.every((mods) => mods.join("+") === common)) return byPlayer[0];
  return ["FM"];
}

/**
 * Keep one team group per team: the game where that team scored the most.
 * A player's individually high score from another game never pulls that game
 * into the table when the team total there is lower. The opponent and result
 * still come from every score of that game, so a team filter cannot hide them.
 */
/** Keep the separator only when both match locator parts are present. */
function matchLocator(round: string | undefined, position: number | undefined) {
  const roundPart = round?.trim();
  if (roundPart && position !== undefined) return `${roundPart} · ${position}`;
  return roundPart || (position !== undefined ? String(position) : null);
}

/** Keep only present parts of a recorded label so no separator dangles. */
function matchBadgeText(
  label: string | undefined,
  round: string | undefined,
  position: number | undefined,
) {
  const parts =
    label
      ?.split(/\s*·\s*/)
      .map((part) => part.trim())
      .filter(Boolean) ?? [];
  return parts.length ? parts.join(" · ") : matchLocator(round, position);
}

function groupTeamScores(
  scores: EventScore[],
  teamFilter = "",
): TeamScoreGroup[] {
  const games = new Map<string, EventScore[]>();
  for (const score of scores) {
    const key = eventTeamGameKey(score);
    const plays = games.get(key);
    if (plays) plays.push(score);
    else games.set(key, [score]);
  }
  const played = [...games.entries()].map(([key, plays]) => {
    const sorted = [...plays].sort(
      (a, b) =>
        b.score - a.score ||
        a.player.localeCompare(b.player) ||
        a.osuId - b.osuId,
    );
    return {
      key,
      gameKey: eventGameKey(plays[0]),
      fixture: plays[0].fixture,
      fixtureLabel: plays[0].fixtureLabel,
      fixturePosition: plays[0].fixturePosition,
      roundId: plays[0].roundId,
      teamId: plays[0].teamId,
      team: plays.map((score) => score.team).sort()[0],
      total: plays.reduce((sum, score) => sum + score.score, 0),
      averageAccuracy: average(plays.map((score) => score.accuracy)),
      averageCombo: average(plays.map((score) => score.combo)),
      scores: sorted,
    };
  });
  const bestByTeam = new Map<string, (typeof played)[number]>();
  for (const group of played) {
    const previous = bestByTeam.get(group.teamId);
    if (
      !previous ||
      group.total > previous.total ||
      (group.total === previous.total &&
        group.key.localeCompare(previous.key) < 0)
    )
      bestByTeam.set(group.teamId, group);
  }
  return [...bestByTeam.values()]
    .filter((group) => !teamFilter || group.teamId === teamFilter)
    .map((group) => {
      const opponent =
        played
          .filter(
            (other) =>
              other.gameKey === group.gameKey && other.teamId !== group.teamId,
          )
          .sort((a, b) => b.total - a.total)[0] ?? null;
      return {
        ...group,
        opponent: opponent?.team ?? null,
        outcome: opponent
          ? group.total > opponent.total
            ? ("win" as const)
            : group.total < opponent.total
              ? ("loss" as const)
              : ("draw" as const)
          : null,
      };
    })
    .sort(
      (a, b) =>
        b.total - a.total ||
        a.team.localeCompare(b.team) ||
        a.key.localeCompare(b.key),
    );
}

function ScoreTableHead({
  withMultiplier,
  mode,
}: {
  withMultiplier: boolean;
  mode: "player" | "team";
}) {
  const tr = useAppTranslations();
  return (
    <thead>
      <tr>
        <th scope="col" className={styles.rankCol}>
          #
        </th>
        <th scope="col">{mode === "team" ? tr("Team") : tr("Player")}</th>
        <th scope="col">{tr("Score")}</th>
        {withMultiplier && (
          <>
            <th scope="col">{tr("Raw MP score")}</th>
            <th scope="col">{tr("Score multiplier")}</th>
          </>
        )}
        <th scope="col">{tr("Accuracy")}</th>
        <th scope="col">{tr("Combo")}</th>
        {mode === "team" && <th scope="col">{tr("Opponent")}</th>}
        <th scope="col">
          <span className={styles.hitBreakdown}>
            {hitJudgements.map(({ key, label, colors }, index) => (
              <Fragment key={key}>
                {index > 0 && (
                  <span className={styles.hitSeparator} aria-hidden="true">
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
        <th scope="col">{mode === "team" ? tr("Result") : tr("Grade")}</th>
      </tr>
    </thead>
  );
}

function ScoreRow({
  score,
  rank,
  edition,
  withMultiplier,
  inTeam = false,
}: {
  score: EventScore;
  rank: number;
  edition?: string;
  withMultiplier: boolean;
  inTeam?: boolean;
}) {
  const tr = useAppTranslations();
  const grade =
    score.grade && gradeNames.has(score.grade)
      ? (score.grade as StandoutGrade)
      : null;
  const accent = grade ? gradeColors[grade][0] : null;
  const mods = displayMods(
    score.mods.trim() ? score.mods.trim().split(/\s+/) : ["NM"],
  );
  return (
    <tr
      className={inTeam ? styles.teamMemberRow : undefined}
      style={
        accent
          ? ({
              "--player-accent": accent,
            } as CSSProperties)
          : undefined
      }
    >
      <td
        className={`${styles.rankCol}${inTeam ? ` ${styles.teamMemberRail}` : ""}`}
      >
        {!inTeam && (
          <span
            className={styles.rankChip}
            data-medal={rank <= 3 ? String(rank) : undefined}
          >
            {rank}
          </span>
        )}
      </td>
      <th
        scope="row"
        className={`${styles.playerCell}${inTeam ? ` ${styles.teamMemberCell}` : ""}`}
      >
        <span className={styles.player}>
          <Avatar osuId={score.osuId} username={score.player} />
          <span className={styles.playerIdentity}>
            {edition ? (
              <Link href={`/players/${score.osuId}?edition=${edition}`}>
                {score.player}
              </Link>
            ) : (
              <span className={styles.playerNameText}>{score.player}</span>
            )}
            {!inTeam && <span className={styles.playerTeamSub}>{score.team}</span>}
          </span>
        </span>
      </th>
      <td data-clean={score.hits?.miss === 0 ? "true" : undefined}>
        {score.score.toLocaleString(tr.locale)}
      </td>
      {withMultiplier && (
        <>
          <td>{(score.rawScore ?? score.score).toLocaleString(tr.locale)}</td>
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
      {inTeam && <td />}
      <td>
        <span className={styles.hitBreakdown}>
          {hitJudgements.map(({ key, colors }, hitIndex) => {
            const value = score.hits?.[key] ?? null;
            return (
              <Fragment key={key}>
                {hitIndex > 0 && (
                  <span className={styles.hitSeparator} aria-hidden="true">
                    -
                  </span>
                )}
                <span
                  className={styles.hitCount}
                  data-zero={value === 0 ? "true" : undefined}
                  data-missing={value === null ? "true" : undefined}
                  title={value === null ? tr("Not recorded") : undefined}
                  aria-label={value === null ? tr("Not recorded") : undefined}
                  style={
                    value === null || value === 0
                      ? undefined
                      : { color: hitColor(colors) }
                  }
                >
                  {value === null ? "?" : value.toLocaleString(tr.locale)}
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
          <ScoreTableHead withMultiplier={withMultiplier} mode="player" />
          <tbody>
            {scores.map((score, index) => (
              <ScoreRow
                key={`${score.osuId}:${score.game}`}
                score={score}
                rank={index + 1}
                edition={edition}
                withMultiplier={withMultiplier}
              />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TeamScoreTable({
  groups,
  edition,
  label,
  matchReferences,
}: {
  groups: TeamScoreGroup[];
  edition?: string;
  label: string;
  matchReferences: [string, string][];
}) {
  const tr = useAppTranslations();
  const referencesById = new Map(matchReferences);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(
    () => new Set(groups.slice(0, 3).map((g) => g.key)),
  );
  const withMultiplier = groups.some((group) =>
    group.scores.some((score) => (score.scoreMultiplier ?? 1) !== 1),
  );
  const allExpanded =
    groups.length > 0 && groups.every((group) => expandedKeys.has(group.key));
  const toggleGroup = (key: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };
  const toggleAll = () => {
    if (allExpanded) setExpandedKeys(new Set());
    else setExpandedKeys(new Set(groups.map((g) => g.key)));
  };
  const hitTotal = (
    group: TeamScoreGroup,
    key: (typeof hitJudgements)[number]["key"],
  ) => {
    const values = group.scores.map((score) => score.hits?.[key] ?? null);
    return values.some((value) => value === null)
      ? null
      : values.reduce<number>((sum, value) => sum + (value ?? 0), 0);
  };
  return (
    <div className={styles.tableContainer}>
      {groups.length > 1 && (
        <div className={styles.teamTableBar}>
          <span className={styles.teamTableMeta}>
            {tr("{value0} teams", { value0: groups.length })}
          </span>
          <button
            type="button"
            className={styles.teamToggleAllBtn}
            onClick={toggleAll}
          >
            {allExpanded ? tr("Collapse all rosters") : tr("Expand all rosters")}
          </button>
        </div>
      )}
      <div
        className="table-scroll"
        role="region"
        tabIndex={0}
        aria-label={`${label} · ${tr("Team scores; scroll horizontally")}`}
      >
        <table className="event-table">
          <ScoreTableHead withMultiplier={withMultiplier} mode="team" />
          {groups.map((group, groupIndex) => {
            const mods = teamMods(group.scores);
            const matchBadge = matchBadgeText(
              group.fixtureLabel,
              group.roundId,
              group.fixturePosition,
            );
            const isOpen = expandedKeys.has(group.key);
            const rank = groupIndex + 1;
            return (
              <tbody key={group.key} className={styles.teamGroup}>
                <tr className={styles.teamGroupRow}>
                  <td className={styles.rankCol}>
                    <span
                      className={styles.rankChip}
                      data-medal={rank <= 3 ? String(rank) : undefined}
                    >
                      {rank}
                    </span>
                  </td>
                  <th scope="rowgroup" className={styles.teamGroupHeader}>
                    <span className={styles.teamGroupIdentity}>
                      <button
                        type="button"
                        className={styles.teamExpandBtn}
                        aria-expanded={isOpen}
                        onClick={() => toggleGroup(group.key)}
                      >
                        <span className={styles.teamChevron} aria-hidden="true">
                          {isOpen ? "▾" : "▸"}
                        </span>
                        <span className={styles.teamGroupName}>
                          {group.team}
                        </span>
                      </button>
                    </span>
                  </th>
                  <td className={styles.teamGroupTotal}>
                    {group.total.toLocaleString(tr.locale)}
                  </td>
                  {withMultiplier && (
                    <>
                      <td />
                      <td />
                    </>
                  )}
                  <td>
                    <span className="sr-only">{tr("Average accuracy")}: </span>
                    {group.averageAccuracy === null
                      ? "—"
                      : `${fixedDecimal(group.averageAccuracy * 100)}%`}
                  </td>
                  <td>
                    <span className="sr-only">{tr("Average combo")}: </span>
                    {group.averageCombo === null
                      ? "—"
                      : Math.floor(group.averageCombo).toLocaleString(
                          tr.locale,
                        )}
                  </td>
                  <td className={styles.teamGroupOpponent}>
                    <span className={styles.teamGroupOpponentInner}>
                      {edition && matchBadge && (
                        <Link
                          className={styles.teamGroupMatch}
                          href={publicMatchHref(
                            edition,
                            referencesById.get(group.fixture) ?? group.fixture,
                          )}
                          title={
                            matchLocator(
                              group.roundId,
                              group.fixturePosition,
                            ) ?? undefined
                          }
                        >
                          {matchBadge}
                        </Link>
                      )}
                      <span
                        className={styles.teamGroupOpponentText}
                        title={tr("Opponent: {team}", {
                          team: group.opponent ?? "—",
                        })}
                      >
                        {group.opponent ? `vs ${group.opponent}` : "—"}
                      </span>
                    </span>
                  </td>
                  <td>
                    <span className={styles.hitBreakdown}>
                      {hitJudgements.map(({ key, colors }, hitIndex) => {
                        const value = hitTotal(group, key);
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
                    {mods.length > 0 && (
                      <span className={styles.modChipGroup}>
                        {mods.map((mod, modIndex) => {
                          const info = getModInfo(mod === "FM" ? "NF" : mod);
                          return (
                            <span
                              key={`${mod}:${modIndex}`}
                              className={styles.modChip}
                              style={{
                                background: info.bg,
                                color: info.color,
                              }}
                              title={getModInfo(mod).name}
                            >
                              {mod}
                            </span>
                          );
                        })}
                      </span>
                    )}
                  </td>
                  <td>
                    {group.outcome && (
                      <span
                        className={styles.teamGroupStatus}
                        data-outcome={group.outcome}
                      >
                        {group.outcome === "win"
                          ? tr("Victory")
                          : group.outcome === "loss"
                            ? tr("Defeat")
                            : tr("Draw")}
                      </span>
                    )}
                  </td>
                </tr>
                {isOpen &&
                  group.scores.map((score, index) => (
                    <ScoreRow
                      key={`${score.osuId}:${score.game}`}
                      score={score}
                      rank={index + 1}
                      edition={edition}
                      withMultiplier={withMultiplier}
                      inTeam
                    />
                  ))}
              </tbody>
            );
          })}
        </table>
      </div>
    </div>
  );
}
