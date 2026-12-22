import { expect, it } from "vitest";
import { awardConfigurationSchema } from "../../src/lib/award-model";
import { dateTimeDraft } from "../../src/lib/edition-time";
import {
  awardWeekTemplateSchema,
  copySchedule,
  copyAwardWeekTemplate,
  rebuildAwardWeeks,
} from "../../src/lib/copy-calendar";

it("keeps milestone names, order, kinds and date precision without scheduling the draft", () => {
  const at = "2026-03-02T00:00:00Z";
  const endAt = "2026-03-09T00:00:00Z";
  const schedule = copySchedule([
    { label: "Organiser kickoff", at },
    { label: "exhibition_1", kind: "exhibition", at },
    { label: "draft", kind: "draft", at },
    { label: "swiss", kind: "group", at, endAt, precision: "day" },
    { label: "finals", kind: "knockout", at, endAt },
  ]);
  expect(schedule).toEqual([
    { label: "Organiser kickoff", at: null },
    { label: "exhibition_1", kind: "exhibition", at: null },
    { label: "draft", kind: "draft", at: null },
    { label: "swiss", kind: "group", at: null, endAt: null, precision: "day" },
    { label: "finals", kind: "knockout", at: null, endAt: null },
  ]);
  expect(copySchedule(schedule)).toEqual(schedule);
  expect(copySchedule([])).toEqual([]);
});

it("copies elapsed windows and gaps across drafts and uses the new season's zoned start", () => {
  const day = 86_400_000;
  const weeks = [
    {
      number: 1,
      startsAt: "2026-01-03T10:30:00+08:00",
      endsAt: "2026-01-09T10:30:00+08:00",
      winner: 55555,
    },
    {
      number: 2,
      startsAt: "2026-01-11T02:30:00Z",
      endsAt: "2026-01-18T02:30:00.001Z",
      releaseId: "private",
    },
  ];
  const template = copyAwardWeekTemplate(weeks)!;
  expect(template).toStrictEqual([
    { startOffsetMs: 0, endOffsetMs: 6 * day },
    { startOffsetMs: 8 * day, endOffsetMs: 15 * day + 1 },
  ]);
  const next = copyAwardWeekTemplate([], template)!;
  expect(next).toEqual(template);
  expect(next).not.toBe(template);
  expect(copyAwardWeekTemplate([])).toBeUndefined();

  const { value } = dateTimeDraft(
    "2028-02-26",
    "09:00",
    "Asia/Taipei",
    null,
    false,
  );
  const rebased = rebuildAwardWeeks(next, value!);
  expect(rebased).toEqual([
    {
      number: 1,
      startsAt: "2028-02-26T01:00:00.000Z",
      endsAt: "2028-03-03T01:00:00.000Z",
    },
    {
      number: 2,
      startsAt: "2028-03-05T01:00:00.000Z",
      endsAt: "2028-03-12T01:00:00.001Z",
    },
  ]);
  expect(awardConfigurationSchema.safeParse({ weeks: rebased }).success).toBe(
    true,
  );
  expect(copyAwardWeekTemplate(rebased!.slice(0, 1), template)).toEqual(
    template.slice(0, 1),
  );
});

it("rejects invalid offsets, old date fields, excessive weeks, overlaps and invalid new starts", () => {
  const one = { startOffsetMs: 0, endOffsetMs: 1000 };
  for (const invalid of [
    [],
    [{ ...one, startOffsetMs: 1 }],
    [{ ...one, endOffsetMs: 0 }],
    [{ ...one, startsAt: "2026-01-01T00:00:00Z" }],
    [one, { startOffsetMs: 999, endOffsetMs: 1001 }],
    Array.from({ length: 53 }, (_, i) => ({
      startOffsetMs: i,
      endOffsetMs: i + 1,
    })),
  ])
    expect(awardWeekTemplateSchema.safeParse(invalid).success).toBe(false);
  for (const invalid of [
    "",
    "2028-02-28",
    "2027-02-29T00:00:00Z",
    "9999-12-31T23:59:59Z",
  ])
    expect(rebuildAwardWeeks([one], invalid)).toBeNull();
  const week = {
    number: 1,
    startsAt: "2026-01-01T00:00:00Z",
    endsAt: "2026-01-08T00:00:00Z",
  };
  expect(() => copyAwardWeekTemplate([week, { ...week, number: 2 }])).toThrow();
  expect(() => copyAwardWeekTemplate([{ ...week, number: 2 }])).toThrow();
});
