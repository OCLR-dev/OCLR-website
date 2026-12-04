import { describe, expect, it } from "vitest";
import type { MatchGame, MatchScore } from "../../src/lib/match-model";
import {
  matchPracticeScores,
  type PracticeMatchEntry,
} from "../../src/lib/practice-match-import";

const actor = 101;
const chart: PracticeMatchEntry = {
  id: "pool-entry",
  beatmapId: 17,
  category: "NM",
  context: "map-context",
  metadata: { mode: "osu" },
  ownVersion: 2,
  records: [],
};
const fm: PracticeMatchEntry = {
  ...chart,
  category: "FM",
  fmVariants: [
    { variant: 2, ownVersion: 0, records: [] },
    { variant: 3, ownVersion: 4, records: [] },
  ],
};
function play(total: number, mods: string[] = []): MatchScore {
  return {
    osuId: actor,
    total,
    mods,
    passed: true,
    slot: 0,
    team: "none",
    accuracy: 1,
    combo: 200,
    problems: [],
    providerFields: {},
  };
}
function game(
  scores: MatchScore[],
  fields: Partial<MatchGame> = {},
): MatchGame {
  return {
    id: 1,
    beatmapId: 17,
    beatmap: null,
    mode: "osu",
    mods: [],
    scoringType: "scorev2",
    teamType: "head-to-head",
    problems: [],
    scores,
    startTime: "2026-11-30T10:00:00Z",
    endTime: "2026-11-30T10:03:00Z",
    ...fields,
  };
}
function match(games: MatchGame[], ...entries: PracticeMatchEntry[]) {
  return matchPracticeScores({ games }, actor, entries);
}

describe("MP practice import", () => {
  it("collects the actor's matching raw scores by difficulty ID and effective mods", () => {
    const games = [
      game([play(998)], { beatmapId: 22 }), // Different BID, even with the same beatmapset.
      game([play(997, ["HD", "HR"])]),
      game([play(996)], { mode: "taiko" }),
      game([play(500), { ...play(999), osuId: 202 }], { mods: ["NF", "HD"] }),
      game([play(400, ["HD"])], { id: 2, mods: ["V2", "HD"] }),
      game([play(350)], { mods: ["DT", "NC"] }),
    ];
    expect(
      match(
        games,
        { ...chart, category: "HD" },
        { ...chart, id: "dt", category: "DT" },
      ),
    ).toEqual([
      {
        entryId: chart.id,
        variant: 1,
        score: 500,
        attempts: [
          { gameId: 1, score: 500, mods: null },
          { gameId: 2, score: 400, mods: null },
        ],
        mods: null,
        expectedContext: chart.context,
        expectedVersion: 2,
      },
      {
        entryId: "dt",
        variant: 1,
        score: 350,
        attempts: [{ gameId: 1, score: 350, mods: null }],
        mods: null,
        expectedContext: chart.context,
        expectedVersion: 2,
      },
    ]);
  });

  it("skips unfinished, ambiguous and unverified plays", () => {
    expect(
      match(
        [
          game([play(1)], { endTime: null }),
          game([play(2)], { problems: ["Game mod data is unavailable."] }),
          game([{ ...play(3), problems: ["Player mod data is unavailable."] }]),
          game([play(4), play(5)]),
          game([{ ...play(6), osuId: 202 }]),
          game([{ ...play(7), total: null }]),
          game([play(8, ["RX"])]),
        ],
        chart,
      ),
    ).toEqual([]);
    expect(
      match([game([play(9, ["HD"])])], { ...chart, category: "HD" }, fm),
    ).toEqual([]);
  });

  it("uses the configured combination and deduplicates even lower-scoring attempts", () => {
    const configured: PracticeMatchEntry = {
      ...chart,
      category: "TB",
      metadata: { attributes: { configuration: "HDDT" } },
      records: [{ userId: actor, score: 200, stale: false }],
    };
    expect(match([game([play(300, ["HD"])])], configured)).toEqual([]);
    const matches = (score: number, entry = configured) =>
      match([game([play(score, ["HD"])], { mods: ["DT"] })], entry);
    expect(matches(199)).toMatchObject([
      { score: 199, attempts: [{ gameId: 1, score: 199 }] },
    ]);
    expect(
      matches(199, {
        ...configured,
        records: [
          {
            userId: actor,
            score: 200,
            stale: false,
            scoreAttempts: [{ gameId: 1, score: 199, mods: null }],
          },
        ],
      }),
    ).toEqual([]);
    expect(matches(201)).toMatchObject([{ score: 201, expectedVersion: 2 }]);
    expect(
      matches(201, {
        ...configured,
        records: [{ userId: actor, score: 200, stale: true }],
      }),
    ).toEqual([]);
  });

  it("honors assigned FM combinations and defaults before allocating an unused tab", () => {
    const entry: PracticeMatchEntry = {
      ...fm,
      records: [{ userId: actor, score: 50, stale: false, mods: "HR" }],
    };
    const rows = match(
      [
        game([play(400, ["EZ"])], { id: 2 }),
        game([play(200, ["HR"])]),
        game([play(300)], { id: 3 }),
      ],
      entry,
    );
    expect(rows.toSorted((a, b) => a.variant - b.variant)).toEqual([
      {
        entryId: chart.id,
        variant: 1,
        score: 200,
        attempts: [{ gameId: 1, score: 200, mods: "HR" }],
        mods: "HR",
        expectedContext: chart.context,
        expectedVersion: 2,
      },
      {
        entryId: chart.id,
        variant: 2,
        score: 400,
        attempts: [{ gameId: 2, score: 400, mods: "EZ" }],
        mods: "EZ",
        expectedContext: chart.context,
        expectedVersion: 0,
      },
      {
        entryId: chart.id,
        variant: 3,
        score: 300,
        attempts: [{ gameId: 3, score: 300, mods: "NM" }],
        mods: "NM",
        expectedContext: chart.context,
        expectedVersion: 4,
      },
    ]);
  });

  it("does not re-import a game after its FM tab changes Mod", () => {
    const entry: PracticeMatchEntry = {
      ...fm,
      records: [
        {
          userId: actor,
          score: null,
          stale: false,
          mods: "NM",
          scoreAttempts: [{ gameId: 1, score: 400, mods: "HD" }],
        },
      ],
    };
    expect(match([game([play(400, ["HD"])])], entry)).toEqual([]);
    expect(
      match(
        [game([play(400, ["HD"])]), game([play(300, ["EZ"])], { id: 2 })],
        entry,
      ),
    ).toMatchObject([
      { variant: 2, attempts: [{ gameId: 2, score: 300, mods: "EZ" }] },
    ]);
  });

  it("preserves occupied FM tabs, including legacy records without a known mod", () => {
    const entry: PracticeMatchEntry = {
      ...fm,
      records: [{ userId: actor, score: 1000, stale: false }],
      fmVariants: [
        {
          variant: 2,
          ownVersion: 4,
          records: [{ userId: actor, score: 900, stale: false, mods: "HR" }],
        },
        {
          variant: 3,
          ownVersion: 1,
          records: [{ userId: 202, score: 9999, stale: false, mods: "EZ" }],
        },
      ],
    };
    const scores = match(
      [
        game([play(700, ["HR"])]),
        game([play(600, ["HD", "EZ"])], { id: 2 }),
        game([play(500, ["HD", "HR"])], { id: 3 }),
        game([play(0)], { id: 4 }),
      ],
      entry,
    );
    expect(scores.toSorted((a, b) => a.variant - b.variant)).toMatchObject([
      { variant: 2, mods: "HR", score: 700 },
      { variant: 3, mods: "NM", score: 0 },
    ]);
    expect(match([game([play(800, ["HD", "EZ"])])], entry)).toMatchObject([
      { variant: 3, mods: "HD+EZ", score: 800 },
    ]);
  });
});
