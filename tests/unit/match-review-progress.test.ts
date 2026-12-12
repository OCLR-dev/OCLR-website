import { expect, it } from "vitest";
import { matchReviewProgress } from "../../src/lib/match-review-progress";
import { statisticsSource } from "../fixtures/archive-statistics";

const history = statisticsSource();
const result = (): Parameters<typeof matchReviewProgress>[0] => ({
  teamIds: ["home", "away"],
  sourceFingerprint: history.fingerprint,
  poolSnapshot: {
    poolId: "round",
    fmMode: null,
    fmRestrictions: "",
    entries: [{ beatmapId: 10001, category: "HD", position: 1 }],
  },
  decisions: history.games.toReversed().map(({ id }) => ({
    gameId: id,
    included: id !== 1,
    reason: id === 1 ? "Aborted" : "",
    complianceConfirmed: true,
    substitutions: [],
  })),
  games: history.games.slice(1).map((game) => ({
    gameId: game.id,
    beatmapId: game.beatmapId,
    beatmap: game.beatmap,
    scoringType: game.scoringType,
    mods: [],
    homeScore: 10,
    awayScore: game.id === 3 ? 10 : 0,
    winnerTeamId: game.id === 3 ? null : "home",
    tied: game.id === 3,
  })),
});

it("uses snapshot order for replays and preserves recorded zeroes and counted ties", () => {
  const { steps, excluded } = matchReviewProgress(result(), history, null);
  expect(excluded).toBe(1);
  expect(
    steps.map(({ id, slot, side, homeWins, awayWins }) => [
      id,
      slot,
      side,
      homeWins,
      awayWins,
    ]),
  ).toEqual([
    [1, "HD1", "excluded", 0, 0],
    [2, undefined, "home", 1, 0],
    [3, undefined, "tie", 1, 0],
    [4, "HD1", "home", 2, 0],
  ]);
  expect(steps[0].scores).toBeUndefined();
  expect(steps[3].scores).toEqual([10, 0]);
  expect(steps[0].setId).toBe(42);
  expect(steps.map((step) => step.replayOf)).toEqual([
    undefined,
    undefined,
    undefined,
    0,
  ]);
});

it("pairs a replay once and uses the matching import only for missing artwork", () => {
  const source = statisticsSource();
  const saved = result();
  source.games[1].beatmapId = 10001;
  saved.games[0].beatmapId = 10001;
  saved.games[0].beatmap = null;
  saved.games[2].beatmap = { ...saved.games[2].beatmap!, setId: 51 };
  const { steps } = matchReviewProgress(saved, source, null);
  expect(steps[1]).toMatchObject({ replayOf: 0, setId: 42 });
  expect(steps[3].replayOf).toBeUndefined();
  expect(steps[3].setId).toBe(51);
});

it("flags reassigned substitutes even when the scores agree", () => {
  const changed = result();
  changed.decisions[0].substitutions = [
    { osuId: 500, teamId: "home", reason: "Substitute" },
  ];
  const { steps } = matchReviewProgress(changed, history, null, result());
  expect(steps.filter((step) => step.changed).map((step) => step.id)).toEqual([
    4,
  ]);
  expect(steps[3].substitutions).toEqual([{ osuId: 500, teamId: "home" }]);
});

it("keeps a different import out of a saved revision and compares scores by game ID", () => {
  const published = result();
  published.games[0].homeScore = 9;
  published.games[2].awayScore = 12;
  published.games[2].winnerTeamId = "away";
  const newer = { ...history, fingerprint: "b".repeat(64) };
  const saved = result();
  saved.games[0].beatmap = null;
  const { steps, missingHistory, removed } = matchReviewProgress(
    saved,
    newer,
    null,
    published,
  );
  expect(missingHistory).toBe(true);
  expect(steps.map((step) => step.id)).toEqual([2, 3, 4]);
  expect(steps[0].startTime).toBeUndefined();
  expect(steps[0].setId).toBeUndefined();
  expect(steps[2].replayOf).toBeUndefined();
  expect(
    steps.filter((step) => step.changed).map((step) => step.prior?.scores),
  ).toEqual([
    [9, 0],
    [10, 12],
  ]);
  expect(removed).toEqual([]);
});

it("keeps referee attempts independent of MP scores and does not guess ambiguous slots", () => {
  const referee = result();
  referee.games = [];
  referee.decisions = [];
  referee.poolSnapshot!.entries.push({
    beatmapId: 10001,
    category: "HD",
    position: 2,
  });
  referee.referee = {
    revision: 1,
    games: [
      {
        attemptId: "one",
        category: "HD",
        beatmapId: 10001,
        winnerTeamId: null,
      },
      {
        attemptId: "two",
        category: "TB",
        beatmapId: 10002,
        winnerTeamId: "away",
      },
    ],
  };
  const { steps, removed } = matchReviewProgress(
    referee,
    history,
    null,
    result(),
  );
  expect(steps[0]).toMatchObject({
    id: "one",
    slot: "HD",
    side: "tie",
    changed: true,
  });
  expect(steps[1]).toMatchObject({ id: "two", homeWins: 0, awayWins: 1 });
  expect(steps[1].scores).toBeUndefined();
  expect(steps[1].setId).toBeUndefined();
  expect(removed.map((row) => row.id)).toEqual([2, 3, 4]);
});
