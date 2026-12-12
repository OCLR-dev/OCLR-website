import { z } from "zod";
import { appearances } from "./preferences";
import {
  playerClassCategoryReadContract,
  playerClassificationReadContract,
} from "./player-leaderboard-model";

const nullableNumber = z.number().nullable();
const nullableString = z.string().nullable();
const count = z.int().nonnegative();
const coverage = {
  editions: count,
  unavailableEditions: z.array(z.string()),
};
const snapshotState = {
  state: z.enum(["pending", "ready"]),
  calculatedAt: nullableString,
};
const careerTotals = z.strictObject({
  championships: count,
  runnerUps: count,
  thirdPlaces: count,
  seasons: count,
  firstPlaces: count,
  secondPlaces: count,
  thirdPlaceMaps: count,
  mapsPlayed: count,
  mapsWon: count,
  mapsLost: count,
  mapsTied: count,
  mapWinRate: nullableNumber,
  averageAccuracy: nullableNumber,
  longestWinStreak: count,
});
const careerRow = z.strictObject({
  osuId: z.int().positive(),
  career: careerTotals,
});
export const careerRankingSnapshot = z.strictObject({
  ...coverage,
  players: z.array(careerRow),
});
export const careerLeaderboardReadContract = careerRankingSnapshot.extend({
  ...snapshotState,
  players: z.array(
    careerRow.extend({
      username: z.string(),
      pp: nullableNumber,
      classification: playerClassificationReadContract.nullable(),
      avatarUrl: nullableString,
      coverUrl: nullableString,
    }),
  ),
});

const beatmapRow = z.strictObject({
  beatmapId: z.int().positive(),
  beatmapSetId: nullableNumber,
  title: z.string(),
  artist: nullableString.optional(),
  difficulty: nullableString,
  slot: z.string(),
  season: nullableString,
  editionName: z.string(),
  appearance: z.enum(appearances).nullable(),
  round: z.string(),
  archive: z.boolean(),
  roundId: z.string(),
  stars: nullableNumber,
  fittedStars: nullableNumber,
  fittedOffset: nullableNumber,
  picks: count.nullable(),
  bans: count.nullable(),
  plays: count,
  averageAccuracy: nullableNumber,
  averageCombo: nullableNumber,
});
export const beatmapRankingSnapshot = z.strictObject({
  ...coverage,
  maps: z.array(beatmapRow),
});
export const beatmapLeaderboardReadContract =
  beatmapRankingSnapshot.extend(snapshotState);

export type CareerRankingSnapshot = z.infer<typeof careerRankingSnapshot>;
export type BeatmapRankingSnapshot = z.infer<typeof beatmapRankingSnapshot>;
export type CareerLeaderboard = z.infer<typeof careerLeaderboardReadContract>;
export type BeatmapLeaderboard = z.infer<typeof beatmapLeaderboardReadContract>;
export type CareerLeaderboardRow = CareerLeaderboard["players"][number];
export type BeatmapLeaderboardRow = BeatmapLeaderboard["maps"][number];

const teamMember = z.strictObject({
  osuId: z.int().positive(),
  username: z.string(),
  tier: count.nullable(),
  /** Historical roster marker; unrelated to the captain and draft tier. */
  vice: z.boolean().optional(),
});
const teamRow = z.strictObject({
  slug: z.string(),
  season: z.string(),
  id: z.string(),
  name: z.string(),
  avatarKey: z.uuid().nullable(),
  captainId: z.int().positive(),
  /** Final season placement, or null when unfinished/unavailable. */
  placement: z.string().nullable().optional(),
  members: z.array(teamMember),
  classCategory: playerClassCategoryReadContract.nullable().optional(),
  mra: nullableNumber,
  wins: count,
  losses: count,
  appearances: count,
  winRate: nullableNumber,
  mapsWon: count,
  mapsLost: count,
  mapWinRate: nullableNumber,
  averageAccuracy: nullableNumber,
  averageCombo: nullableNumber,
});
export const teamRankingSnapshot = z.strictObject({
  ...coverage,
  teams: z.array(teamRow),
});
export const teamLeaderboardReadContract = teamRankingSnapshot.extend({
  ...snapshotState,
  teams: z.array(
    teamRow.extend({
      coverUrl: nullableString,
      members: z.array(teamMember.extend({ avatarUrl: nullableString })),
    }),
  ),
});
export type TeamRankingSnapshot = z.infer<typeof teamRankingSnapshot>;
export type TeamLeaderboard = z.infer<typeof teamLeaderboardReadContract>;
export type TeamLeaderboardRow = TeamLeaderboard["teams"][number];
