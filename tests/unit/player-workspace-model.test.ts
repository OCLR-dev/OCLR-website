import { describe, it, expect } from "vitest";
import {
  practiceFeels,
  practiceValueSchema,
  seasonAvailabilitySchema,
  normalizeSeasonAvailability,
  practiceContextValue,
} from "../../src/lib/player-workspace-model";
import {
  remoteApiSupported,
  remotePageSupported,
} from "../../src/lib/data-source";
describe("player workspace values", () => {
  it("requires bounded scores and comments and rejects retired practice fields", () => {
    const value = {
      score: 0,
      comment: "  Team note  ",
    };
    expect(practiceValueSchema.parse(value).comment).toBe("Team note");
    for (const extra of [
      { score: -1 },
      { score: 1.5 },
      { score: Number.MAX_SAFE_INTEGER + 1 },
      { accuracy: NaN },
      { accuracy: 101 },
      { accuracy: null },
      { rating: 5 },
      { rating: null },
      { feel: "excellent" },
      { feel: 0 },
      { feel: 11 },
      { feel: 3.5 },
      { feel: "5" },
      { teamScores: { best: 400, average: 500 } },
      { teamScores: { best: 400, average: 0.5 } },
      { teamScores: { best: -1, average: null } },
      { comment: "x".repeat(2001) },
      { userId: 1 },
    ])
      expect(
        practiceValueSchema.safeParse({ ...value, ...extra }).success,
      ).toBe(false);
  });
  it("accepts independent and cleared Team scores", () => {
    const value = { score: 1000, comment: "" };
    for (const teamScores of [
      { best: 900, average: 800 },
      { best: 900, average: null },
      { best: null, average: 800 },
      { best: null, average: null },
      null,
    ]) {
      expect(practiceValueSchema.parse({ ...value, teamScores })).toEqual({
        ...value,
        teamScores,
      });
    }
  });
  it("supports optional feel while preserving older score/comment payloads", () => {
    const value = { score: null, comment: "" };
    expect(practiceValueSchema.parse(value)).toEqual(value);
    for (const feel of [...practiceFeels, null])
      expect(practiceValueSchema.parse({ ...value, feel })).toEqual({
        ...value,
        feel,
      });
  });
  it("supports season slots, rejects reversed/offset-free times and preserves DST instants", () => {
    const slot = {
      start: "2030-11-03T01:30:00-04:00",
      end: "2030-11-03T01:30:00-05:00",
    };
    expect(
      normalizeSeasonAvailability(seasonAvailabilitySchema.parse([slot, slot])),
    ).toEqual([
      { start: "2030-11-03T05:30:00.000Z", end: "2030-11-03T06:30:00.000Z" },
    ]);
    expect(
      seasonAvailabilitySchema.safeParse(
        Array.from({ length: 200 }, () => slot),
      ).success,
    ).toBe(true);
    expect(
      seasonAvailabilitySchema.safeParse(
        Array.from({ length: 201 }, () => slot),
      ).success,
    ).toBe(false);
    expect(
      seasonAvailabilitySchema.safeParse([{ start: slot.end, end: slot.start }])
        .success,
    ).toBe(false);
    expect(
      seasonAvailabilitySchema.safeParse([
        { start: "2030-01-01T10:00:00", end: "2030-01-01T11:00:00" },
      ]).success,
    ).toBe(false);
  });
  it("does not expose personal tools through delegated route coverage", () => {
    for (const section of ["practice", "availability"]) {
      expect(remotePageSupported(`/tournaments/s11/player/${section}`)).toBe(
        false,
      );
      expect(remoteApiSupported(`/api/tournaments/s11/player/${section}`)).toBe(
        false,
      );
    }
  });
  it("binds a score to chart and mod context rather than authored labels", () => {
    const map = {
      beatmapId: 123,
      category: "NM",
      metadata: {
        setId: 1,
        artist: "A",
        title: "T",
        difficulty: "D",
        mapper: "M",
        stars: 4,
        bpm: 180,
        duration: 120,
      },
      fmMode: null,
      fmRestrictions: "",
    };
    const before = practiceContextValue(map);
    expect(
      practiceContextValue({
        ...map,
        metadata: { ...map.metadata, title: "Renamed" },
      }),
    ).toBe(before);
    for (const extra of [
      { beatmapId: 456 },
      { category: "HD" },
      { metadata: { ...map.metadata, checksum: "a" } },
    ])
      expect(practiceContextValue({ ...map, ...extra })).not.toBe(before);
    for (const category of ["NM", "HD", "HR", "DT", "TB"])
      expect(
        practiceContextValue({
          ...map,
          category,
          fmMode: "force_mod",
          fmRestrictions: "HD required",
        }),
      ).toBe(practiceContextValue({ ...map, category }));
    const fm = { ...map, category: "FM" };
    expect(practiceContextValue({ ...fm, fmMode: "free_mod" })).not.toBe(
      practiceContextValue(fm),
    );
    expect(
      practiceContextValue({ ...fm, fmRestrictions: "HD required" }),
    ).not.toBe(practiceContextValue(fm));
  });
});
