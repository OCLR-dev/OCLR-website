import { describe, expect, it } from "vitest";
import {
  nextConfirmedMilestone,
  milestoneLabel,
  nextPlannedMilestone,
} from "../../src/lib/public-milestones";
import { edition } from "../fixtures/edition";
describe("next confirmed public milestone", () => {
  const now = new Date("2026-10-20T12:00:00Z");
  it("uses only future confirmed dates from published, active editions", () => {
    const e = {
      ...edition,
      registration: null,
      schedule: [
        { label: "Final", at: "2026-11-01T12:00:00Z" },
        { label: "Unknown", at: null },
      ],
    };
    expect(
      nextConfirmedMilestone(
        [
          { ...e, published: false },
          { ...e, status: "completed" },
        ],
        now,
      ),
    ).toBeUndefined();
    expect(nextConfirmedMilestone([e], now)).toMatchObject({
      label: "Final",
      at: "2026-11-01T12:00:00Z",
      timeZone: edition.timeZone,
      url: "/tournaments/test-cup/schedule",
    });
    expect(
      nextConfirmedMilestone([e], new Date("2026-12-01T00:00:00Z")),
    ).toBeUndefined();
  });
  it("selects the nearest date and keeps planned wording", () => {
    const result = nextConfirmedMilestone(
      [
        {
          ...edition,
          registration: {
            ...edition.registration!,
            opensAt: "2026-11-01T00:00:00Z",
          },
          schedule: [{ label: "Draft", at: "2026-12-01T00:00:00Z" }],
        },
      ],
      now,
    );
    expect(result?.label).toBe("Registration window begins");
  });
});

it("identifies only the next future planned milestone while preserving authored order", () => {
  const schedule = [
    { label: "Past plan", at: "2026-10-01T00:00:00Z" },
    { label: "TBA", at: null },
    { label: "Later", at: "2026-12-01T00:00:00Z" },
    { label: "Next", at: "2026-11-03T00:00:00Z" },
  ];
  const now = Date.parse("2026-11-01T00:00:00Z");
  expect(nextPlannedMilestone(schedule, now)).toBe(3);
  expect(
    nextPlannedMilestone(schedule, Date.parse("2027-01-01T00:00:00Z")),
  ).toBe(-1);
  expect(schedule[0].label).toBe("Past plan");
  expect(nextPlannedMilestone([], now)).toBe(-1);
});

it("localizes system semantics without translating authored matching labels", () => {
  const translate = (s: string) =>
    (
      ({
        "Registration window begins": "報名開放",
        "Registration window ends": "報名截止",
        "Withdrawal deadline": "退出截止時間",
      }) as Record<string, string>
    )[s] ?? s;
  expect(
    milestoneLabel(
      { kind: "registration_closes", label: "Registration window ends" },
      translate,
    ),
  ).toBe("報名截止");
  expect(milestoneLabel({ label: "Registration window ends" }, translate)).toBe(
    "Registration window ends",
  );
  expect(
    milestoneLabel({ kind: "registration_opens", label: "ignored" }, translate),
  ).toBe("報名開放");
  expect(
    milestoneLabel(
      { kind: "withdrawal_deadline", label: "ignored" },
      translate,
    ),
  ).toBe("退出截止時間");
});
