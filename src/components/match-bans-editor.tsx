"use client";

import { useAppTranslations } from "@/i18n/shared";
import { compareMappoolSlots, slotLabel } from "@/lib/mappool-model";
import type { MatchBan } from "@/lib/match-model";
import { modCategoryFromLabel } from "@/lib/mod-category";
import type { MatchReview } from "@/lib/result-review";
import styles from "./match-review.module.css";

function renumber(items: MatchBan[]): MatchBan[] {
  return items.map((item, index) => ({ ...item, order: index + 1 }));
}

export function MatchBansSummary({
  bans,
  teams,
}: {
  bans: readonly MatchBan[];
  teams: MatchReview["context"]["teams"];
}) {
  const tr = useAppTranslations();
  if (!bans.length) return null;
  const [home, away] = teams;
  const homeBans = bans.filter((ban) => ban.teamId === home.id);
  const awayBans = bans.filter((ban) => ban.teamId === away.id);
  const label = (ban: MatchBan) => ban.slot || ban.category;
  return (
    <p className="small muted">
      {tr("Banned beatmaps")}:{" "}
      {home.name} ({homeBans.map(label).join(", ") || tr("None")}) ·{" "}
      {away.name} ({awayBans.map(label).join(", ") || tr("None")})
    </p>
  );
}

export function MatchBansEditor({
  pool,
  teams,
  bans,
  onChange,
  playedBeatmapIds,
  disabled = false,
  heading,
  description,
}: {
  pool: MatchReview["context"]["pool"];
  teams: MatchReview["context"]["teams"];
  bans: MatchBan[];
  onChange: (next: MatchBan[]) => void;
  playedBeatmapIds: ReadonlySet<number>;
  disabled?: boolean;
  heading?: string;
  description?: string;
}) {
  const tr = useAppTranslations();
  const [home, away] = teams;
  const entries = pool ? pool.entries.toSorted(compareMappoolSlots) : [];

  function toggleBan(
    entry: NonNullable<MatchReview["context"]["pool"]>["entries"][number],
    teamId: string,
  ) {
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
  const label = (ban: MatchBan) => ban.slot || ban.category;

  return (
    <section className={styles.banEditor}>
      <div className={styles.banEditorHead}>
        <div>
          <h3>{heading ?? tr("Match banned beatmaps")}</h3>
          <p className="small muted">
            {description ??
              tr(
                "Select banned maps from the round mappool for each team. Played maps and tiebreakers are locked.",
              )}
          </p>
        </div>
        {!disabled && bans.length > 0 && (
          <button
            className="button secondary"
            type="button"
            onClick={() => onChange([])}
          >
            {tr("Clear bans")}
          </button>
        )}
      </div>

      {entries.length > 0 ? (
        <div className={styles.banPickerGrid}>
          {entries.map((entry) => {
            const slot = slotLabel(entry.category, entry.position);
            const isTb = entry.category.toUpperCase() === "TB";
            const isPlayed = playedBeatmapIds.has(entry.beatmapId);
            const existingIndex = bans.findIndex(
              (ban) => ban.beatmapId === entry.beatmapId,
            );
            const existing = existingIndex >= 0 ? bans[existingIndex] : null;
            const side =
              existing?.teamId === home.id
                ? "home"
                : existing?.teamId === away.id
                  ? "away"
                  : undefined;
            const locked = disabled || isTb || (isPlayed && !existing);
            const title =
              entry.title ??
              tr("Beatmap {value0}", { value0: entry.beatmapId });
            const status = isTb
              ? tr("Tiebreaker")
              : isPlayed && !existing
                ? tr("Played in match")
                : existing
                  ? tr("{value0} · B{value1}", {
                      value0: side === "home" ? tr("Red") : tr("Blue"),
                      value1: existing.order ?? existingIndex + 1,
                    })
                  : tr("Available");

            return (
              <div
                key={`${entry.category}-${entry.position}-${entry.beatmapId}`}
                className={styles.banPoolCard}
                data-state={
                  side
                    ? `ban-${side}`
                    : isTb || isPlayed
                      ? "locked"
                      : "available"
                }
              >
                <div className={styles.banPoolTop}>
                  <span
                    className={styles.banModBadge}
                    data-mod={modCategoryFromLabel(entry.category)}
                  >
                    {slot}
                  </span>
                  <span className={styles.banPoolStatus}>{status}</span>
                </div>
                <span className={styles.banPoolTitle} title={title}>
                  {title}
                </span>
                <div className={styles.banPoolActions}>
                  <button
                    type="button"
                    className={styles.banToggleBtn}
                    data-side="home"
                    aria-pressed={side === "home"}
                    disabled={locked}
                    onClick={() => toggleBan(entry, home.id)}
                  >
                    {tr("Red Ban")}
                  </button>
                  <button
                    type="button"
                    className={styles.banToggleBtn}
                    data-side="away"
                    aria-pressed={side === "away"}
                    disabled={locked}
                    onClick={() => toggleBan(entry, away.id)}
                  >
                    {tr("Blue Ban")}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="small muted">
          {tr("No mappool is attached to this fixture.")}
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
