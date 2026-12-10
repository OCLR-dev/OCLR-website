import { createTranslator } from "next-intl";
import hant from "../../messages/zh-Hant";
import { appTranslator } from "../../src/i18n/translate";
import { describe, expect, it } from "vitest";
import { editionSchema } from "../../src/lib/editions";
import { tournamentTimeline } from "../../src/lib/tournament-timeline";
import { tournamentStages } from "../../src/lib/tournament-stages";
import { edition } from "../fixtures/edition";
const tr = (s: string) => s;
const start = "2026-10-29T00:00:00Z",
  end = "2026-10-30T00:00:00Z";
const phase = {
  label: "Authored group",
  kind: "group" as const,
  at: start,
  endAt: end,
};
describe("competition timeline", () => {
  it.each([true, false])(
    "keeps a point milestone and a phase with the same name and start, phase first: %s",
    (phaseFirst) => {
      const group = {
        kind: "group" as const,
        label: "group_stage",
        at: start,
        endAt: end,
      };
      const point = { label: "Group stage", at: start };
      const schedule = phaseFirst ? [group, point] : [point, group];
      const model = tournamentTimeline(
        { ...edition, registration: null, schedule },
        tr,
        "en",
      );
      expect(model.stages.map((stage) => stage.interval)).toEqual(
        phaseFirst ? [true, false] : [false, true],
      );
      expect(model.schedule.map((row) => row.event)).toEqual([
        "Group stage",
        "Group stage",
      ]);
      expect(model.schedule[0].dateLines).toEqual([
        expect.stringMatching(/^Start time:.*08:00$/),
        expect.stringMatching(/^End time:.*08:00$/),
      ]);
      expect(model.schedule[1].dateLines).toBeUndefined();
    },
  );

  it("compares instants before formatting them to the displayed minute", () => {
    const first = { label: "Check-in", at: "2026-10-29T00:00:03Z" };
    const other = { ...first, at: "2026-10-29T00:00:42Z" };
    const alias = {
      ...first,
      at: "2026-10-29T08:00:03+08:00",
      precision: "instant" as const,
    };
    const model = tournamentTimeline(
      { ...edition, registration: null, schedule: [first, other, alias] },
      tr,
      "en",
    );
    expect(model.stages.map((stage) => stage.at)).toEqual([first.at, other.at]);
    expect(model.schedule).toHaveLength(2);
  });

  it("keeps one opening row for a matching legacy registration milestone", () => {
    const model = tournamentTimeline(
      {
        ...edition,
        registration: { opensAt: start, closesAt: end },
        schedule: [
          {
            label: "Registration opens",
            at: "2026-10-29T08:00:00+08:00",
            precision: "day",
          },
        ],
      },
      tr,
      "en",
    );
    expect(model.schedule.map((row) => row.event)).toEqual([
      "Registration opens",
      "Registration closes",
    ]);
    expect(model.stages.map((stage) => stage.id)).toEqual(["registration"]);
    expect(model.timeZoneLabel).toBe("UTC+8");
    expect(model.schedule.map((row) => row.date)).toEqual([
      expect.stringMatching(/08:00$/),
      expect.stringMatching(/08:00$/),
    ]);
  });

  it("uses the selected milestone translation in the overview and schedule", () => {
    const native = createTranslator({ locale: "zh-Hant", messages: hant.ui });
    const translate = appTranslator(
      (key, values) => native(key as keyof typeof hant.ui, values),
      "zh-Hant",
    );
    const model = tournamentTimeline(
      {
        ...edition,
        registration: null,
        schedule: [
          { kind: "draft", label: "draft", at: null },
          { kind: "group", label: "swiss", at: null },
          { kind: "knockout", label: "grand_finals", at: null },
          { kind: "exhibition", label: "exhibition_3", at: null },
          { label: "draft", at: null },
        ],
      },
      translate,
      "zh-Hant",
    );
    expect(model.stages.map((stage) => stage.label)).toEqual([
      "選秀大會",
      "瑞士輪",
      "總決賽",
      "表演賽 3",
      "draft",
    ]);
    expect(model.stages[0]).toMatchObject({
      href: "/tournaments/test-cup/draft",
      action: "選秀結果",
    });
    expect(model.stages[1].href).toBe("/tournaments/test-cup/schedule");
    expect(model.schedule.map((row) => row.event)).toEqual(
      model.stages.map((stage) => stage.label),
    );
  });
  it.each([
    ["draft", "draft", "Draft ceremony"],
    ["exhibition", "exhibition_2", "Exhibition 2"],
  ] as const)(
    "shows %s at one local time in the schedule and overview",
    (kind, label, expected) => {
      const model = tournamentTimeline(
        {
          ...edition,
          registration: null,
          schedule: [{ kind, label, at: start }],
        },
        tr,
        "en",
      );
      expect(model.schedule[0].event).toBe(expected);
      expect(model.timeZoneLabel).toBe("UTC+8");
      expect(model.schedule[0].date).not.toMatch(/UTC|End time|TBA/);
      expect(model.stages[0].detail).toBe(`${model.schedule[0].date} (UTC+8)`);
      expect(
        tournamentStages(model.stages, null, Date.parse(end))[0].state,
      ).toBe("past");
    },
  );
  it("shows day-precision history without inventing midnight start or end times", () => {
    const schedule = editionSchema.shape.schedule.parse([
      {
        ...phase,
        at: "2025-03-14T00:00:00+08:00",
        endAt: "2025-05-10T23:59:59+08:00",
        precision: "day",
      },
    ]);
    const model = tournamentTimeline(
      { ...edition, registration: null, schedule },
      tr,
      "en",
    );
    expect(model.schedule[0].date).toContain("Mar 14, 2025");
    expect(model.schedule[0].date).toContain("May 10, 2025");
    expect(model.schedule[0].date).not.toMatch(/00:00|23:59|AM|PM/);
    expect(model.stages[0].at).toBe(schedule[0].at);
  });
  it("validates instants, ordering and fixed phase kinds while retaining old milestones", () => {
    const schema = editionSchema.shape.schedule;
    expect(schema.parse([...edition.schedule, phase])).toEqual([
      ...edition.schedule,
      phase,
    ]);
    for (const row of [
      { ...phase, at: "2026-02-30T00:00:00Z" },
      { ...phase, endAt: "2026-10-28T00:00:00Z" },
      { ...phase, kind: "guessed" },
    ])
      expect(schema.safeParse([row]).success).toBe(false);
    for (const row of [
      { ...phase, at: null },
      { ...phase, endAt: null },
      { ...phase, at: null, endAt: null },
    ])
      expect(schema.safeParse([row]).success).toBe(true);
  });
  it("shares literal names, dates, time zones and undated events without duplicating rows", () => {
    const model = tournamentTimeline(
      {
        ...edition,
        schedule: [
          phase,
          phase,
          { label: "Unknown final", kind: "knockout", at: null },
          ...edition.schedule,
        ],
      },
      tr,
      "en",
    );
    expect(model.schedule).toHaveLength(5);
    expect(model.stages).toHaveLength(4);
    expect(model.stages.find((s) => s.label === phase.label)?.detail).toContain(
      "UTC+8",
    );
    expect(
      model.schedule.find((s) => s.event === phase.label)?.date,
    ).not.toContain("UTC+8");
    expect(
      model.schedule.find((s) => s.event === "Unknown final")?.date,
    ).toContain("TBA");
    expect(
      tournamentTimeline(
        { ...edition, registration: null, schedule: [] },
        tr,
        "en",
      ).stages,
    ).toEqual([]);
  });
  it("keeps each row's offset when the schedule crosses a clock change", () => {
    const model = tournamentTimeline(
      {
        ...edition,
        timeZone: "Europe/London",
        registration: null,
        schedule: [
          {
            ...phase,
            at: "2026-10-24T12:00:00Z",
            endAt: "2026-10-26T12:00:00Z",
          },
        ],
      },
      tr,
      "en",
    );
    expect(model.timeZoneLabel).toBe("Europe/London");
    expect(model.schedule[0].dateLines).toEqual([
      expect.stringMatching(/13:00 \(UTC\+1\)$/),
      expect.stringMatching(/12:00 \(UTC\)$/),
    ]);
  });
  it("uses half-open intervals, gaps, overlaps and partial uncertainty without business transitions", () => {
    const model = tournamentTimeline(
      { ...edition, registration: null, schedule: [phase] },
      tr,
      "en",
    );
    const state = (now: string) =>
      tournamentStages(model.stages, null, Date.parse(now))[0].state;
    expect(state("2026-10-28")).toBe("upcoming");
    expect(state(start)).toBe("current");
    expect(state(end)).toBe("past");
    const overlap = tournamentTimeline(
      {
        ...edition,
        registration: null,
        schedule: [phase, { ...phase, label: "Other" }],
      },
      tr,
      "en",
    );
    expect(
      tournamentStages(overlap.stages, null, Date.parse(start)).map(
        (s) => s.state,
      ),
    ).toEqual(["current", "current"]);
    const gap = tournamentTimeline(
      {
        ...edition,
        registration: null,
        schedule: [
          { ...phase, endAt: "2026-10-29T01:00:00Z" },
          {
            ...phase,
            label: "Later",
            at: "2026-10-30T01:00:00Z",
            endAt: "2026-10-31T00:00:00Z",
          },
        ],
      },
      tr,
      "en",
    );
    expect(
      tournamentStages(
        gap.stages,
        null,
        Date.parse("2026-10-29T12:00:00Z"),
      ).map((s) => s.state),
    ).toEqual(["past", "upcoming"]);
    const completed = tournamentTimeline(
      {
        ...edition,
        status: "completed",
        registration: null,
        schedule: [phase],
      },
      tr,
      "en",
    );
    expect(
      tournamentStages(completed.stages, null, Date.parse(start))[0].state,
    ).toBe("planned");
    for (const row of [
      { ...phase, at: null },
      { ...phase, endAt: null },
      { ...phase, at: null, endAt: null },
    ]) {
      const m = tournamentTimeline(
        { ...edition, registration: null, schedule: [row] },
        tr,
        "en",
      );
      expect(tournamentStages(m.stages, null, Date.parse(start))[0].state).toBe(
        "planned",
      );
    }
    expect(
      tournamentStages(
        model.stages,
        { label: "Draft", href: "/draft", action: "View" },
        Date.parse(start),
      ).find((s) => s.label === phase.label)?.state,
    ).toBe("planned");
  });
});
