import { expect, it } from "vitest";
import { copySchedule } from "../../src/lib/copy-calendar";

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
