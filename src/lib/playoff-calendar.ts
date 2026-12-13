import type { PlayoffFormat } from "./playoff-format";
import { HttpError } from "./http-error";

// UTC is only a calendar arithmetic tool here. Convert each local start in
// the edition zone separately so a clock change never shifts a later weekend.
export function playoffCalendar(
  weeks: PlayoffFormat["schedules"][number],
  startDate: string,
  firstTime: string,
  interval: number,
) {
  const date = new Date(`${startDate}T00:00:00Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
    !Number.isFinite(date.getTime()) ||
    date.toISOString().slice(0, 10) !== startDate
  )
    throw new HttpError(400, "Enter a valid calendar date.");
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(firstTime))
    throw new HttpError(400, "Use 24-hour HH:mm, from 00:00 to 23:59.");
  if (!Number.isSafeInteger(interval) || interval < 1)
    throw new HttpError(400, "Enter a positive interval in minutes.");
  date.setUTCDate(date.getUTCDate() + (6 - date.getUTCDay()));
  const [hour, minute] = firstTime.split(":").map(Number);
  const calendar = new Map<string, string>();
  weeks.forEach((week, w) =>
    week.forEach((day, d) => {
      const dayStart = new Date(date);
      dayStart.setUTCDate(dayStart.getUTCDate() + w * 7 + d);
      if (dayStart.getUTCFullYear() > 9999)
        throw new HttpError(400, "Enter a valid calendar date.");
      day.forEach((label, i) => {
        const minutes = hour * 60 + minute + i * interval;
        if (minutes >= 1440)
          throw new HttpError(
            400,
            "The last match would start after midnight. Choose an earlier start or a shorter interval.",
          );
        dayStart.setUTCHours(0, minutes);
        calendar.set(label, dayStart.toISOString().slice(0, 16));
      });
    }),
  );
  return calendar;
}

// Validate the merged schedule, so moving both sides of a dependency in one
// confirmation works even when either individual edit would fail.
export function validatePlayoffCalendar(
  format: PlayoffFormat,
  times: ReadonlyMap<string, string>,
  reserved: readonly Date[],
  changed: ReadonlySet<string> = new Set(times.keys()),
) {
  const taken = new Set(reserved.map((d) => d.getTime()));
  for (const [label, value] of times)
    if (!changed.has(label)) taken.add(Date.parse(value));
  for (const game of format.games) {
    const value = times.get(game.label);
    if (!value) continue;
    const start = Date.parse(value);
    if (changed.has(game.label)) {
      if (!Number.isFinite(start))
        throw new HttpError(400, "Enter both a date and a time.");
      if (taken.has(start))
        throw new HttpError(409, "Another match already starts at that time.");
      taken.add(start);
    }
    for (const slot of [game.home, game.away]) {
      if (typeof slot === "number") continue;
      const source = times.get(slot.match);
      if (
        source &&
        (changed.has(game.label) || changed.has(slot.match)) &&
        Date.parse(source) >= start
      )
        throw new HttpError(
          409,
          "Schedule the match after its sources and before its dependents.",
        );
    }
  }
}
