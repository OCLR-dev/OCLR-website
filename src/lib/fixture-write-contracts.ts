import { fixtureStatuses } from "./fixture-status";
import { z } from "zod";
import {
  groupConfigurationInputSchema,
  scoringRulesSchema,
  standingsRulesSchema,
  validTimeZone,
} from "./competition-model";
import { exhibitionNamesSchema } from "./exhibition-sides";
import {
  forceDeleteCountKeys,
  type FixtureForceDeletePreview,
} from "./fixture-force-delete-model";
import { refereePolicySchema } from "./referee-model";
import { refereeKeyRuleItemsSchema } from "./referee-key-rules-model";
import {
  defaultJsonBodyLimit,
  fixtureBulkPublishLimit,
  knockoutDeletionLimit,
} from "./request-body-limits";
import type { WriteApiOperation } from "./write-api-contract";

const confirmation = {
  confirmed: z.literal(true),
};
const groupScheduleFields = {
  stageId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
  roundId: z.uuid(),
  startDate: z.iso
    .date()
    .describe("Inclusive first date in the edition time zone."),
  endDate: z.iso
    .date()
    .describe(
      "Inclusive last date in the edition time zone, on or after the start date.",
    ),
  times: z
    .array(z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/))
    .min(1)
    .max(3)
    .refine((times) => new Set(times).size === times.length)
    .describe("Local edition start times in HH:mm."),
};
export const groupSchedulePreviewInput = z.strictObject({
  ...groupScheduleFields,
  action: z.literal("preview_group_schedule"),
});
export const groupSchedulePreviewResponse = z.object({
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  timeZone: z.string(),
  matches: z.array(
    z.object({
      group: z.string(),
      homeTeamId: z.uuid(),
      awayTeamId: z.uuid(),
      scheduledAt: z.iso.datetime(),
      position: z.number().int(),
    }),
  ),
});
export type GroupSchedulePreview = z.infer<typeof groupSchedulePreviewResponse>;
const playoffTimeZone = z.string().trim().max(80).refine(validTimeZone);
const playoffStart = z.iso.datetime({ offset: true });
const knockoutFields = {
  schedule: z
    .strictObject({
      timeZone: playoffTimeZone,
      matches: z
        .array(
          z.strictObject({
            label: z.string().min(1).max(100),
            scheduledAt: playoffStart,
          }),
        )
        .min(1)
        .max(64),
    })
    .optional(),
  stageId: z.uuid(),
  pairs: z
    .array(z.tuple([z.string().min(1).max(60), z.string().min(1).max(60)]))
    .min(1)
    .max(2),
  roundIds: z.array(z.uuid()).min(3).max(6),
  poolIds: z.array(z.uuid()).length(3).optional(),
};
const knockoutFingerprint = z.string().regex(/^[a-f0-9]{64}$/);
export const knockoutPreviewInput = z.strictObject({
  ...knockoutFields,
  action: z.literal("preview_knockout"),
});
const knockoutSlot = z.union([
  z.object({
    stageId: z.uuid(),
    groupKey: z.string(),
    groupName: z.string(),
    rank: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    teamId: z.uuid().nullable(),
  }),
  z.object({ match: z.string(), outcome: z.enum(["winner", "loser"]) }),
]);
export const knockoutPreviewResponse = z.object({
  fingerprint: knockoutFingerprint,
  matches: z.array(
    z.object({
      label: z.string(),
      lane: z.enum(["upper", "lower", "final"]),
      wave: z.number().int().nonnegative(),
      mappoolId: z.uuid().optional(),
      scheduledAt: playoffStart.optional(),
      roundId: z.uuid(),
      position: z.number().int().positive(),
      home: knockoutSlot,
      away: knockoutSlot,
    }),
  ),
});
export type KnockoutPreview = z.infer<typeof knockoutPreviewResponse>;
const fixtureFields = {
  label: z.string().trim().min(1).max(100),
  roundId: z.uuid(),
  homeTeamId: z.uuid().nullable(),
  awayTeamId: z.uuid().nullable(),
  exhibitionNames: exhibitionNamesSchema.nullable().optional(),
  scheduledAt: z.iso.datetime({ offset: true }).nullable(),
  timeZone: z.string().trim().max(80).refine(validTimeZone),
  status: z.enum(fixtureStatuses),
  mappoolId: z.uuid().nullable(),
  position: z.number().int().min(1).max(999),
  homeSourceId: z.uuid().nullable(),
  homeSourceOutcome: z.enum(["winner", "loser"]).nullable(),
  awaySourceId: z.uuid().nullable(),
  awaySourceOutcome: z.enum(["winner", "loser"]).nullable(),
};
const refereeIdsSchema = z
  .array(z.number().int().positive().max(Number.MAX_SAFE_INTEGER))
  .max(50)
  .refine((ids) => new Set(ids).size === ids.length);
const deletionTarget = z.strictObject({
  fixtureId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
  expectedAssignmentRevision: z.number().int().nonnegative(),
});
export const fixtureCommandInput = z.discriminatedUnion("action", [
  z.strictObject({
    ...knockoutFields,
    ...confirmation,
    action: z.literal("create_knockout"),
    expectedFingerprint: knockoutFingerprint,
  }),
  z.strictObject({
    ...confirmation,
    action: z.literal("schedule_knockout"),
    timeZone: playoffTimeZone,
    targets: z
      .array(
        z.strictObject({
          fixtureId: z.uuid(),
          expectedVersion: z.number().int().nonnegative(),
          scheduledAt: playoffStart,
        }),
      )
      .min(1)
      .max(64)
      .refine(
        (rows) =>
          new Set(rows.map((row) => row.fixtureId)).size === rows.length,
      ),
  }),
  z.strictObject({
    ...confirmation,
    action: z.literal("delete_knockout"),
    knockoutStageId: z.uuid(),
    targets: z
      .array(deletionTarget)
      .min(1)
      .max(knockoutDeletionLimit)
      .refine(
        (rows) =>
          new Set(rows.map((row) => row.fixtureId)).size === rows.length,
      ),
  }),
  z.strictObject({
    ...confirmation,
    action: z.literal("resolve_knockout_seeds"),
    knockoutStageId: z.uuid(),
  }),
  z.strictObject({
    ...confirmation,
    ...groupScheduleFields,
    action: z.literal("create_group_schedule"),
    expectedFingerprint: groupSchedulePreviewResponse.shape.fingerprint,
  }),
  z
    .object({
      ...confirmation,
      action: z.literal("force_delete"),
      ...deletionTarget.shape,
      expectedDeletionFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      confirmationLabel: z.string().min(1).max(100),
      testFixtureConfirmed: z.literal(true),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      action: z.literal("delete"),
      ...deletionTarget.shape,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      action: z.literal("stage_groups"),
      stageId: z.uuid(),
      expectedVersion: z.number().int().nonnegative(),
      configuration: groupConfigurationInputSchema.nullable(),
      published: z.boolean(),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...fixtureFields,
      refereeIds: refereeIdsSchema.default([]),
      action: z.literal("create"),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...fixtureFields,
      action: z.literal("edit"),
      fixtureId: z.uuid(),
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      action: z.literal("publish"),
      fixtureId: z.uuid(),
      expectedVersion: z.number().int().nonnegative(),
      published: z.boolean(),
    })
    .strict(),
  z.strictObject({
    ...confirmation,
    action: z.literal("bulk_publish"),
    targets: z
      .array(
        z.strictObject({
          fixtureId: z.uuid(),
          expectedVersion: z.number().int().nonnegative(),
        }),
      )
      .min(1)
      .max(fixtureBulkPublishLimit)
      .refine(
        (rows) =>
          new Set(rows.map((row) => row.fixtureId)).size === rows.length,
      ),
  }),
  z
    .object({
      ...confirmation,
      action: z.literal("round_rules"),
      roundId: z.uuid(),
      expectedVersion: z.number().int().nonnegative(),
      expectedRefereePolicyRevision: z.number().int().nonnegative().optional(),
      scoringRules: scoringRulesSchema.partial({ version: true }).nullable(),
      standingsRules: standingsRulesSchema
        .partial({ version: true })
        .nullable(),
    })
    .strict(),
]);

const assignmentInput = z
  .object({
    expectedAssignmentRevision: z.number().int().nonnegative(),
    refereeIds: refereeIdsSchema,
  })
  .strict();

const roundRefereePolicyCommandSchema = z
  .object({
    expectedRevision: z.number().int().nonnegative(),
    policy: refereePolicySchema,
    expectedDraft: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    seriesChange: z
      .object({
        bestOf: z
          .number()
          .int()
          .min(1)
          .max(197)
          .refine((value) => value % 2 === 1),
        expectedRoundVersion: z.number().int().nonnegative(),
      })
      .strict()
      .optional(),
  })
  .strict();

const roundKeyRulesCommandSchema = z
  .object({
    expectedRevision: z.number().int().nonnegative(),
    items: refereeKeyRuleItemsSchema,
  })
  .strict();

export const forceDeletePreviewInput = z.strictObject({
  action: z.literal("preview_force_delete"),
  fixtureId: z.uuid(),
});

export const forceDeletePreviewResponse = z.object({
  fixtureId: z.uuid(),
  label: z.string(),
  version: z.number().int().nonnegative(),
  assignmentRevision: z.number().int().nonnegative(),
  fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  blocker: z
    .enum(["official_result", "bracket", "published_statistics"])
    .nullable(),
  counts: z.record(
    z.enum(forceDeleteCountKeys),
    z.number().int().nonnegative(),
  ),
}) satisfies z.ZodType<FixtureForceDeletePreview>;

const browser = {
  access: "browser",
  successStatus: 200,
  maxBodyBytes: defaultJsonBodyLimit,
} as const;
const base = "/api/admin/tournaments/{edition}";
const commonErrors = {
  401: "An active browser session is required.",
  403: "Origin, authentication channel, or edition capability rejected.",
  404: "The edition or requested fixture or round was not found.",
  500: "Unexpected failure.",
  503: "Site origin configuration is unavailable or invalid.",
};

export const changeFixturesWrite = {
  ...browser,
  id: "changeFixtures",
  path: `${base}/matches`,
  method: "POST",
  request: z.union([
    forceDeletePreviewInput,
    groupSchedulePreviewInput,
    knockoutPreviewInput,
    fixtureCommandInput,
  ]),
  summary: "Manage fixtures, group assignments and round rules",
  description:
    "Requires manage_fixtures. The group schedule preflight returns new match pairings, Saturday and Sunday times within the inclusive edition-local date range, and a fingerprint. Each team can receive at most one match per edition-local day, including existing non-cancelled fixtures. Confirmation creates unpublished fixtures atomically from the same saved group and schedule snapshot. For a configured playoff draw supply one existing roundId and poolId per shared pool stage, in configuration order. An optional schedule binds the edition time zone and every match start to preview and creation. schedule_knockout updates the selected fixture times together after checking versions, availability and dependencies. Other draws take one roundId per wave. delete_knockout atomically deletes selected unused, unpublished fixtures within one knockout stage, checking both revisions and preserving all unselected dependents. The force-delete preflight returns a versioned fingerprint, counts and any blocker. Force deletion requires that fingerprint, both fixture and assignment revisions, the exact label and explicit test-fixture confirmation. Approved result history, bracket dependents and published statistics are protected.",
  successDescription:
    "The staff fixture workspace, group schedule preview or force-delete preflight.",
  response: {
    anyOf: [
      forceDeletePreviewResponse,
      groupSchedulePreviewResponse,
      knockoutPreviewResponse,
      { readResource: "staffFixtures" },
    ],
  },
  errors: {
    ...commonErrors,
    400: "Invalid fixture fields, round or group rules, command, or deletion confirmation.",
    409: "The revision, publication state, dependency fingerprint, or a protected record prevents the change.",
  },
  consumers: [
    "src/components/competition-settings.tsx",
    "src/components/fixture-manager.tsx",
    "src/components/force-fixture-delete.tsx",
    "src/components/group-scheduler.tsx",
    "src/components/knockout-scheduler.tsx",
    "src/components/playoff-scheduler.tsx",
    "src/components/knockout-delete.tsx",
    "src/components/stage-groups.tsx",
  ],
} as const satisfies WriteApiOperation;

export const assignFixtureRefereesWrite = {
  ...browser,
  id: "assignFixtureReferees",
  path: `${base}/matches/{fixtureId}/referees`,
  method: "PATCH",
  parameters: { fixtureId: z.uuid() },
  request: assignmentInput,
  summary: "Replace the referee assignment list for a fixture",
  description:
    "Requires manage_fixtures and the current assignment revision. The list can be empty. The transaction rechecks that all distinct referees are eligible for the edition. The assignment revision is separate from the fixture and result versions.",
  successDescription: "The current staff fixture workspace.",
  response: { readResource: "staffFixtures" },
  errors: {
    ...commonErrors,
    400: "Invalid assignment revision or ineligible referee IDs.",
    409: "The assignment revision or edition state prevents the change.",
  },
  consumers: ["src/components/referee-assignment.tsx"],
} as const satisfies WriteApiOperation;

export const roundRefereePolicyWrite = {
  ...browser,
  id: "saveRoundRefereePolicy",
  path: `${base}/rounds/{roundId}/referee-policy`,
  method: "POST",
  parameters: { roundId: z.uuid() },
  request: roundRefereePolicyCommandSchema,
  summary:
    "Save a round referee policy and optionally change its best-of series",
  description:
    "Requires manage_fixtures and the current policy revision. A pending copy requires confirmation of its draft and target map slots using expectedDraft. An optional series change includes the current round version and an odd best-of value. Policy and scoring updates commit together. Started or protected fixtures constrain changes.",
  successDescription:
    "Saved policy, series, policy revision and round version.",
  response: z.object({
    revision: z.number().int().nonnegative(),
    policy: refereePolicySchema,
    series: scoringRulesSchema.shape.series.nullable(),
    roundVersion: z.number().int().nonnegative(),
  }),
  errors: {
    ...commonErrors,
    400: "Invalid policy, round ID, best-of, or incompatible round configuration.",
    409: "The policy or round revision changed, or an active or protected fixture prevents the change.",
  },
  consumers: ["src/components/round-referee-policy.tsx"],
} as const satisfies WriteApiOperation;

export type RoundRefereePolicyReceipt = z.output<
  typeof roundRefereePolicyWrite.response
>;

export const roundKeyRulesWrite = {
  ...browser,
  id: "saveRoundKeyRules",
  path: `${base}/rounds/{roundId}/key-rules`,
  method: "POST",
  parameters: { roundId: z.uuid() },
  request: roundKeyRulesCommandSchema,
  summary: "Save the ordered referee key rules for a round",
  description:
    "Requires manage_fixtures and the current key-rules revision. Stores human-readable quick-reference items shown in the Referee Panel widget for fixtures in this round without altering BO/BP policies or match records.",
  successDescription: "Saved key rules revision and ordered items.",
  response: z.object({
    revision: z.number().int().nonnegative(),
    items: refereeKeyRuleItemsSchema,
  }),
  errors: {
    ...commonErrors,
    400: "Invalid key rules payload or round ID.",
    409: "The key rules revision changed or the edition is archived.",
  },
  consumers: ["src/components/round-key-rules-editor.tsx"],
} as const satisfies WriteApiOperation;

export type RoundKeyRulesReceipt = z.output<typeof roundKeyRulesWrite.response>;

export const organizerKeyRulesTemplateWrite = {
  ...browser,
  id: "saveOrganizerKeyRulesTemplate",
  path: `${base}/key-rules-template`,
  method: "POST",
  request: roundKeyRulesCommandSchema.extend(confirmation),
  summary: "Save an edition's organizer key rules template",
  description:
    "Requires manage_fixtures, explicit confirmation and the current template revision. Updating the template leaves each round's saved key rules intact.",
  successDescription: "Saved template revision and ordered items.",
  response: roundKeyRulesWrite.response,
  errors: {
    ...commonErrors,
    400: "Invalid template payload or missing confirmation.",
    409: "The organizer template revision changed or the edition is archived.",
  },
  consumers: ["src/components/round-key-rules-editor.tsx"],
} as const satisfies WriteApiOperation;
