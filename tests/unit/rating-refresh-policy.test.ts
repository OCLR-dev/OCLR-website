import { expect, it } from "vitest";
import {
  nextTaipeiDay,
  planRatingRefresh,
  ratingRefreshDay,
} from "../../src/lib/rating-refresh-policy";

const now = new Date("2026-12-11T04:00:00Z");

it("prioritizes current players and applies freshness by result and roster", () => {
  const plan = planRatingRefresh({
    currentIds: [7, 1, 2, 3, 4],
    historicalIds: [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21],
    observations: [
      { osuId: 1, attemptedOn: "2026-12-11", checkedAt: null, missing: false },
      {
        osuId: 2,
        attemptedOn: null,
        checkedAt: new Date("2026-11-12"),
        missing: true,
      },
      {
        osuId: 3,
        attemptedOn: null,
        checkedAt: new Date("2026-11-11"),
        missing: true,
      },
      {
        osuId: 4,
        attemptedOn: null,
        checkedAt: null,
        missing: false,
        retryAt: new Date(now.getTime() + 1),
      },
      {
        osuId: 7,
        attemptedOn: null,
        checkedAt: new Date("2026-12-10"),
        missing: false,
      },
      {
        osuId: 8,
        attemptedOn: null,
        checkedAt: new Date("2026-12-05"),
        missing: false,
      },
      {
        osuId: 9,
        attemptedOn: null,
        checkedAt: new Date("2026-12-04"),
        missing: false,
      },
    ],
    now,
  });
  expect(plan).toEqual({ ids: [7, 3, 10, 11], tracked: 19, skipped: 15 });
});

it("keeps same-day archive attempts within the shared budget and rotates the oldest first", () => {
  const observations = [
    { osuId: 1, attemptedOn: "2026-12-11", checkedAt: null, missing: false },
    { osuId: 2, attemptedOn: "2026-12-06", checkedAt: null, missing: false },
    { osuId: 3, attemptedOn: "2026-12-02", checkedAt: null, missing: false },
  ];
  const roster = {
    currentIds: [],
    historicalIds: [1, 2, 3, 4, 5, 6, 7, 8],
    observations,
  };
  expect(planRatingRefresh({ ...roster, now }).ids).toEqual([4]);
  expect(
    planRatingRefresh({
      ...roster,
      observations: [
        ...observations,
        {
          osuId: 4,
          attemptedOn: "2026-12-11",
          checkedAt: null,
          missing: false,
        },
      ],
      now,
    }).ids,
  ).toEqual([]);
  expect(
    planRatingRefresh({ ...roster, now: new Date("2026-12-12T04:00:00Z") }).ids,
  ).toEqual([4, 5]);
});

it("checks archived ratings on the seventh day and confirmed misses on the thirtieth", () => {
  const observations = [
    {
      osuId: 1,
      attemptedOn: null,
      checkedAt: new Date("2026-12-05"),
      missing: false,
    },
    {
      osuId: 2,
      attemptedOn: null,
      checkedAt: new Date("2026-12-04"),
      missing: false,
    },
    {
      osuId: 3,
      attemptedOn: null,
      checkedAt: new Date("2026-11-12"),
      missing: true,
    },
    {
      osuId: 4,
      attemptedOn: null,
      checkedAt: new Date("2026-11-11"),
      missing: true,
    },
  ];
  expect(
    planRatingRefresh({
      currentIds: [3, 4],
      historicalIds: [1, 2],
      observations,
      now,
    }).ids,
  ).toEqual([4, 2]);
});

it("uses the Taipei date at midnight", () => {
  const before = new Date("2026-12-10T15:59:59.999Z");
  const midnight = new Date("2026-12-10T16:00:00Z");
  expect(ratingRefreshDay(before)).toBe("2026-12-10");
  expect(ratingRefreshDay(midnight)).toBe("2026-12-11");
  expect(nextTaipeiDay(before)).toEqual(midnight);
  expect(nextTaipeiDay(midnight)).toEqual(new Date("2026-12-11T16:00:00Z"));
});
