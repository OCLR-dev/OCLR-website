"use client";

import { useState, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  dateTimeDraft,
  displayTimeZone,
  localDateTime,
} from "@/lib/edition-time";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { mappoolDisplayName } from "@/lib/mappool-label";
import {
  playoffCalendar,
  validatePlayoffCalendar,
} from "@/lib/playoff-calendar";
import type { PlayoffFormat } from "@/lib/playoff-format";
import { ConfirmMutation } from "./confirm-mutation";
import { FixtureFilterChip } from "./fixture-controls";
import controls from "./fixture-controls.module.css";
import styles from "./playoff-guide.module.css";

export type Schedule = {
  timeZone: string;
  matches: { label: string; scheduledAt: string }[];
};

type Fixture = FixtureWorkspace["fixtures"][number];

function previewTimes(
  format: PlayoffFormat,
  data: FixtureWorkspace,
  existing: Map<string, Fixture>,
  weeks: PlayoffFormat["schedules"][number],
  start: string,
  first: string,
  interval: string,
  edits: Record<string, string>,
  recalculate: boolean,
) {
  const rows: {
    label: string;
    local: string;
    saved?: string;
    locked: boolean;
    error?: string;
  }[] = [];
  const targets: {
    fixtureId: string;
    expectedVersion: number;
    scheduledAt: string;
  }[] = [];
  const times = new Map<string, string>();
  const changed = new Set<string>();
  const timeZone = data.timeZone;
  if (!start) return { rows, targets };
  try {
    const calendar = playoffCalendar(weeks, start, first, Number(interval));
    for (const [label, suggestion] of calendar) {
      const fixture = existing.get(label);
      if (existing.size && !fixture) continue;
      const locked =
        !!fixture && (fixture.status !== "scheduled" || !!fixture.result);
      const original = fixture?.scheduledAt?.toISOString();
      const saved = original && localDateTime(original, timeZone);
      const local = locked
        ? (saved ?? "")
        : (edits[label] ?? (recalculate ? suggestion : (saved ?? suggestion)));
      const [date, time] = local.split("T");
      const resolved =
        locked || (saved && local === saved)
          ? { value: original, error: "" }
          : dateTimeDraft(date, time, timeZone, null, false);
      rows.push({ label, local, saved, locked, error: resolved.error });
      if (!resolved.value || fixture?.status === "cancelled") continue;
      times.set(label, resolved.value);
      if (resolved.value !== original) {
        changed.add(label);
        if (fixture)
          targets.push({
            fixtureId: fixture.id,
            expectedVersion: fixture.version,
            scheduledAt: resolved.value,
          });
      }
    }
    if (rows.some((r) => r.error)) return { rows, targets, invalid: true };
    const included = new Set([...existing.values()].map((f) => f.id));
    const reserved = data.fixtures.flatMap((f) =>
      !included.has(f.id) && f.status !== "cancelled" && f.scheduledAt
        ? [f.scheduledAt]
        : [],
    );
    validatePlayoffCalendar(format, times, reserved, changed);
    const schedule = {
      timeZone,
      matches: [...times].map(([label, scheduledAt]) => ({
        label,
        scheduledAt,
      })),
    };
    return { rows, targets, schedule };
  } catch (error) {
    return {
      rows,
      targets,
      invalid: true,
      error:
        error instanceof Error
          ? error.message
          : "The action could not be completed.",
    };
  }
}

export function PlayoffScheduler({
  format,
  data,
  url,
  existing,
  allocate,
}: {
  format: PlayoffFormat;
  data: FixtureWorkspace;
  url: string;
  existing: Map<string, Fixture>;
  allocate: (schedule?: Schedule, invalid?: boolean) => ReactNode;
}) {
  const tr = useAppTranslations();
  const [scheduleIndex, setScheduleIndex] = useState(() =>
    Math.max(
      0,
      format.schedules.findIndex((weeks) => weeks.length === data.playoffWeeks),
    ),
  );
  const [start, setStart] = useState("");
  const [first, setFirst] = useState("19:00");
  const [interval, setInterval] = useState("60");
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState(false);
  const [recalculate, setRecalculate] = useState(false);
  const games = new Map(format.games.map((game) => [game.label, game]));
  const order = (labels: readonly string[]) =>
    labels.map((label) => games.get(label)?.scheduleLabel ?? label).join(" → ");
  const plan = previewTimes(
    format,
    data,
    existing,
    format.schedules[scheduleIndex],
    start,
    first,
    interval,
    edits,
    recalculate,
  );
  return (
    <>
      <details open={existing.size > 0} className={styles.guide}>
        <summary>
          <span>{tr("Suggested schedule")}</span>
          {!existing.size && (
            <span className="muted small">
              {" "}
              · {tr("Automatic playoff schedule")}
            </span>
          )}
        </summary>
        <div className={styles.schedule} onChange={() => setSaved(false)}>
          <div
            className={controls.quickChips}
            role="group"
            aria-label={tr("Suggested schedule")}
          >
            {format.schedules.map((weeks, index) => (
              <FixtureFilterChip
                key={weeks.length}
                label={tr("{value0} weeks", { value0: weeks.length })}
                pressed={index === scheduleIndex}
                onClick={() => setScheduleIndex(index)}
              />
            ))}
          </div>
          <div className={styles.grid} aria-live="polite">
            {format.schedules[scheduleIndex].map(
              ([saturday, sunday], index) => {
                const pool = games.get(saturday[0])!.pool;
                return (
                  <div key={index}>
                    <div className={styles.week}>
                      <strong>{tr("Week {week}", { week: index + 1 })}</strong>
                      <span className="muted small">
                        {tr("{count} matches", {
                          count: saturday.length + sunday.length,
                        })}
                      </span>
                    </div>
                    <strong>
                      {mappoolDisplayName(tr, format.pools[pool])}
                    </strong>
                    <span>
                      <span className="muted small">{tr("Saturday")} · </span>
                      {order(saturday)}
                    </span>
                    <span>
                      <span className="muted small">{tr("Sunday")} · </span>
                      {order(sunday)}
                    </span>
                  </div>
                );
              },
            )}
          </div>

          <div className={styles.grid}>
            <label className="field">
              <span>{tr("Start date")}</span>
              <input
                type="date"
                value={start}
                onChange={(e) => {
                  setStart(e.target.value);
                  if (!e.target.value) setEdits({});
                }}
              />
            </label>
            <label className="field">
              <span>{tr("Daily start time")}</span>
              <input
                type="time"
                value={first}
                onChange={(e) => setFirst(e.target.value)}
              />
            </label>
            <label className="field">
              <span>{tr("Interval (minutes)")}</span>
              <input
                type="number"
                min={1}
                step={1}
                value={interval}
                onChange={(e) => setInterval(e.target.value)}
              />
            </label>
          </div>
          <p className="muted small">
            {displayTimeZone(data.timeZone)} ·{" "}
            {tr(
              "The first weekend starts on or after the selected date. Manual adjustments take priority.",
            )}
          </p>
          {Array.from(existing.values()).some(
            (f) => f.scheduledAt && f.status === "scheduled" && !f.result,
          ) && (
            <label className={styles.recalculate}>
              <input
                type="checkbox"
                checked={recalculate}
                onChange={(e) => setRecalculate(e.target.checked)}
              />
              {tr("Recalculate saved start times for upcoming matches")}
            </label>
          )}
          {plan.rows.length > 0 && (
            <>
              <div className={styles.previewHead}>
                <strong>{tr("Schedule preview")}</strong>
                {Object.keys(edits).length > 0 && (
                  <button
                    className="secondary"
                    type="button"
                    onClick={() => setEdits({})}
                  >
                    {tr("Reset manual edits")}
                  </button>
                )}
              </div>
              <div className={styles.matches}>
                {plan.rows.map(({ label, local, locked, error, saved }) => (
                  <label key={label} className={`field ${styles.matchCard}`}>
                    <span className={styles.matchCardHead}>
                      <span>
                        <strong>
                          {games.get(label)?.scheduleLabel ?? label}
                        </strong>{" "}
                        ·{" "}
                        {mappoolDisplayName(
                          tr,
                          format.pools[games.get(label)!.pool],
                        )}
                      </span>
                      {locked ? (
                        <span className={styles.slotPill}>{tr("Locked")}</span>
                      ) : saved ? (
                        <span className={styles.slotPill} data-tone="ok">
                          {tr("Saved")}
                        </span>
                      ) : null}
                    </span>
                    <input
                      aria-label={label}
                      type="datetime-local"
                      disabled={locked}
                      value={local}
                      aria-invalid={!!error}
                      onChange={(e) =>
                        setEdits({ ...edits, [label]: e.target.value })
                      }
                    />
                    {error && <small className="error-text">{tr(error)}</small>}
                    {saved && (
                      <small className={`muted ${styles.savedTime}`}>
                        {saved.replace("T", " ")}
                      </small>
                    )}
                  </label>
                ))}
              </div>
            </>
          )}
          {plan.error && (
            <p role="alert" className="error-text">
              {tr(plan.error)}
            </p>
          )}
          {existing.size > 0 && start && (
            <div className={styles.schedFooter}>
              <ConfirmMutation
                className="primary"
                url={url}
                title={tr("Save schedule")}
                label={tr("Save schedule")}
                description={tr(
                  "Update start times for {count} matches. Published changes will be visible immediately.",
                  { count: plan.targets.length },
                )}
                disabled={plan.invalid || !plan.targets.length}
                payload={{
                  action: "schedule_knockout",
                  timeZone: data.timeZone,
                  targets: plan.targets,
                  confirmed: true,
                }}
                onSuccess={() => {
                  setStart("");
                  setEdits({});
                  setRecalculate(false);
                  setSaved(true);
                }}
              />
            </div>
          )}
          {saved && <p role="status">{tr("Saved")}</p>}
        </div>
      </details>
      {!existing.size && allocate(plan.schedule, plan.invalid)}
    </>
  );
}
