import { z } from "zod";
import { availabilitySchema } from "./schedule-model";
import type { BeatmapMetadata } from "./mappool-model";

export const seasonIntervalLimit = 200;
export const availabilityStates = [
  "available",
  "unsure",
  "unavailable",
] as const;
export type AvailabilityState = (typeof availabilityStates)[number];
const seasonIntervalSchema = availabilitySchema.element.safeExtend({
  status: z.enum(availabilityStates).optional(),
});
export type SeasonAvailabilityInterval = z.infer<typeof seasonIntervalSchema>;
export const seasonAvailabilitySchema = z
  .array(seasonIntervalSchema)
  .max(seasonIntervalLimit)
  .refine(
    (intervals) =>
      !intervals.some((a, index) =>
        intervals
          .slice(index + 1)
          .some(
            (b) =>
              (a.status ?? "available") !== (b.status ?? "available") &&
              Date.parse(a.start) < Date.parse(b.end) &&
              Date.parse(b.start) < Date.parse(a.end),
          ),
      ),
    "Conflicting availability states",
  );
export const practiceFeels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
export type PracticeFeel = (typeof practiceFeels)[number];
export const legacyPracticeFeels = { bad: 1, normal: 5, good: 10 } as const;
const practiceFeelSchema = z.literal(practiceFeels);
export const practiceVariants = [1, 2, 3] as const;
export type PracticeVariant = (typeof practiceVariants)[number];
export const fmPracticeMods = [
  "NM",
  "HD",
  "HR",
  "EZ",
  "HD+HR",
  "HD+EZ",
] as const;
export type FmPracticeMod = (typeof fmPracticeMods)[number];
export const defaultFmMods = { 1: "HD", 2: "HR", 3: "NM" } as const;
const practiceScoreSchema = z
  .number()
  .int()
  .min(0)
  .max(Number.MAX_SAFE_INTEGER);
export type PracticeTeamScores = {
  best: number | null;
  average: number | null;
};
export function validPracticeScoreOrder({ best, average }: PracticeTeamScores) {
  return best === null || average === null || average <= best;
}
const practiceTeamScoresSchema = z
  .strictObject({
    best: practiceScoreSchema.nullable(),
    average: practiceScoreSchema.nullable(),
  })
  .refine(
    validPracticeScoreOrder,
    "Average score cannot exceed highest score.",
  );
export const practiceAttemptLimit = 100;
export const practiceAttemptSchema = z.strictObject({
  score: practiceScoreSchema,
  mods: z.enum(fmPracticeMods).nullable(),
  gameId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional(),
});
export type PracticeAttempt = z.infer<typeof practiceAttemptSchema>;
export const practiceVotes = ["ban", "pick"] as const;
export type PracticeVote = (typeof practiceVotes)[number];
export const practiceValueSchema = z
  .object({
    score: practiceScoreSchema.nullable(),
    feel: practiceFeelSchema.nullable().optional(),
    comment: z.string().trim().max(2000),
    mods: z.enum(fmPracticeMods).nullable().optional(),
    scoreAttempts: z
      .array(practiceAttemptSchema)
      .max(practiceAttemptLimit)
      .optional(),
    teamScores: practiceTeamScoresSchema.nullable().optional(),
  })
  .strict();
export type PracticeValue = z.infer<typeof practiceValueSchema>;
const practiceTarget = {
  entryId: z.uuid(),
  expectedContext: z.string().regex(/^[a-f0-9]{64}$/),
  expectedVersion: z.number().int().min(0),
  requestKey: z.uuid(),
  variant: z.literal(practiceVariants).optional(),
};
export const practiceCommandSchema = z.discriminatedUnion("action", [
  practiceValueSchema
    .extend({
      ...practiceTarget,
      action: z.literal("save_practice"),
      feel: z
        .union([practiceFeelSchema, z.enum(["bad", "normal", "good"])])
        .nullable()
        .optional(),
    })
    .strict(),
  z
    .object({ ...practiceTarget, action: z.literal("delete_practice") })
    .strict(),
  z.strictObject({
    entryId: practiceTarget.entryId,
    expectedContext: practiceTarget.expectedContext,
    requestKey: practiceTarget.requestKey,
    action: z.literal("vote_practice"),
    vote: z.enum(practiceVotes).nullable(),
  }),
]);
export const timetableCommandSchema = z
  .object({
    action: z.literal("save_availability"),
    intervals: seasonAvailabilitySchema,
    expectedVersion: z.number().int().min(0),
    requestKey: z.uuid(),
  })
  .strict();

/** A replaced chart or changed mod policy never silently reuses an earlier score. */
type PracticeMapContext = {
  beatmapId: number;
  category: string;
  metadata: BeatmapMetadata;
  fmMode: string | null;
  fmRestrictions: string;
};
export function practiceContextValue(map: PracticeMapContext) {
  return legacyPracticeContextValue(
    map.category === "FM" ? map : { ...map, fmMode: null, fmRestrictions: "" },
  );
}

/** Retained to verify saved pre-fix hashes against authoritative pool history. */
export function legacyPracticeContextValue(map: PracticeMapContext) {
  return JSON.stringify({
    beatmapId: map.beatmapId,
    category: map.category,
    checksum: map.metadata.checksum ?? null,
    configuration: map.metadata.attributes?.configuration ?? null,
    fmMode: map.fmMode,
    fmRestrictions: map.fmRestrictions,
  });
}
export function normalizeSeasonAvailability(
  intervals: z.infer<typeof seasonAvailabilitySchema>,
): SeasonAvailabilityInterval[] {
  return intervals
    .map(({ start, end, status }) => ({
      ...(status && status !== "available" ? { status } : {}),
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    }))
    .sort(
      (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
    )
    .filter(
      (value, index, all) =>
        index === 0 ||
        value.start !== all[index - 1].start ||
        value.end !== all[index - 1].end ||
        value.status !== all[index - 1].status,
    );
}
