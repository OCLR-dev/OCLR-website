import { localDateTime } from "./edition-time";
import {
  cellState,
  daySlots,
  shiftDate,
  slotMilliseconds,
} from "./player-timetable-model";
import type { ScheduleWorkspace } from "./schedule-reads";

export type TimetableMember = NonNullable<
  ScheduleWorkspace["timetable"]
>[number];

export type OverlapSuggestion = {
  start: string;
  date: string;
  time: string;
  offset: string;
  available: number;
  total: number;
};

/** Sorted unique local YYYY-MM-DD dates covered by any reported team interval. */
export function collectReportedDates(
  members: TimetableMember[],
  timeZone: string,
  fromMs = -Infinity,
) {
  const dates = new Set<string>();
  for (const { intervals } of members) {
    for (const { start, end } of intervals) {
      const startMs = Math.max(Date.parse(start), fromMs);
      const endMs = Date.parse(end);
      if (
        !Number.isFinite(startMs) ||
        !Number.isFinite(endMs) ||
        endMs <= startMs
      )
        continue;
      const first = localDateTime(
        new Date(startMs).toISOString(),
        timeZone,
      ).slice(0, 10);
      const last = localDateTime(
        new Date(endMs - 1).toISOString(),
        timeZone,
      ).slice(0, 10);
      let cursor = first;
      // Guard against pathological multi-month intervals.
      for (let step = 0; step < 31 && cursor <= last; step += 1) {
        dates.add(cursor);
        cursor = shiftDate(cursor, 1);
      }
    }
  }
  return [...dates].sort();
}

/** Build a compact quick-pick date list centered around the fixture & reported dates. */
export function buildQuickDates(
  members: TimetableMember[],
  activeDate: string,
  scheduledAt: string | null,
  timeZone: string,
  limit = 7,
) {
  const officialDate = scheduledAt
    ? localDateTime(scheduledAt, timeZone).slice(0, 10)
    : null;
  const reported = collectReportedDates(members, timeZone);
  const pool = new Set<string>([activeDate]);
  if (officialDate) pool.add(officialDate);
  for (const date of reported) pool.add(date);
  if (pool.size < 4) {
    const base = officialDate ?? activeDate;
    for (let offset = 0; offset < 4; offset += 1) {
      pool.add(shiftDate(base, offset));
    }
  }
  const sorted = [...pool].sort();
  if (sorted.length <= limit) return sorted;
  const anchorMs = Date.parse(`${activeDate}T12:00:00Z`);
  return sorted
    .toSorted((a, b) => {
      if (a === activeDate) return -1;
      if (b === activeDate) return 1;
      if (a === officialDate) return -1;
      if (b === officialDate) return 1;
      return (
        Math.abs(Date.parse(`${a}T12:00:00Z`) - anchorMs) -
          Math.abs(Date.parse(`${b}T12:00:00Z`) - anchorMs) ||
        a.localeCompare(b)
      );
    })
    .slice(0, limit)
    .sort();
}

/** Count how many team members are available for the 30-min slot beginning at iso. */
export function countAvailableAt(
  members: TimetableMember[],
  iso: string | null | undefined,
) {
  if (!iso || !members.length) return null;
  const startMs = Date.parse(iso);
  if (!Number.isFinite(startMs)) return null;
  const endIso = new Date(startMs + slotMilliseconds).toISOString();
  let available = 0;
  let unsure = 0;
  let unavailable = 0;
  for (const member of members) {
    const state = cellState(member.intervals, iso, endIso);
    if (state === "available") available += 1;
    else if (state === "unsure") unsure += 1;
    else if (state === "unavailable") unavailable += 1;
  }
  return { available, unsure, unavailable, total: members.length };
}

/**
 * Find up to `maxSuggestions` high-overlap candidate start times from reported
 * team availability. Prefers full hours (:00) and highest availability count,
 * spaced at least 60 minutes apart.
 */
export function findBestOverlapSlots(
  members: TimetableMember[],
  timeZone: string,
  scheduledAt: string | null,
  maxSuggestions = 3,
  now = Date.now(),
): OverlapSuggestion[] {
  if (!members.length) return [];
  const reportedDates = collectReportedDates(members, timeZone, now);
  if (!reportedDates.length) return [];

  const officialMs = scheduledAt ? Date.parse(scheduledAt) : NaN;
  const anchorMs = Number.isFinite(officialMs) ? officialMs : now;
  // Limit scan window to the closest 14 reported dates around the match.
  const scanDates =
    reportedDates.length <= 14
      ? reportedDates
      : reportedDates
          .toSorted(
            (a, b) =>
              Math.abs(Date.parse(`${a}T12:00:00Z`) - anchorMs) -
              Math.abs(Date.parse(`${b}T12:00:00Z`) - anchorMs),
          )
          .slice(0, 14)
          .sort();

  const reportedMembers = members.filter((m) => m.intervals.length > 0).length;
  const minCount = reportedMembers >= 2 ? 2 : 1;
  const candidates: OverlapSuggestion[] = [];

  for (const date of scanDates) {
    const slots = daySlots(date, timeZone);
    for (const slot of slots) {
      const slotMs = Date.parse(slot.start);
      if (slotMs <= now || slotMs === officialMs) continue;
      let available = 0;
      for (const member of members) {
        if (cellState(member.intervals, slot.start, slot.end) === "available") {
          available += 1;
        }
      }
      if (available >= minCount) {
        candidates.push({
          start: slot.start,
          date,
          time: slot.time,
          offset: slot.offset,
          available,
          total: members.length,
        });
      }
    }
  }

  if (!candidates.length) return [];

  candidates.sort((a, b) => {
    // 1. Highest number of available players first.
    if (b.available !== a.available) return b.available - a.available;
    // 2. Prefer on-the-hour starts (:00) over half-hour starts (:30).
    const aHour = a.time.endsWith(":00") ? 0 : 1;
    const bHour = b.time.endsWith(":00") ? 0 : 1;
    if (aHour !== bHour) return aHour - bHour;
    // 3. Closest to the official match date, then chronological.
    const aDist = Math.abs(Date.parse(a.start) - anchorMs);
    const bDist = Math.abs(Date.parse(b.start) - anchorMs);
    if (aDist !== bDist) return aDist - bDist;
    return Date.parse(a.start) - Date.parse(b.start);
  });

  const picked: OverlapSuggestion[] = [];
  for (const candidate of candidates) {
    const ms = Date.parse(candidate.start);
    if (picked.some((item) => Math.abs(Date.parse(item.start) - ms) < 3600000))
      continue;
    picked.push(candidate);
    if (picked.length >= maxSuggestions) break;
  }

  return picked.sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
}
