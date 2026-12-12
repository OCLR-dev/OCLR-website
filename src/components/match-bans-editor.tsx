"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  compareMappoolSlots,
  mappoolSlotOrder,
  slotLabel,
  type MappoolCategory,
} from "@/lib/mappool-model";
import type { MatchBan } from "@/lib/match-model";
import type { MatchReview } from "@/lib/result-review";
import { useStaffReadOnly } from "./staff-read-only";
import styles from "./match-review.module.css";

type Pool = MatchReview["context"]["pool"];
type Entry = NonNullable<Pool>["entries"][number];

function renumber(items: MatchBan[]): MatchBan[] {
  return items.map((item, index) => ({ ...item, order: index + 1 }));
}

function label(ban: MatchBan) {
  return ban.slot || ban.category;
}

export function MatchBansSummary({
  bans,
  teams,
  pool,
}: {
  bans: readonly MatchBan[];
  teams: MatchReview["context"]["teams"];
  pool?: Pool;
}) {
  const tr = useAppTranslations();
  // Historical revisions keep their recorded labels, independent of today's pool.
  if (pool === undefined) {
    if (!bans.length) return null;
    return (
      <p className="small muted">
        {tr("Banned beatmaps")}:{" "}
        {teams
          .map((team) => {
            const slots = bans
              .filter((ban) => ban.teamId === team.id)
              .map(label);
            return `${team.name} (${slots.join(", ") || tr("None")})`;
          })
          .join(" · ")}
      </p>
    );
  }
  return (
    <dl className={styles.banOverview}>
      {teams.map((team, index) => {
        const teamBans = bans.filter((ban) => ban.teamId === team.id);
        return (
          <div
            key={team.id}
            className={styles.banTeamRow}
            data-side={index === 0 ? "home" : "away"}
          >
            <dt title={team.name}>
              {index === 0 ? tr("Red team") : tr("Blue team")}
              <span className="sr-only"> {team.name}</span>
            </dt>
            {teamBans.length ? (
              teamBans.map((ban) => {
                const entry = pool?.entries.find(
                  (item) => item.beatmapId === ban.beatmapId,
                );
                const slot =
                  ban.slot ??
                  (entry?.category === ban.category
                    ? slotLabel(entry.category, entry.position)
                    : ban.category);
                const title =
                  entry?.title ||
                  tr("Beatmap {value0}", { value0: ban.beatmapId });
                return (
                  <dd key={ban.beatmapId}>
                    <a
                      href={`https://osu.ppy.sh/beatmaps/${ban.beatmapId}`}
                      target="_blank"
                      rel="noreferrer"
                      title={title}
                    >
                      <span className={styles.banSlot}>{slot}</span>
                      <span className="sr-only"> {title}</span>
                    </a>
                  </dd>
                );
              })
            ) : (
              <dd className="muted">{tr("None")}</dd>
            )}
          </div>
        );
      })}
    </dl>
  );
}

export function MatchBansEditor({
  pool,
  teams,
  bans,
  onChange,
  playedBeatmapIds,
  disabled = false,
  defaultToUnplayed = false,
  heading,
  description,
  refereeBans,
  onImportRefereeBans,
}: {
  pool: Pool;
  teams: MatchReview["context"]["teams"];
  bans: MatchBan[];
  onChange: (next: MatchBan[]) => void;
  playedBeatmapIds: ReadonlySet<number>;
  disabled?: boolean;
  defaultToUnplayed?: boolean;
  heading?: string;
  description?: string;
  refereeBans?: readonly MatchBan[];
  onImportRefereeBans?: () => void;
}) {
  const tr = useAppTranslations();
  const readOnly = useStaffReadOnly() || disabled;
  const [unplayedOnly, setUnplayedOnly] = useState(defaultToUnplayed);
  const [mod, setMod] = useState<MappoolCategory | "">("");
  const [home, away] = teams;
  const entries = pool ? pool.entries.toSorted(compareMappoolSlots) : [];

  const availableCategories = mappoolSlotOrder.filter((category) =>
    entries.some((entry) => entry.category === category),
  );
  const category = mod && availableCategories.includes(mod) ? mod : "";
  const byMod = category
    ? entries.filter((entry) => entry.category === category)
    : entries;
  const unplayed = byMod.filter(
    (entry) =>
      entry.category !== "TB" && !playedBeatmapIds.has(entry.beatmapId),
  );
  const filteredEntries = unplayedOnly ? unplayed : byMod;

  function toggleBan(entry: Entry, teamId: string) {
    const slot = slotLabel(entry.category, entry.position);
    const existing = bans.find((ban) => ban.beatmapId === entry.beatmapId);
    if (existing && existing.teamId === teamId) {
      onChange(
        renumber(bans.filter((ban) => ban.beatmapId !== entry.beatmapId)),
      );
      return;
    }
    if (existing) {
      onChange(
        renumber(
          bans.map((ban) =>
            ban.beatmapId === entry.beatmapId
              ? { ...ban, teamId, category: entry.category, slot }
              : ban,
          ),
        ),
      );
      return;
    }
    onChange(
      renumber([
        ...bans,
        {
          teamId,
          beatmapId: entry.beatmapId,
          category: entry.category,
          slot,
          order: bans.length + 1,
        },
      ]),
    );
  }

  const homeBans = bans.filter((ban) => ban.teamId === home.id);
  const awayBans = bans.filter((ban) => ban.teamId === away.id);

  const usableRefereeBans =
    refereeBans?.filter((ban) => !playedBeatmapIds.has(ban.beatmapId)) ?? [];
  const showRefereeImport =
    !readOnly && Boolean(onImportRefereeBans) && usableRefereeBans.length > 0;
  const refHomeLabels = usableRefereeBans
    .filter((ban) => ban.teamId === home.id)
    .map(label)
    .join(", ");
  const refAwayLabels = usableRefereeBans
    .filter((ban) => ban.teamId === away.id)
    .map(label)
    .join(", ");

  return (
    <section className={styles.banEditor}>
      <div className={styles.banEditorHead}>
        <h3>{heading ?? tr("Match banned beatmaps")}</h3>
        <p className="small muted">
          {description ??
            tr(
              "Select banned maps from the round mappool for each team. Played maps and tiebreakers are locked.",
            )}
        </p>
      </div>
      {showRefereeImport && bans.length === 0 && (
        <div className={styles.refBanBanner} role="status">
          {tr(
            "Referee session recorded {value0} banned maps ({value1} / {value2}). Use the import button to pre-fill them.",
            {
              value0: usableRefereeBans.length,
              value1: refHomeLabels || tr("None"),
              value2: refAwayLabels || tr("None"),
            },
          )}
        </div>
      )}
      <div className={styles.banToolbar}>
        {!!entries.length && (
          <div
            className={styles.banFilters}
            role="group"
            aria-label={tr("Filter pool maps")}
          >
            <div className={styles.banScope}>
              <button
                type="button"
                data-ban-filter="unplayed"
                aria-pressed={unplayedOnly}
                onClick={() => setUnplayedOnly(true)}
              >
                {tr("Unplayed only ({value0})", { value0: unplayed.length })}
              </button>
              <button
                type="button"
                aria-pressed={!unplayedOnly}
                onClick={() => setUnplayedOnly(false)}
              >
                {tr("All ({value0})", { value0: byMod.length })}
              </button>
            </div>
            {availableCategories.length > 1 && (
              <select
                aria-label={tr("Mod category")}
                value={category}
                onChange={(event) =>
                  setMod(event.target.value as MappoolCategory | "")
                }
              >
                <option value="">{tr("All mods")}</option>
                {availableCategories.map((mod) => (
                  <option key={mod} value={mod}>
                    {mod} ({entries.filter((e) => e.category === mod).length})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
        {showRefereeImport && (
          <button
            className={styles.banTextAction}
            type="button"
            onClick={onImportRefereeBans}
          >
            {tr("Import referee bans ({value0})", {
              value0: usableRefereeBans.length,
            })}
          </button>
        )}
        {!readOnly && bans.length > 0 && (
          <button
            className={styles.banTextAction}
            type="button"
            onClick={() => onChange([])}
          >
            {tr("Clear bans")}
          </button>
        )}
      </div>
      {filteredEntries.length > 0 ? (
        <ul className={styles.banRows}>
          {filteredEntries.map((entry) => {
            const slot = slotLabel(entry.category, entry.position);
            const locked =
              entry.category === "TB" || playedBeatmapIds.has(entry.beatmapId);
            const existingIndex = bans.findIndex(
              (ban) => ban.beatmapId === entry.beatmapId,
            );
            const existing = bans[existingIndex];
            const title =
              entry.title ||
              tr("Beatmap {value0}", { value0: entry.beatmapId });
            return (
              <li key={slot}>
                <span className={styles.banSlot}>{slot}</span>
                <div className={styles.banSong}>
                  <strong>{title}</strong>
                  {entry.difficulty && <span>{entry.difficulty}</span>}
                </div>
                {locked ? (
                  <span className={styles.banLocked}>
                    {entry.category === "TB"
                      ? tr("Tiebreaker")
                      : tr("Played in match")}
                  </span>
                ) : (
                  <div className={styles.banPoolActions}>
                    {teams.map((team, index) => {
                      const selected = existing?.teamId === team.id;
                      const action =
                        index === 0 ? tr("Red Ban") : tr("Blue Ban");
                      return (
                        <button
                          key={team.id}
                          type="button"
                          data-side={index === 0 ? "home" : "away"}
                          aria-label={`${slot} · ${team.name} · ${action}`}
                          aria-pressed={selected}
                          disabled={readOnly}
                          onClick={() => toggleBan(entry, team.id)}
                        >
                          {selected ? (
                            <>
                              <span aria-hidden="true">✓</span>
                              {tr("{value0} · B{value1}", {
                                value0: team.name,
                                value1: existing.order ?? existingIndex + 1,
                              })}
                            </>
                          ) : (
                            team.name
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="small muted" role="status">
          {pool
            ? tr("No beatmaps match these filters.")
            : tr("No mappool is attached to this fixture.")}
        </p>
      )}

      <div className={styles.banSummaryBar}>
        <span>
          <strong data-side="home">{home.name}</strong>:{" "}
          {homeBans.map(label).join(", ") || tr("None")}
        </span>
        <span>
          <strong data-side="away">{away.name}</strong>:{" "}
          {awayBans.map(label).join(", ") || tr("None")}
        </span>
      </div>
    </section>
  );
}
