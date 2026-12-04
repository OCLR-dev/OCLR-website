export const fixtureStatuses = [
  "scheduled",
  "in_progress",
  "cancelled",
  "ended",
] as const;

export type FixtureStatus = (typeof fixtureStatuses)[number];

type TimedFixture = {
  status: FixtureStatus;
  scheduledAt: Date | string | null;
};

function startTime(fixture: TimedFixture) {
  const { scheduledAt } = fixture;
  return typeof scheduledAt === "string"
    ? Date.parse(scheduledAt)
    : (scheduledAt?.getTime() ?? NaN);
}

/** The schedule clock and approved result history never rewrite fixture setup. */
export function fixtureStatusAt(
  fixture: TimedFixture,
  now: number,
  hasApprovedResult = false,
): FixtureStatus {
  if (fixture.status === "cancelled") return "cancelled";
  if (hasApprovedResult) return "ended";
  return fixture.status === "scheduled" && startTime(fixture) <= now
    ? "in_progress"
    : fixture.status;
}

/** Accept a just-passed boundary so an open page can catch up after hydration. */
export function nextFixtureStart(fixtures: readonly TimedFixture[]) {
  let next = Infinity;
  for (const fixture of fixtures) {
    if (fixture.status !== "scheduled") continue;
    const start = startTime(fixture);
    if (start < next) next = start;
  }
  return Number.isFinite(next) ? next : null;
}

export function isActiveFixtureStatus(status: FixtureStatus) {
  return status === "scheduled" || status === "in_progress";
}
