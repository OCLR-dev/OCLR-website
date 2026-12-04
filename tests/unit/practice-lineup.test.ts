import { expect, it } from "vitest";
import {
  bestPracticeLineup,
  practiceScoreRanks,
  practiceScoreStats,
  practiceSoloScores,
} from "../../src/lib/practice-lineup";
import { parsePracticeScoreEntries } from "../../src/lib/practice-score-input";

const players = [0, 1, 2, 3, 4, 5].map((tier) => ({ osuId: tier + 1, tier }));
const base = [
  {
    variant: 1 as const,
    records: players.map(({ osuId }) => ({
      userId: osuId,
      score: 1_000_000 - osuId * 10_000,
    })),
  },
];

it("accepts mixed Solo Mod suffixes and calculates the summary for the active Mod", () => {
  const scoreAttempts = parsePracticeScoreEntries(
    "88220 +hd\n90,000+ezhd 100000 +HD+HR\n120000",
    "FM",
    "HD",
  );
  expect(scoreAttempts).toEqual([
    { score: 88220, mods: "HD" },
    { score: 90000, mods: "HD+EZ" },
    { score: 100000, mods: "HD+HR" },
    { score: 120000, mods: "HD" },
  ]);
  const record = {
    score: null,
    mods: "HD" as const,
    scoreAttempts: scoreAttempts!,
  };
  expect(practiceSoloScores(record)).toHaveLength(4);
  expect(practiceScoreStats(record)).toEqual({
    best: 120000,
    average: 104110,
    count: 2,
  });
  expect(parsePracticeScoreEntries("88220 +hd 91000", "HD", null)).toEqual([
    { score: 88220, mods: null },
    { score: 91000, mods: null },
  ]);
  expect(parsePracticeScoreEntries("88220 +hr", "HD", null)).toBeNull();
  for (const invalid of [
    "",
    "+HD",
    "10 +FL",
    "10 +HD++HR",
    "8,82",
    "-100 +HD",
  ]) {
    expect(parsePracticeScoreEntries(invalid, "FM", null)).toBeNull();
  }
});

it("keeps existing scores and averages only attempts under the active mod", () => {
  expect(practiceScoreStats({ score: 500_000 })).toEqual({
    best: 500_000,
    average: 500_000,
    count: 1,
  });
  expect(practiceScoreStats({ score: 0.5 })).toEqual({
    best: null,
    average: null,
    count: 0,
  });
  expect(
    practiceScoreStats({
      score: 600_000,
      mods: "HD",
      scoreAttempts: [
        { score: 400_000, mods: "HD" },
        { score: 900_000, mods: "HR" },
      ],
    }),
  ).toEqual({ best: 600_000, average: 500_000, count: 2 });
});

it("selects the four highest best scores, excludes Captain and T1 for EX and leaves TB at four", () => {
  expect(bestPracticeLineup(players, base, "NM", false)).toMatchObject({
    required: 4,
    total: 3_900_000n,
    average: 3_900_000n,
  });
  const ex = bestPracticeLineup(players, base, "NM", true);
  expect(ex).toMatchObject({ required: 3, total: 2_880_000n });
  expect(ex.lineup.map((record) => record.userId)).toEqual([3, 4, 5]);
  expect(bestPracticeLineup(players, base, "TB", true)).toMatchObject({
    required: 4,
    activeEx: false,
  });
  const recorded = [
    {
      ...base[0],
      records: base[0].records.map((record) =>
        record.userId === 1
          ? { ...record, scoreAttempts: [{ score: 390_000, mods: null }] }
          : record,
      ),
    },
  ];
  expect(bestPracticeLineup(players, recorded, "NM", false)).toMatchObject({
    total: 3_900_000n,
    average: 3_600_000n,
  });
});

it.each([0, 1, 2, 3])(
  "keeps individual ranks with only %i recorded scores and no complete lineup",
  (count) => {
    const records = base[0].records.slice(0, count);
    expect(
      bestPracticeLineup(players, [{ variant: 1, records }], "NM", false),
    ).toEqual({
      required: 4,
      total: null,
      average: null,
      lineup: [],
      activeEx: false,
    });
    expect([...practiceScoreRanks(records)]).toEqual(
      records.map(({ userId }, index) => [userId, index + 1]),
    );
  },
);

it("leaves EX incomplete when only two eligible players have a usable best score", () => {
  const records = [
    ...base[0].records.slice(0, 4),
    { userId: 5, score: 990_000, stale: true },
    { userId: 6, score: null, teamScores: { best: null, average: 950_000 } },
    { userId: 7, score: 1_000_000 },
  ];
  const roster = [...players, { osuId: 7 }];
  const variants = [{ variant: 1 as const, records }];
  expect(bestPracticeLineup(roster, variants, "NM", true)).toEqual({
    required: 3,
    total: null,
    average: null,
    lineup: [],
    activeEx: true,
  });

  // A submitted zero is a valid score. A missing best score is not.
  records[5] = { userId: 6, score: 0 };
  expect(bestPracticeLineup(roster, variants, "NM", true)).toMatchObject({
    total: 1_930_000n,
    average: 1_930_000n,
  });
});

it("cannot fill two required FM roles with different scores from the same player", () => {
  const records = base[0].records.slice(0, 4);
  const variants = [
    {
      variant: 1 as const,
      records: [{ ...records[0], mods: "HD" as const }, ...records.slice(1)],
    },
    {
      variant: 2 as const,
      records: [{ ...records[0], mods: "HR" as const }],
    },
  ];
  expect(bestPracticeLineup(players, variants, "FM", false)).toMatchObject({
    total: null,
    average: null,
    lineup: [],
  });
});

it("optimizes FM across distinct teammates and all variants with HD and an HR combination", () => {
  const variants = [
    {
      variant: 1 as const,
      records: [
        { userId: 1, score: 950, mods: "NM" as const },
        { userId: 2, score: 900, mods: "NM" as const },
        { userId: 3, score: 850, mods: "NM" as const },
        { userId: 4, score: 800, mods: "NM" as const },
        { userId: 5, score: 750, mods: "NM" as const },
      ],
    },
    {
      variant: 2 as const,
      records: [
        { userId: 3, score: 660, mods: "HD" as const },
        { userId: 4, score: 490, mods: "HD" as const },
      ],
    },
    {
      variant: 3 as const,
      records: [
        { userId: 3, score: 740, mods: "HR" as const },
        { userId: 5, score: 630, mods: "HD+HR" as const },
        { userId: 6, score: 999, mods: "HD+HR" as const, stale: true },
      ],
    },
  ];
  const standard = bestPracticeLineup(players, variants, "FM", false);
  expect(standard.total).toBe(3_140n);
  expect(standard.lineup.map(({ userId, mods }) => [userId, mods])).toEqual([
    [1, "NM"],
    [2, "NM"],
    [3, "HD"],
    [5, "HD+HR"],
  ]);
  expect(bestPracticeLineup(players, variants, "FM", true)).toMatchObject({
    required: 3,
    total: 2_090n,
  });
  expect(
    bestPracticeLineup(players, variants.slice(0, 2), "FM", false).total,
  ).toBeNull();
});

it("ranks by Team scores and leaves the lineup average blank for missing averages", () => {
  const variants = [
    {
      ...base[0],
      records: base[0].records.map((record) =>
        record.userId === 6
          ? { ...record, teamScores: { best: 1_050_000, average: null } }
          : record,
      ),
    },
  ];
  const result = bestPracticeLineup(players, variants, "NM", false);
  expect(result.lineup.map(({ userId }) => userId)).toEqual([6, 1, 2, 3]);
  expect(result).toMatchObject({ total: 3_990_000n, average: null });
  expect(practiceScoreStats(variants[0].records[5])).toMatchObject({
    best: 940_000,
    average: 940_000,
  });
});
