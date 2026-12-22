import { awardThresholdsSchema } from "./award-model";
import { z } from "zod";
import { playerClassificationReadContract } from "./player-leaderboard-model";
import { MRA_V4_POLICY } from "./mra-v4";
import { YUMU_POLICY } from "./yumu-rating";

const nullableNumber = z.union([z.null(), z.number()]);
const playerRating = {
  userId: z.number(),
  appearances: z.number(),
  totalMu: z.number(),
  averageMu: z.number(),
  mq: z.number(),
  era: z.number(),
  dra: z.number(),
  mra: z.number(),
  rws: z.number(),
  rank: z.number(),
  eraIndex: nullableNumber,
  draIndex: nullableNumber,
  rwsIndex: nullableNumber,
};
const classification = z.union([z.null(), playerClassificationReadContract]);
const rating = z.strictObject({
  classificationPolicy: z.string(),
  players: z.array(
    z.strictObject({
      classification,
      username: z.string(),
      ...playerRating,
    }),
  ),
  evidence: z.array(
    z.strictObject({
      ezScoreMultiplier: z.number().optional(),
      statisticsScorePolicy: z.string().optional(),
      gameId: z.number(),
      fixtureId: z.string(),
      revision: z.number(),
      fingerprint: z.string(),
    }),
  ),
  fingerprint: z.string(),
  policy: z.union([z.literal(YUMU_POLICY), z.literal(MRA_V4_POLICY)]),
  gameCount: z.number(),
  scoreCount: z.number(),
  playerCount: z.number(),
  issues: z.array(z.string()),
});

export const ratingReadContracts = {
  publicAwards: z.union([
    z.null(),
    z.array(
      z.strictObject({
        week: z.number(),
        revision: z.number(),
        publishedAt: z.string(),
        stale: z.boolean(),
        startsAt: z.string(),
        endsAt: z.string(),
        timeZone: z.string(),
        policy: z.string(),
        thresholds: awardThresholdsSchema.optional(),
        candidates: z.array(
          z.strictObject({
            username: z.string(),
            userId: z.number(),
            tier: nullableNumber,
            appearances: z.number(),
            performance: z.number(),
            previousAppearances: z.number(),
            previousPerformance: nullableNumber,
            improvement: nullableNumber,
            rating: z.strictObject(playerRating).optional(),
            ratingClass: classification.optional(),
            ratingPlayerCount: z.number().optional(),
          }),
        ),
        mvp: z.array(z.number()),
        mip: z.array(z.number()),
        rookie: z.array(z.number()),
      }),
    ),
  ]),
  matchRatingWorkspace: rating,
  publicMatchRating: z.union([z.null(), rating]),
  publicSeasonSeries: z.union([
    z.null(),
    z.strictObject({
      fixtures: z.array(
        z.strictObject({
          id: z.string(),
          roundId: z.string(),
          roundName: z.string(),
          complete: z.boolean(),
        }),
      ),
      statisticsScores: z
        .array(
          z.strictObject({
            osuId: z.number().int().positive(),
            teamId: z.string(),
            player: z.string(),
            team: z.string(),
            round: z.string(),
            roundId: z.string().optional(),
            slot: z.string(),
            title: z.string(),
            mapId: nullableNumber,
            score: z.number().int().nonnegative(),
            rawScore: z.number().optional(),
            scoreMultiplier: z.number().optional(),
            accuracy: nullableNumber,
            combo: nullableNumber,
            hits: z
              .strictObject({
                great: nullableNumber,
                ok: nullableNumber,
                meh: nullableNumber,
                miss: nullableNumber,
              })
              .optional(),
            mods: z.string(),
            grade: z.string().optional(),
            mp: nullableNumber,
            game: z.string(),
            fixture: z.string(),
            fixtureLabel: z.string().optional(),
            fixturePosition: z.number().int().optional(),
          }),
        )
        .optional(),
      teams: z.array(z.strictObject({ id: z.string(), name: z.string() })),
      players: z.array(
        z.strictObject({
          userId: z.number().int().positive(),
          username: z.string(),
        }),
      ),
      games: z.array(
        z.strictObject({
          fixtureId: z.string(),
          gameId: z.number().int().positive(),
          slot: z.string().nullable(),
          beatmapId: z.number().int().positive().nullable(),
          teamIds: z.array(z.string()).length(2),
          winnerTeamId: z.string().nullable(),
          /** MRA v4 guidance inputs; older saved payloads may omit them. */
          scoringType: z.string().nullable().optional(),
          ezScoreMultiplier: z.number().optional(),
          storedEzMultiplier: z.number().optional(),
          scores: z.array(
            z.strictObject({
              userId: z.number().int().positive(),
              teamId: z.string(),
              total: z.number().int().nonnegative(),
              rawTotal: z.number().optional(),
              accuracy: nullableNumber.optional(),
              combo: nullableNumber.optional(),
              mods: z.array(z.string()).optional(),
              grade: z
                .enum(["SSH", "SS", "SH", "S", "A", "B", "C", "D", "F"])
                .nullable()
                .optional(),
            }),
          ),
        }),
      ),
    }),
  ]),
  publicRoundRatings: z.array(
    z.strictObject({
      roundId: z.string(),
      roundName: z.string(),
      stage: z.union([
        z.literal("group"),
        z.literal("knockout"),
        z.literal("exhibition"),
      ]),
      /** Published mappool ID for public round ratings; empty when no pool is assigned. */
      groupKey: z.string(),
      groupName: z.string(),
      publishedFixtures: z.number(),
      ratedFixtures: z.number(),
      complete: z.boolean(),
      report: rating,
    }),
  ),
} as const;
