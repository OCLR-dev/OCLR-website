"use client";
import type { CSSProperties, HTMLAttributes } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { cellState, type CellState } from "@/lib/player-timetable-model";
import type { SeasonAvailabilityInterval } from "@/lib/player-workspace-model";
import { Avatar } from "./avatar";
import styles from "./player-timetable.module.css";

export type AvailabilityPerson = {
  userId: number;
  username: string;
  intervals: SeasonAvailabilityInterval[];
};

export type AvailabilitySlot = {
  start: string;
  end: string;
  time: string;
  offset: string;
};

type PaintState = Exclude<CellState, "mixed">;

export function AvailabilityDayGrid({
  date,
  slots,
  people,
  ownerId,
  ownLabel,
  timeZoneLabel,
  dateTitle,
  weekdayLabel,
  monthDayLabel,
  names,
  hoveredIndex = null,
  onHoverIndex,
  scrollClassName,
  scrollAriaLabel,
  editable = false,
  officialSlotStart = null,
  proposedSlotStarts,
  onSelectSlotStart,
  cellLabel,
  onSlotActivate,
  sectionProps,
  asDiv = false,
}: {
  date: string;
  slots: AvailabilitySlot[];
  people: AvailabilityPerson[];
  ownerId: number;
  ownLabel: string;
  timeZoneLabel: string;
  dateTitle: string;
  weekdayLabel: string;
  monthDayLabel: string;
  names: Record<CellState, string>;
  hoveredIndex?: number | null;
  onHoverIndex?: (index: number | null) => void;
  scrollClassName?: string;
  scrollAriaLabel?: string;
  editable?: boolean;
  officialSlotStart?: string | null;
  proposedSlotStarts?: readonly string[];
  onSelectSlotStart?: (start: string) => void;
  cellLabel?: (
    person: AvailabilityPerson,
    slot: AvailabilitySlot,
    state: CellState,
    repeated: boolean,
  ) => string;
  onSlotActivate?: (slot: AvailabilitySlot, state: CellState) => void;
  sectionProps?: HTMLAttributes<HTMLElement>;
  asDiv?: boolean;
}) {
  const tr = useAppTranslations();
  const offsets = [...new Set(slots.map((slot) => slot.offset))];
  const officialMs = officialSlotStart ? Date.parse(officialSlotStart) : NaN;
  const proposedMsSet = new Set(
    (proposedSlotStarts ?? [])
      .map((value) => Date.parse(value))
      .filter(Number.isFinite),
  );
  const slotMarker = (start: string) => {
    const ms = Date.parse(start);
    const isOfficial = Number.isFinite(officialMs) && ms === officialMs;
    const isProposed = proposedMsSet.has(ms);
    return isOfficial && isProposed
      ? "both"
      : isProposed
        ? "proposed"
        : isOfficial
          ? "official"
          : undefined;
  };
  const repeatedTimes = new Set(
    slots
      .filter((slot, index) =>
        slots.some(
          (other, otherIndex) =>
            otherIndex !== index && other.time === slot.time,
        ),
      )
      .map((slot) => slot.time),
  );
  const submittedCount = people.filter(
    (person) => person.intervals.length > 0,
  ).length;
  const personRows = people.map((person) => ({
    person,
    states: slots.map((slot) =>
      cellState(person.intervals, slot.start, slot.end),
    ),
  }));
  const overlapCounts =
    people.length >= 2
      ? slots.map((_, index) =>
          personRows.reduce(
            (count, row) => count + (row.states[index] === "available" ? 1 : 0),
            0,
          ),
        )
      : [];
  const bestOverlap = overlapCounts.length ? Math.max(...overlapCounts) : 0;
  const overlapDenominator = Math.max(submittedCount, 1);

  const tableContent = (
    <div
      className={
        scrollClassName
          ? `${styles.dayScroll} ${scrollClassName}`
          : styles.dayScroll
      }
      data-day-scroll
      role={scrollAriaLabel ? "region" : undefined}
      aria-label={scrollAriaLabel}
      tabIndex={scrollAriaLabel ? 0 : undefined}
      onPointerLeave={onHoverIndex ? () => onHoverIndex(null) : undefined}
    >
      <table
        className={styles.table}
        style={
          {
            "--timetable-slots": slots.length,
          } as CSSProperties
        }
      >
        <caption className="sr-only">
          {dateTitle} · {timeZoneLabel}
        </caption>
        <colgroup>
          <col className={styles.nameCol} />
          <col span={slots.length} className={styles.slotCol} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col" className={styles.dayCorner}>
              <div className={styles.dayBadge} title={dateTitle}>
                <span className={styles.dayWeekday}>{weekdayLabel}</span>
                <span className={styles.dayDate}>{monthDayLabel}</span>
                {offsets.length > 1 && (
                  <small className={styles.dayOffset}>
                    {offsets.join(" → ")}
                  </small>
                )}
              </div>
            </th>
            {slots.map((slot, index) => {
              const isHour = slot.time.endsWith(":00");
              const hourNum = Number(slot.time.slice(0, 2));
              const repeated = repeatedTimes.has(slot.time);
              const marker = slotMarker(slot.start);
              const isProposed = marker === "proposed" || marker === "both";
              const headerLabels = (
                <>
                  {isHour ? (
                    <span className={styles.hourLabel}>{slot.time}</span>
                  ) : (
                    <span className={styles.halfHourLabel}>{slot.time}</span>
                  )}
                  {repeated && (
                    <small className={styles.dstOffset}>{slot.offset}</small>
                  )}
                </>
              );
              return (
                <th
                  key={slot.start}
                  scope="col"
                  data-start={slot.start}
                  title={
                    onSelectSlotStart
                      ? tr("Propose {value0}", {
                          value0: `${slot.time} ${slot.offset}`,
                        })
                      : `${slot.time} ${slot.offset}`
                  }
                  aria-label={
                    onSelectSlotStart
                      ? undefined
                      : `${slot.time} ${slot.offset}`
                  }
                  data-hour={isHour}
                  data-even-hour={hourNum % 2 === 0}
                  data-col-hover={hoveredIndex === index ? "true" : undefined}
                  data-marker={marker}
                  data-selectable={onSelectSlotStart ? "true" : undefined}
                >
                  {onSelectSlotStart ? (
                    <button
                      type="button"
                      className={styles.slotPickBtn}
                      data-pick-start={slot.start}
                      aria-label={tr("Propose {value0}", {
                        value0: `${slot.time} ${slot.offset}`,
                      })}
                      aria-pressed={isProposed}
                      onClick={() => onSelectSlotStart(slot.start)}
                      onPointerEnter={
                        onHoverIndex
                          ? (event) => {
                              if (event.pointerType === "mouse")
                                onHoverIndex(index);
                            }
                          : undefined
                      }
                    >
                      {headerLabels}
                    </button>
                  ) : (
                    headerLabels
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {personRows.map(({ person, states }) => {
            const isOwn = person.userId === ownerId;
            const unsubmitted = !person.intervals.length;
            return (
              <tr key={person.userId} data-own={isOwn}>
                <th scope="row">
                  <div className={styles.playerChip}>
                    <span className={styles.playerAvatar}>
                      <Avatar
                        osuId={person.userId}
                        username={person.username}
                      />
                    </span>
                    <span className={styles.playerMeta}>
                      <strong title={person.username}>{person.username}</strong>
                      {(isOwn || unsubmitted) && (
                        <small>
                          {isOwn && <span>{ownLabel}</span>}
                          {isOwn && unsubmitted && " · "}
                          {unsubmitted && <span>{tr("Not submitted")}</span>}
                        </small>
                      )}
                    </span>
                  </div>
                </th>
                {slots.map((slot, index) => {
                  const state = states[index];
                  const runStart =
                    state !== "unfilled" &&
                    (index === 0 || states[index - 1] !== state);
                  const runEnd =
                    state !== "unfilled" &&
                    (index === slots.length - 1 || states[index + 1] !== state);
                  const colHovered = hoveredIndex === index;
                  const repeated = repeatedTimes.has(slot.time);
                  const label = cellLabel
                    ? cellLabel(person, slot, state, repeated)
                    : `${person.username} · ${date} · ${slot.time} ${slot.offset} · ${names[state]}`;
                  const canEditCell = editable && isOwn;
                  const marker = slotMarker(slot.start);
                  return (
                    <td
                      key={slot.start}
                      data-state={state}
                      data-hour={slot.time.endsWith(":00")}
                      data-run-start={runStart}
                      data-run-end={runEnd}
                      data-col-hover={colHovered ? "true" : undefined}
                      data-marker={marker}
                      data-selectable={
                        !canEditCell && onSelectSlotStart ? "true" : undefined
                      }
                      title={label}
                      aria-label={canEditCell ? undefined : label}
                      onClick={
                        !canEditCell && onSelectSlotStart
                          ? () => onSelectSlotStart(slot.start)
                          : undefined
                      }
                      onPointerEnter={
                        onHoverIndex
                          ? (event) => {
                              if (event.pointerType === "mouse")
                                onHoverIndex(index);
                            }
                          : undefined
                      }
                    >
                      {canEditCell ? (
                        <button
                          type="button"
                          data-slot={index}
                          data-date={date}
                          data-start={slot.start}
                          aria-label={label}
                          aria-describedby="timetable-help"
                          tabIndex={index === 0 ? 0 : -1}
                          onClick={(event) => {
                            if (event.detail === 0)
                              onSlotActivate?.(slot, state);
                          }}
                          onKeyDown={(event) => {
                            const next =
                              event.key === "ArrowRight"
                                ? index + 1
                                : event.key === "ArrowLeft"
                                  ? index - 1
                                  : event.key === "Home"
                                    ? 0
                                    : event.key === "End"
                                      ? slots.length - 1
                                      : null;
                            if (next !== null) {
                              event.preventDefault();
                              event.currentTarget
                                .closest("tr")
                                ?.querySelector<HTMLButtonElement>(
                                  `button[data-slot="${Math.max(0, Math.min(slots.length - 1, next))}"]`,
                                )
                                ?.focus();
                            }
                          }}
                        >
                          <span className={styles.bar} aria-hidden="true" />
                        </button>
                      ) : (
                        <span className={styles.readCell} aria-hidden="true">
                          <span className={styles.bar} aria-hidden="true" />
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {people.length >= 2 && (
          <tfoot>
            <tr className={styles.overlapRow}>
              <th scope="row">
                <div className={styles.overlapMeta}>
                  <span>{tr("Team availability")}</span>
                  <small>
                    {bestOverlap}/{submittedCount}
                  </small>
                </div>
              </th>
              {slots.map((slot, index) => {
                const count = overlapCounts[index] ?? 0;
                const level =
                  submittedCount > 0 && count >= submittedCount
                    ? "full"
                    : count >= Math.ceil(overlapDenominator * 0.75) &&
                        count >= 2
                      ? "high"
                      : count >= 2
                        ? "some"
                        : "none";
                const marker = slotMarker(slot.start);
                return (
                  <td
                    key={slot.start}
                    data-overlap={level}
                    data-marker={marker}
                    data-selectable={onSelectSlotStart ? "true" : undefined}
                    title={`${slot.time} ${slot.offset} · ${tr("{value0} available", { value0: count })}`}
                    onClick={
                      onSelectSlotStart
                        ? () => onSelectSlotStart(slot.start)
                        : undefined
                    }
                    onPointerEnter={
                      onHoverIndex
                        ? (event) => {
                            if (event.pointerType === "mouse")
                              onHoverIndex(index);
                          }
                        : undefined
                    }
                  >
                    <span className={styles.overlapSeg} aria-hidden="true" />
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );

  if (asDiv) {
    return (
      <div className={styles.day} data-day={date}>
        {tableContent}
      </div>
    );
  }

  return (
    <section
      className={styles.day}
      data-day={date}
      aria-labelledby={`day-${date}`}
      {...sectionProps}
    >
      <h2 id={`day-${date}`} className="sr-only">
        {dateTitle}
      </h2>
      {tableContent}
    </section>
  );
}

export type { PaintState };
