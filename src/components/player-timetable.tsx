"use client";
import {
  type CSSProperties,
  type PointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { TimetableWorkspace } from "@/lib/player-workspace";
import { availabilityWrite } from "@/lib/player-workspace-contracts";
import {
  normalizeSeasonAvailability,
  seasonAvailabilitySchema,
  seasonIntervalLimit,
  type SeasonAvailabilityInterval,
} from "@/lib/player-workspace-model";
import {
  displayTimeZone,
  localDateTime,
  zonedInstants,
} from "@/lib/edition-time";
import {
  cellState,
  daySlots,
  nextCellState,
  paintAvailability,
  shiftDate,
  timetableScrollInstant,
  weekStart,
  selectableTimetableDate,
  type CellState,
} from "@/lib/player-timetable-model";
import { Avatar } from "./avatar";
import { useUnsavedWorkspace, useWorkspaceSave } from "./player-workspace-save";
import styles from "./player-timetable.module.css";
import { SheetIcon } from "./sheet-icon";

const subscribe = () => () => {};
const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
type PaintState = Exclude<CellState, "mixed">;
type Drag = {
  pointer: number;
  date: string;
  first: string;
  last: string;
  moved: boolean;
  base: SeasonAvailabilityInterval[];
  status: PaintState;
};

export function PlayerTimetable({
  slug,
  data,
}: {
  slug: string;
  data: TimetableWorkspace;
}) {
  const tr = useAppTranslations();
  const deviceZone = useSyncExternalStore(
    subscribe,
    localZone,
    () => data.timeZone,
  );
  const [utc, setUtc] = useState(false);
  const [weekView, setWeekView] = useState(true);
  const [brush, setBrush] = useState<PaintState | null>(null);
  const [hovered, setHovered] = useState<{
    date: string;
    index: number;
  } | null>(null);
  const timeZone = utc ? "UTC" : deviceZone;
  const [anchor, setAnchor] = useState(
    () =>
      data.intervals[0]?.start ??
      data.teamAvailability.flatMap((p) => p.intervals)[0]?.start ??
      new Date().toISOString(),
  );
  const [intervals, setIntervals] = useState(() =>
    normalizeSeasonAvailability(data.intervals),
  );
  const [saved, setSaved] = useState(intervals);
  const [version, setVersion] = useState(data.version);
  const [history, setHistory] = useState<SeasonAvailabilityInterval[][]>([]);
  const [validation, setValidation] = useState("");
  const drag = useRef<Drag | null>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const weekDaysRef = useRef<HTMLDivElement>(null);
  const { save, busy, message, failed, unconfirmed } = useWorkspaceSave(
    availabilityWrite,
    slug,
  );
  const dirty =
    Boolean(unconfirmed) || JSON.stringify(intervals) !== JSON.stringify(saved);
  useUnsavedWorkspace(dirty || busy);
  const disabled = !data.canEdit || busy;
  const error = validation || (failed ? message : "");
  const startDate = weekStart(anchor, timeZone);
  const selectedDate = selectableTimetableDate(
    localDateTime(anchor, timeZone).slice(0, 10),
  );
  const dates = useMemo(
    () =>
      Array.from({ length: 4 }, (_, i) => {
        const date = shiftDate(startDate, i);
        return { date, slots: daySlots(date, timeZone) };
      }),
    [startDate, timeZone],
  );
  useEffect(() => {
    const root = viewportRef.current;
    const strip = weekDaysRef.current;
    if (!root || !strip) return;
    const align = () => {
      const selected = strip.querySelector<HTMLButtonElement>(
        'button[aria-pressed="true"]',
      );
      if (selected)
        strip.scrollLeft = weekView
          ? 0
          : selected.offsetLeft - strip.clientWidth + selected.clientWidth;
      const dayNodes = weekView
        ? [...root.querySelectorAll<HTMLElement>("[data-day]")]
        : [
            root.querySelector<HTMLElement>(`[data-day="${selectedDate}"]`),
          ].filter((node): node is HTMLElement => node !== null);
      for (const day of dayNodes) {
        const dayDate = day.dataset.day;
        if (!dayDate) continue;
        const scroller = day.querySelector<HTMLElement>("[data-day-scroll]");
        if (!scroller || scroller.scrollWidth <= scroller.clientWidth + 1)
          continue;
        const scrollInstant = timetableScrollInstant(anchor, dayDate, timeZone);
        const columns = [
          ...day.querySelectorAll<HTMLElement>("thead th[data-start]"),
        ];
        const column = columns.reduce<HTMLElement | null>(
          (closest, value) =>
            !closest ||
            Math.abs(
              Date.parse(value.dataset.start!) - Date.parse(scrollInstant),
            ) <
              Math.abs(
                Date.parse(closest.dataset.start!) - Date.parse(scrollInstant),
              )
              ? value
              : closest,
          null,
        );
        if (column) {
          const width = column.getBoundingClientRect().width;
          const nameWidth =
            day.querySelector("thead th")?.getBoundingClientRect().width ?? 0;
          const desired =
            scroller.scrollLeft +
            column.getBoundingClientRect().left -
            scroller.getBoundingClientRect().left -
            nameWidth -
            width * 2;
          scroller.scrollLeft = Math.max(
            0,
            Math.floor(
              Math.min(scroller.scrollWidth - scroller.clientWidth, desired) /
                Math.max(1, width),
            ) * width,
          );
        }
      }
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(root);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [anchor, selectedDate, startDate, timeZone, weekView]);
  const visibleDates = weekView
    ? dates
    : dates.filter(({ date }) => date === selectedDate);
  const people = (
    data.teamAvailability.length
      ? data.teamAvailability
      : [{ userId: data.owner.osuId, username: data.owner.username, intervals }]
  ).map((person) =>
    person.userId === data.owner.osuId ? { ...person, intervals } : person,
  );
  const names: Record<CellState, string> = {
    available: tr("Available"),
    unsure: tr("Unsure"),
    unavailable: tr("Unavailable"),
    unfilled: tr("Not filled in"),
    mixed: tr("Partly filled or mixed states"),
  };
  const goToDate = (date: string) => {
    const instant = zonedInstants(
      `${selectableTimetableDate(date)}T12:00`,
      timeZone,
    )[0];
    if (instant) setAnchor(instant);
  };
  const commit = (next: SeasonAvailabilityInterval[], base = intervals) => {
    if (JSON.stringify(next) === JSON.stringify(base)) return;
    if (!seasonAvailabilitySchema.safeParse(next).success) {
      setIntervals(base);
      setValidation(tr("Choose valid availability time slots."));
      return;
    }
    setHistory((all) => [...all.slice(-49), base]);
    setIntervals(next);
    setValidation("");
  };
  const cancelDrag = (event: PointerEvent<HTMLElement>) => {
    const current = drag.current;
    if (!current || current.pointer !== event.pointerId) return;
    setIntervals(current.base);
    drag.current = null;
  };
  async function saveTimetable() {
    setValidation("");
    let expectedVersion = version;
    if (
      unconfirmed &&
      JSON.stringify(unconfirmed.intervals) !== JSON.stringify(intervals)
    ) {
      // Confirm the earlier write before submitting a different draft.
      const confirmed = await save(unconfirmed);
      if (confirmed === undefined) return;
      expectedVersion = confirmed;
      setVersion(confirmed);
      setSaved(unconfirmed.intervals);
    }
    const next = await save({
      action: "save_availability",
      intervals,
      expectedVersion,
    });
    if (next === undefined) return;
    setVersion(next);
    setSaved(intervals);
    setHistory([]);
  }
  const dateLabel = (date: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: "UTC",
      dateStyle: "full",
    }).format(new Date(`${date}T12:00:00Z`));
  const weekdayShort = (date: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: "UTC",
      weekday: "short",
    }).format(new Date(`${date}T12:00:00Z`));
  const monthDay = (date: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone: "UTC",
      month: "numeric",
      day: "numeric",
    }).format(new Date(`${date}T12:00:00Z`));
  const instantLabel = (instant: string) =>
    new Intl.DateTimeFormat(tr.locale, {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(instant));

  const hoverSummary = useMemo(() => {
    if (!hovered) return null;
    const day = visibleDates.find((entry) => entry.date === hovered.date);
    const slot = day?.slots[hovered.index];
    if (!day || !slot) return null;
    const endTime = day.slots[hovered.index + 1]?.time ?? "24:00";
    let avail = 0;
    let unsure = 0;
    let unavail = 0;
    for (const person of people) {
      const state = cellState(person.intervals, slot.start, slot.end);
      if (state === "available") avail += 1;
      else if (state === "unsure") unsure += 1;
      else if (state === "unavailable") unavail += 1;
    }
    return {
      date: hovered.date,
      timeRange: `${slot.time}–${endTime} ${slot.offset}`,
      avail,
      unsure,
      unavail,
    };
  }, [hovered, people, visibleDates]);

  const submittedCount = people.filter(
    (person) => person.intervals.length > 0,
  ).length;

  return (
    <div className={styles.workspace}>
      <div className={styles.topBar}>
        <div className={styles.controls}>
          <div className={styles.dates}>
            <button
              type="button"
              className="secondary"
              aria-label={tr("Previous week")}
              title={tr("Previous week")}
              onClick={() => goToDate(shiftDate(selectedDate, -7))}
            >
              ‹
            </button>
            <label className="field">
              <span className="sr-only">{tr("Week containing")}</span>
              <input
                type="date"
                value={selectedDate}
                onChange={(event) => {
                  if (event.target.value) goToDate(event.target.value);
                }}
              />
            </label>
            <button
              type="button"
              className="secondary"
              aria-label={tr("Next week")}
              title={tr("Next week")}
              onClick={() => goToDate(shiftDate(selectedDate, 7))}
            >
              ›
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => setAnchor(new Date().toISOString())}
            >
              {tr("Today")}
            </button>
          </div>
          <div
            ref={weekDaysRef}
            className={styles.weekDays}
            role="group"
            aria-label={tr("Week")}
          >
            <button
              type="button"
              className="secondary"
              aria-pressed={weekView}
              onClick={() => setWeekView(true)}
            >
              {tr("Overview")}
            </button>
            {dates.map(({ date }) => (
              <button
                key={date}
                type="button"
                className="secondary"
                aria-label={dateLabel(date)}
                title={dateLabel(date)}
                aria-pressed={!weekView && selectedDate === date}
                onClick={() => {
                  setWeekView(false);
                  goToDate(date);
                }}
              >
                <span>{weekdayShort(date)}</span>
                <strong>{monthDay(date)}</strong>
              </button>
            ))}
          </div>
          <div className={styles.tools}>
            <fieldset className={styles.zone}>
              <legend className="sr-only">{tr("Time zone")}</legend>
              <label>
                <input
                  type="radio"
                  name="timetable-zone"
                  checked={!utc}
                  onChange={() => setUtc(false)}
                />
                {tr("Local time")}
              </label>
              <label>
                <input
                  type="radio"
                  name="timetable-zone"
                  checked={utc}
                  onChange={() => setUtc(true)}
                />
                UTC
              </label>
            </fieldset>
            <button
              type="button"
              className={`secondary ${styles.iconButton}`}
              aria-label={tr("Reload")}
              title={tr("Reload")}
              disabled={busy}
              onClick={() => window.location.reload()}
            >
              <SheetIcon kind="reload" />
            </button>
            <details
              className={styles.help}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.currentTarget.open = false;
                  event.currentTarget.querySelector("summary")?.focus();
                }
              }}
            >
              <summary
                role="button"
                aria-label={tr("Notes")}
                title={tr("Notes")}
              >
                <SheetIcon kind="help" />
              </summary>
              <div role="note">
                <p>
                  {data.teamAvailability.length
                    ? tr(
                        "Your team's availability is shown together. You can only edit your own time slots.",
                      )
                    : tr(
                        "Your timetable is visible to you and your current captain. Saved slots apply to the whole season.",
                      )}
                </p>
                <p id="timetable-help">
                  {tr(
                    "Click a cell to cycle its state. Drag from a filled cell to copy its state. Scroll across the hours; use arrow keys and Space on your row.",
                  )}
                </p>
              </div>
            </details>
          </div>
        </div>
      </div>

      <div className={styles.metaStrip}>
        <div className={styles.context}>
          <span>{tr("Friday–Monday")}</span>
          <span>
            {startDate} — {shiftDate(startDate, 3)}
          </span>
          <span>{displayTimeZone(timeZone)}</span>
        </div>
        {hoverSummary && (
          <div className={styles.hoverReadout} aria-hidden="true">
            <strong>
              {weekdayShort(hoverSummary.date)} {monthDay(hoverSummary.date)} ·{" "}
              {hoverSummary.timeRange}
            </strong>
            <span data-tone="available">
              {tr("{value0} available", { value0: hoverSummary.avail })}
            </span>
            {hoverSummary.unsure > 0 && (
              <span data-tone="unsure">
                {names.unsure} {hoverSummary.unsure}
              </span>
            )}
            {hoverSummary.unavail > 0 && (
              <span data-tone="unavailable">
                {names.unavailable} {hoverSummary.unavail}
              </span>
            )}
          </div>
        )}
      </div>

      {!data.canEdit && (
        <p className="notice">
          {data.owner.osuId !== data.actorId
            ? tr(
                "You can view this player's timetable. Only the player can edit it.",
              )
            : tr("This player workspace is read-only.")}
        </p>
      )}

      <div className={styles.editBar}>
        <div
          className={styles.legend}
          role="group"
          aria-label={tr("Availability states")}
        >
          {(["available", "unsure", "unavailable", "unfilled"] as const).map(
            (status) =>
              data.canEdit ? (
                <button
                  key={status}
                  type="button"
                  className={styles.brushChip}
                  data-state={status}
                  aria-pressed={brush === status}
                  disabled={busy}
                  onClick={() =>
                    setBrush((current) => (current === status ? null : status))
                  }
                >
                  <i data-state={status} aria-hidden="true" />
                  <span>{names[status]}</span>
                </button>
              ) : (
                <span key={status} className={styles.legendItem}>
                  <i data-state={status} aria-hidden="true" />
                  <span>{names[status]}</span>
                </span>
              ),
          )}
        </div>
        {data.canEdit && (
          <div className={styles.actions}>
            <span
              role="status"
              className={dirty ? styles.draftMark : "muted small"}
            >
              {dirty ? tr("Unsaved changes") : error ? "" : message}
            </span>
            <button
              type="button"
              className={`secondary ${styles.iconButton}`}
              aria-label={tr("Undo")}
              title={tr("Undo")}
              disabled={busy || !history.length}
              onClick={() => {
                setIntervals(history.at(-1)!);
                setHistory(history.slice(0, -1));
                setValidation("");
              }}
            >
              <SheetIcon kind="undo" />
            </button>
            <button
              type="button"
              className={styles.saveButton}
              aria-label={busy ? tr("Saving…") : tr("Save season timetable")}
              title={tr("Save season timetable")}
              disabled={busy || !dirty}
              onClick={saveTimetable}
            >
              <SheetIcon kind="save" />
              <span>{busy ? tr("Saving…") : tr("Save")}</span>
            </button>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className={`error-text small ${styles.error}`}>
          {error}
        </p>
      )}

      <div
        ref={viewportRef}
        className={styles.viewport}
        role="region"
        aria-label={
          data.teamAvailability.length
            ? tr("Team availability")
            : tr("My availability")
        }
        tabIndex={0}
        onPointerLeave={() => setHovered(null)}
      >
        {visibleDates.map(({ date, slots }) => {
          const offsets = [...new Set(slots.map((slot) => slot.offset))];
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
                    (count, row) =>
                      count + (row.states[index] === "available" ? 1 : 0),
                    0,
                  ),
                )
              : [];
          const bestOverlap = overlapCounts.length
            ? Math.max(...overlapCounts)
            : 0;
          const overlapDenominator = Math.max(submittedCount, 1);

          return (
            <section
              key={`${date}-${timeZone}`}
              className={styles.day}
              data-day={date}
              aria-labelledby={`day-${date}`}
              onPointerDown={(event) => {
                if (
                  disabled ||
                  drag.current ||
                  event.button !== 0 ||
                  !(event.target instanceof Element)
                )
                  return;
                const cell =
                  event.target.closest<HTMLButtonElement>("button[data-slot]");
                if (!cell) return;
                const slot = slots[Number(cell.dataset.slot)];
                const state = cellState(intervals, slot.start, slot.end);
                const targetStatus: PaintState =
                  brush !== null
                    ? state === brush
                      ? "unfilled"
                      : brush
                    : state === "mixed" || state === "unfilled"
                      ? "available"
                      : state;
                drag.current = {
                  pointer: event.pointerId,
                  date,
                  first: slot.start,
                  last: slot.start,
                  moved: false,
                  base: intervals,
                  status: targetStatus,
                };
                event.currentTarget.setPointerCapture(event.pointerId);
              }}
              onPointerMove={(event) => {
                const current = drag.current;
                if (!current || current.pointer !== event.pointerId) return;
                const cell = document
                  .elementFromPoint(event.clientX, event.clientY)
                  ?.closest<HTMLButtonElement>("button[data-slot]");
                if (!cell || cell.dataset.date !== current.date) return;
                const slot = slots[Number(cell.dataset.slot)];
                if (slot.start !== current.first) current.moved = true;
                if (!current.moved) return;
                current.last = slot.start;
                setIntervals(
                  paintAvailability(
                    current.base,
                    slot.start < current.first ? slot.start : current.first,
                    slot.end > current.first
                      ? slot.end
                      : new Date(
                          Date.parse(current.first) + 30 * 60000,
                        ).toISOString(),
                    current.status,
                  ),
                );
              }}
              onPointerUp={(event) => {
                const current = drag.current;
                if (!current || current.pointer !== event.pointerId) return;
                drag.current = null;
                const a =
                  current.last < current.first ? current.last : current.first;
                const b = new Date(
                  Date.parse(
                    current.last > current.first ? current.last : current.first,
                  ) +
                    30 * 60000,
                ).toISOString();
                const status: PaintState =
                  current.moved || brush !== null
                    ? current.status
                    : nextCellState(cellState(current.base, a, b));
                commit(
                  paintAvailability(current.base, a, b, status),
                  current.base,
                );
              }}
              onPointerCancel={cancelDrag}
              onLostPointerCapture={cancelDrag}
            >
              <h2 id={`day-${date}`} className="sr-only">
                {dateLabel(date)}
              </h2>
              <div className={styles.dayScroll} data-day-scroll>
                <table
                  className={styles.table}
                  style={
                    {
                      "--timetable-slots": slots.length,
                    } as CSSProperties
                  }
                >
                  <caption className="sr-only">
                    {dateLabel(date)} · {displayTimeZone(timeZone)}
                  </caption>
                  <colgroup>
                    <col className={styles.nameCol} />
                    <col span={slots.length} className={styles.slotCol} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th scope="col" className={styles.dayCorner}>
                        <div
                          className={styles.dayBadge}
                          title={dateLabel(date)}
                        >
                          <span className={styles.dayWeekday}>
                            {weekdayShort(date)}
                          </span>
                          <span className={styles.dayDate}>
                            {monthDay(date)}
                          </span>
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
                        const repeated =
                          slots.filter((value) => value.time === slot.time)
                            .length > 1;
                        return (
                          <th
                            key={slot.start}
                            scope="col"
                            data-start={slot.start}
                            title={`${slot.time} ${slot.offset}`}
                            aria-label={`${slot.time} ${slot.offset}`}
                            data-hour={isHour}
                            data-even-hour={hourNum % 2 === 0}
                            data-col-hover={
                              hovered?.date === date && hovered.index === index
                                ? "true"
                                : undefined
                            }
                          >
                            {isHour ? (
                              <span className={styles.hourLabel}>
                                {slot.time}
                              </span>
                            ) : (
                              <span className={styles.halfHourLabel}>
                                {slot.time}
                              </span>
                            )}
                            {repeated && (
                              <small className={styles.dstOffset}>
                                {slot.offset}
                              </small>
                            )}
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {personRows.map(({ person, states }) => {
                      const isOwn = person.userId === data.owner.osuId;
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
                                <strong title={person.username}>
                                  {person.username}
                                </strong>
                                {(isOwn || unsubmitted) && (
                                  <small>
                                    {isOwn && tr("My availability")}
                                    {isOwn && unsubmitted && " · "}
                                    {unsubmitted && tr("Not submitted")}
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
                              (index === slots.length - 1 ||
                                states[index + 1] !== state);
                            const colHovered =
                              hovered?.date === date && hovered.index === index;
                            const label = `${person.username} · ${date} · ${slot.time} ${slot.offset} · ${names[state]}`;
                            return (
                              <td
                                key={slot.start}
                                data-state={state}
                                data-hour={slot.time.endsWith(":00")}
                                data-run-start={runStart}
                                data-run-end={runEnd}
                                data-col-hover={colHovered ? "true" : undefined}
                                title={label}
                                onPointerEnter={() =>
                                  setHovered({ date, index })
                                }
                              >
                                {isOwn && !disabled ? (
                                  <button
                                    type="button"
                                    data-slot={index}
                                    data-date={date}
                                    data-start={slot.start}
                                    aria-label={label}
                                    aria-describedby="timetable-help"
                                    tabIndex={index === 0 ? 0 : -1}
                                    onClick={(event) => {
                                      if (event.detail === 0) {
                                        const nextStatus: PaintState =
                                          brush !== null
                                            ? state === brush
                                              ? "unfilled"
                                              : brush
                                            : nextCellState(state);
                                        commit(
                                          paintAvailability(
                                            intervals,
                                            slot.start,
                                            slot.end,
                                            nextStatus,
                                          ),
                                        );
                                      }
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
                                    <span
                                      className={styles.bar}
                                      aria-hidden="true"
                                    />
                                  </button>
                                ) : (
                                  <span
                                    className={styles.readCell}
                                    role="img"
                                    aria-label={label}
                                  >
                                    <span
                                      className={styles.bar}
                                      aria-hidden="true"
                                    />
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
                          return (
                            <td
                              key={slot.start}
                              data-overlap={level}
                              title={`${slot.time} ${slot.offset} · ${tr("{value0} available", { value0: count })}`}
                            >
                              <span
                                className={styles.overlapSeg}
                                aria-hidden="true"
                              />
                            </td>
                          );
                        })}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </section>
          );
        })}
      </div>

      <details className={styles.savedRanges}>
        <summary>
          {tr("Season availability")} ·{" "}
          {tr("{value0} / {value1} time slots", {
            value0: intervals.length,
            value1: seasonIntervalLimit,
          })}
        </summary>
        {!intervals.length ? (
          <p className="muted small">
            {tr("No available time slots saved yet.")}
          </p>
        ) : (
          <ul>
            {intervals.map((slot, index) => {
              const status = slot.status ?? "available";
              return (
                <li key={`${slot.start}-${slot.end}`}>
                  <span className={styles.savedRangeItem}>
                    <strong className={styles.stateBadge} data-state={status}>
                      {names[status]}
                    </strong>
                    <span>
                      {instantLabel(slot.start)} → {instantLabel(slot.end)}
                    </span>
                  </span>
                  {!disabled && (
                    <button
                      type="button"
                      className="secondary"
                      onClick={() =>
                        commit(intervals.filter((_, i) => i !== index))
                      }
                    >
                      {tr("Remove")}
                      <span className="sr-only">
                        {" "}
                        {instantLabel(slot.start)}
                      </span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </details>
    </div>
  );
}
