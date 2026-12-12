"use client";

import { useMemo, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { formatTimeZoneLabel, localDateTime } from "@/lib/edition-time";
import {
  cellState,
  daySlots,
  type CellState,
} from "@/lib/player-timetable-model";
import { buildQuickDates, collectReportedDates } from "@/lib/schedule-overlap";
import type { ScheduleWorkspace } from "@/lib/schedule-reads";
import { AvailabilityDayGrid } from "./availability-day-grid";
import styles from "./player-timetable.module.css";

type Members = NonNullable<ScheduleWorkspace["timetable"]>;

function closestReportedDate(members: Members, date: string, timeZone: string) {
  const anchor = Date.parse(date);
  let closest = date;
  let distance = Infinity;
  for (const { intervals } of members) {
    for (const { start, end } of intervals) {
      const first = localDateTime(start, timeZone).slice(0, 10);
      // The end is exclusive, including when an interval ends at midnight.
      const last = localDateTime(
        new Date(Date.parse(end) - 1).toISOString(),
        timeZone,
      ).slice(0, 10);
      if (first <= date && date <= last) return date;
      const candidate = date < first ? first : last;
      const difference = Math.abs(Date.parse(candidate) - anchor);
      if (
        difference < distance ||
        (difference === distance && candidate < closest)
      ) {
        closest = candidate;
        distance = difference;
      }
    }
  }
  return closest;
}

export function ScheduleAvailabilityTable({
  members,
  actorId,
  timeZone,
  scheduledAt,
  proposedTimes = [],
  onSelectSlot,
}: {
  members: Members;
  actorId: number;
  timeZone: string;
  scheduledAt: string | null;
  proposedTimes?: readonly string[];
  onSelectSlot?: (start: string) => void;
}) {
  const tr = useAppTranslations();
  const [chosenDate, setChosenDate] = useState("");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const reports = members.some(({ intervals }) => intervals.length > 0);
  const officialDate = scheduledAt
    ? localDateTime(scheduledAt, timeZone).slice(0, 10)
    : null;
  const date = useMemo(() => {
    if (chosenDate) return chosenDate;
    const reference =
      scheduledAt ??
      members.find(({ intervals }) => intervals.length)?.intervals[0].start ??
      new Date().toISOString();
    const anchor = localDateTime(reference, timeZone);
    return reports
      ? closestReportedDate(members, anchor.slice(0, 10), timeZone)
      : anchor.slice(0, 10);
  }, [chosenDate, members, reports, scheduledAt, timeZone]);

  const reportedDateSet = useMemo(
    () => new Set(collectReportedDates(members, timeZone)),
    [members, timeZone],
  );
  const quickDates = useMemo(
    () => buildQuickDates(members, date, scheduledAt, timeZone),
    [members, date, scheduledAt, timeZone],
  );

  const slots = useMemo(() => daySlots(date, timeZone), [date, timeZone]);
  const labels: Record<CellState, string> = {
    available: tr("Available"),
    unsure: tr("Unsure"),
    unavailable: tr("Unavailable"),
    unfilled: tr("Not filled in"),
    mixed: tr("Partly filled or mixed states"),
  };

  const usedStates = useMemo(() => {
    const found = new Set<CellState>();
    for (const member of members) {
      for (const slot of slots) {
        found.add(cellState(member.intervals, slot.start, slot.end));
      }
    }
    return found;
  }, [members, slots]);

  const legend = (
    ["available", "unsure", "unavailable", "mixed"] as const
  ).filter((status) => usedStates.has(status));

  const officialSlotStart = useMemo(() => {
    if (!scheduledAt) return null;
    const targetMs = Date.parse(scheduledAt);
    if (!Number.isFinite(targetMs)) return null;
    return (
      slots.find(
        (slot) =>
          Date.parse(slot.start) <= targetMs && targetMs < Date.parse(slot.end),
      )?.start ?? null
    );
  }, [scheduledAt, slots]);

  const proposedSlotStarts = useMemo(() => {
    if (!proposedTimes.length) return [];
    const matched = new Set<string>();
    for (const value of proposedTimes) {
      const targetMs = Date.parse(value);
      if (!Number.isFinite(targetMs)) continue;
      const slot = slots.find(
        (candidate) =>
          Date.parse(candidate.start) <= targetMs &&
          targetMs < Date.parse(candidate.end),
      );
      if (slot) matched.add(slot.start);
    }
    return [...matched];
  }, [proposedTimes, slots]);

  const formatShortWeekday = (isoDate: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: "UTC",
      weekday: "short",
    }).format(new Date(`${isoDate}T12:00:00Z`));
  const formatMonthDay = (isoDate: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: "UTC",
      month: "numeric",
      day: "numeric",
    }).format(new Date(`${isoDate}T12:00:00Z`));
  const formatFullDate = (isoDate: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: "UTC",
      dateStyle: "full",
    }).format(new Date(`${isoDate}T12:00:00Z`));

  const dateTitle = formatFullDate(date);
  const weekdayLabel = formatShortWeekday(date);
  const monthDayLabel = formatMonthDay(date);
  const tzLabel = formatTimeZoneLabel(timeZone, slots[0]?.start);

  const hoverSummary = useMemo(() => {
    if (hoveredIndex === null) return null;
    const slot = slots[hoveredIndex];
    if (!slot) return null;
    let avail = 0;
    let unsure = 0;
    let unavail = 0;
    for (const member of members) {
      const state = cellState(member.intervals, slot.start, slot.end);
      if (state === "available") avail += 1;
      else if (state === "unsure") unsure += 1;
      else if (state === "unavailable") unavail += 1;
    }
    return {
      timeRange: slot.timeRange,
      avail,
      unsure,
      unavail,
    };
  }, [hoveredIndex, members, slots]);

  const showDateControls = reports || Boolean(onSelectSlot);

  return (
    <div className={styles.workspace}>
      <div className={styles.topBar}>
        <div className={`${styles.controls} schedule-availability-toolbar`}>
          {showDateControls && (
            <label className="schedule-date-picker">
              <span className="sr-only">{tr("Date")}</span>
              <input
                type="date"
                value={date}
                onChange={(event) => {
                  const value = event.target.value;
                  if (!value || /^\d{4}-\d{2}-\d{2}$/.test(value))
                    setChosenDate(value);
                }}
              />
            </label>
          )}
          {showDateControls && quickDates.length > 0 && (
            <div
              className={styles.weekDays}
              role="group"
              aria-label={tr("Date shortcuts")}
            >
              <div className={styles.weekDayScroll}>
                {quickDates.map((isoDate) => {
                  const isOfficial = isoDate === officialDate;
                  const hasReport = reportedDateSet.has(isoDate);
                  const weekday = formatShortWeekday(isoDate);
                  const monthDay = formatMonthDay(isoDate);
                  const fullDate = formatFullDate(isoDate);
                  return (
                    <button
                      key={isoDate}
                      type="button"
                      className="secondary"
                      aria-label={`${weekday} ${monthDay}, ${fullDate}`}
                      title={fullDate}
                      aria-pressed={date === isoDate}
                      onClick={() => setChosenDate(isoDate)}
                    >
                      <span>{weekday}</span>
                      <strong>{monthDay}</strong>
                      {isOfficial && (
                        <i
                          className="schedule-day-dot is-official"
                          aria-hidden="true"
                        />
                      )}
                      {!isOfficial && hasReport && (
                        <i
                          className="schedule-day-dot is-reported"
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="schedule-availability-meta">
            <span className="muted small">{tzLabel}</span>
            {onSelectSlot && (
              <span className="schedule-pick-hint">
                {tr("Click a time slot to propose it")}
              </span>
            )}
          </div>
        </div>
      </div>

      {hoverSummary && (
        <div className={styles.metaStrip}>
          <div className={styles.hoverReadout} aria-hidden="true">
            <strong>
              {weekdayLabel} {monthDayLabel} · {hoverSummary.timeRange}
            </strong>
            <span data-tone="available">
              {tr("{value0} available", { value0: hoverSummary.avail })}
            </span>
            {hoverSummary.unsure > 0 && (
              <span data-tone="unsure">
                {labels.unsure} {hoverSummary.unsure}
              </span>
            )}
            {hoverSummary.unavail > 0 && (
              <span data-tone="unavailable">
                {labels.unavailable} {hoverSummary.unavail}
              </span>
            )}
          </div>
        </div>
      )}

      <AvailabilityDayGrid
        asDiv
        date={date}
        slots={slots}
        people={members}
        ownerId={actorId}
        ownLabel={tr("You")}
        timeZoneLabel={tzLabel}
        dateTitle={dateTitle}
        weekdayLabel={weekdayLabel}
        monthDayLabel={monthDayLabel}
        names={labels}
        hoveredIndex={hoveredIndex}
        onHoverIndex={setHoveredIndex}
        officialSlotStart={officialSlotStart}
        proposedSlotStarts={proposedSlotStarts}
        onSelectSlotStart={onSelectSlot}
        scrollClassName="schedule-availability-table-scroll"
        scrollAriaLabel={tr("Calendar time slots")}
        cellLabel={(_person, slot, state, repeated) => {
          const start = repeated ? `${slot.time} ${slot.offset}` : slot.time;
          return `${start} · ${labels[state]}`;
        }}
      />

      {(legend.length > 0 ||
        officialSlotStart !== null ||
        proposedSlotStarts.length > 0) && (
        <div
          className={styles.legend}
          role="group"
          aria-label={tr("Availability states")}
        >
          {legend.map((status) => (
            <span key={status} className={styles.legendItem}>
              <i data-state={status} aria-hidden="true" />
              <span>{labels[status]}</span>
            </span>
          ))}
          {officialSlotStart !== null && (
            <span className={styles.legendItem}>
              <i data-marker="official" aria-hidden="true" />
              <span>{tr("Official start")}</span>
            </span>
          )}
          {proposedSlotStarts.length > 0 && (
            <span className={styles.legendItem}>
              <i data-marker="proposed" aria-hidden="true" />
              <span>{tr("Proposed start")}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
}
