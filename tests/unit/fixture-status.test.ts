import { expect, it } from "vitest";
import {
  fixtureStatusAt,
  nextFixtureStart,
} from "../../src/lib/fixture-status";

const start = new Date("2030-02-01T12:00:00Z");
const scheduled = { status: "scheduled", scheduledAt: start } as const;

it("starts a dated fixture at its scheduled instant and keeps TBD fixtures scheduled", () => {
  expect(fixtureStatusAt(scheduled, start.getTime() - 1)).toBe("scheduled");
  expect(fixtureStatusAt(scheduled, start.getTime())).toBe("in_progress");
  expect(
    fixtureStatusAt({ ...scheduled, scheduledAt: null }, start.getTime()),
  ).toBe("scheduled");
});

it("ends an approved fixture and preserves cancellations and manual overrides", () => {
  expect(fixtureStatusAt(scheduled, start.getTime() - 1, true)).toBe("ended");
  expect(
    fixtureStatusAt(
      { ...scheduled, status: "cancelled" },
      start.getTime(),
      true,
    ),
  ).toBe("cancelled");
  expect(
    fixtureStatusAt({ ...scheduled, status: "ended" }, start.getTime()),
  ).toBe("ended");
  expect(
    fixtureStatusAt(
      { ...scheduled, status: "in_progress" },
      start.getTime() - 1,
    ),
  ).toBe("in_progress");
});

it("returns the next transition only for dated scheduled fixtures", () => {
  expect(
    nextFixtureStart([
      { ...scheduled, scheduledAt: null },
      { ...scheduled, status: "cancelled", scheduledAt: new Date(0) },
      { ...scheduled, scheduledAt: new Date(start.getTime() + 1) },
      { ...scheduled, scheduledAt: start.toISOString() },
    ]),
  ).toBe(start.getTime());
  expect(nextFixtureStart([{ ...scheduled, status: "ended" }])).toBeNull();
});
