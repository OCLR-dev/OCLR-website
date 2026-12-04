import { z } from "zod";
import { captainStrategyCommandSchema } from "./captain-strategy-model";
import {
  fmPracticeMods,
  practiceAttemptLimit,
  practiceAttemptSchema,
  practiceCommandSchema,
  practiceVariants,
  timetableCommandSchema,
} from "./player-workspace-model";
import {
  browserWriteError,
  type WriteApiOperation,
} from "./write-api-contract";

export const workspaceWriteReceipt = z.object({
  saved: z.literal(true),
  version: z.number().int().positive(),
});

const workspacePolicy =
  "Requires an accepted registration or captain appointment in a published, non-archived edition with a writable player workspace. Completed editions are read-only. The draft lock leaves personal workspace edits available. Send the last observed version as expectedVersion, or 0 for the first write. Reuse requestKey when retrying the same payload after an uncertain outcome.";
const errors = {
  401: "An authenticated browser session is required.",
  403: "Origin, authentication channel, or eligibility rejected.",
  409: "Read-only workspace, stale data, or a reused request key with a different payload.",
  500: "Unexpected failure.",
  503: "Site origin configuration is unavailable or invalid.",
};
const transport = {
  access: "browser",
  method: "POST",
  maxBodyBytes: 32768,
  successStatus: 200,
  successDescription: "The saved version, including for a successful retry.",
  response: workspaceWriteReceipt,
  error: browserWriteError,
} as const;

export const practiceWrite = {
  ...transport,
  id: "writePlayerPractice",
  path: "/api/tournaments/{edition}/player/practice",
  request: practiceCommandSchema,
  summary:
    "Save or delete the signed-in player's practice record, or vote on a team map",
  description: `The mappool entry must be published and expectedContext must match its chart and mod policy. Save commands can retain up to 100 Solo practice attempts. Optional teamScores sets the Team best and average independently of Solo. Either score may be null and a supplied average cannot exceed a supplied best. A null teamScores uses the Solo calculation. Omitting teamScores preserves the current setting for the same map context and selected Mod. Feel is an optional integer from 1 to 10 and accepts the legacy inputs bad, normal and good as 1, 5 and 10. FM entries support three independently versioned variants. Omitting variant targets variant 1. An imported game ID may only be added to one active variant per player and entry. Team members can cast, switch or clear their own Ban or Pick vote. ${workspacePolicy}`,
  errors: {
    ...errors,
    400: "Invalid practice input or an FM variant on a non-FM entry.",
    404: "The workspace, published mappool entry, or record is unavailable.",
  },
  consumers: ["src/components/player-practice.tsx"],
} as const satisfies WriteApiOperation;

export const captainStrategyWrite = {
  ...transport,
  id: "saveCaptainStrategy",
  path: "/api/tournaments/{edition}/team/strategy",
  maxBodyBytes: 1024 * 1024,
  request: captainStrategyCommandSchema,
  summary: "Save the captain's private Ban/Pick plan for one fixture and pool",
  description:
    "Requires a direct browser session and the participating team's current captain in a published edition. Each map must belong to the selected published pool. Supply the observed opponent, pool version and plan version (0 for a new plan). Send includesLineups=true and provide ex and playerIds on every included map to replace the full plan. Each selected osu! user ID must identify a different member of the current team. EX excludes captains and Tier 1 players. Older clients can still save choices and notes for plans without lineups. Repeat the same request key and payload to confirm an uncertain save.",
  errors: {
    ...errors,
    400: "Invalid strategy, map selection, or lineup.",
    404: "The edition, fixture, opponent, or published pool is unavailable.",
    413: "The request is too large.",
    415: "A JSON request is required.",
  },
  consumers: ["src/components/captain-strategy.tsx"],
} as const satisfies WriteApiOperation;

export const practiceImportWrite = {
  ...transport,
  id: "previewPlayerPracticeImport",
  path: "/api/tournaments/{edition}/player/practice/import",
  maxBodyBytes: 1024,
  request: z.strictObject({
    poolId: z.uuid(),
    match: z.string().trim().min(1).max(250),
  }),
  response: z.strictObject({
    candidates: z.array(
      z.strictObject({
        entryId: z.uuid(),
        variant: z.literal(practiceVariants),
        mods: z.enum(fmPracticeMods).nullable(),
        score: z.number().int().nonnegative(),
        attempts: z
          .array(practiceAttemptSchema)
          .max(practiceAttemptLimit)
          .optional(),
        expectedVersion: z.number().int().nonnegative(),
        expectedContext: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    ),
  }),
  summary: "Match personal practice scores from an osu! multiplayer lobby",
  description:
    "Requires a direct browser session, eligibility for a writable player workspace and a published mappool. Fetches official MP history by numeric ID or osu.ppy.sh match link, then returns matching scores for the signed-in player. The client saves those scores with writePlayerPractice.",
  successDescription:
    "Matching entries and FM variants with their current version and chart context.",
  errors: {
    ...errors,
    400: "Invalid pool ID, match ID or match link.",
    404: "The workspace, published pool or official match is unavailable.",
    413: "The request or multiplayer history exceeded its size limit.",
    415: "A JSON request is required.",
    429: "The provider is busy or rate limited.",
    502: "The provider returned unavailable or incomplete match data.",
    503: "The provider is unavailable or the lookup timed out.",
  },
  consumers: ["src/components/practice-match-import.tsx"],
} as const satisfies WriteApiOperation;

export const availabilityWrite = {
  ...transport,
  id: "writePlayerAvailability",
  path: "/api/tournaments/{edition}/player/availability",
  request: timetableCommandSchema,
  summary: "Save the signed-in player's own season availability",
  description: `Each interval must end after it starts. Overlaps between different availability states are rejected. An omitted status means available. ${workspacePolicy}`,
  errors: { ...errors, 404: "The workspace is unavailable." },
  consumers: ["src/components/player-timetable.tsx"],
} as const satisfies WriteApiOperation;

export type WorkspaceWriteReceipt = z.infer<typeof workspaceWriteReceipt>;

export type WorkspaceWriteInput<
  Operation extends
    | typeof practiceWrite
    | typeof availabilityWrite
    | typeof captainStrategyWrite,
> = WithoutRequestKey<z.input<Operation["request"]>>;

type WithoutRequestKey<Input> = Input extends { requestKey: string }
  ? Omit<Input, "requestKey">
  : never;
