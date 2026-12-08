import { z } from "zod";
import { downloadMirrorSchema } from "./mappool-download";
import { matchVodUrl } from "./match-vod";
import { httpsLinkUrl } from "./https-link";
import {
  categories,
  difficultyConfigurations,
  mappoolBatchSelectionLimit,
  maxPlannedSlotsPerCategory,
  type BeatmapMetadata,
} from "./mappool-model";
import { skillsetTags } from "./mappool-skillsets";
import { candidateCategories, commentLength } from "./mappool-workbench-model";
import { defaultJsonBodyLimit } from "./request-body-limits";
import type { WriteApiOperation } from "./write-api-contract";

const confirmation = {
  confirmed: z.literal(true),
};
const versioned = {
  poolId: z.uuid(),
  expectedVersion: z.number().int().nonnegative(),
};
const name = z.string().trim().min(1).max(80);
const position = z.number().int().min(1).max(999);
const batchIds = z
  .array(z.uuid())
  .min(1)
  .max(mappoolBatchSelectionLimit)
  .refine((ids) => new Set(ids).size === ids.length);
const plannedSlotCountValue = z
  .number()
  .int()
  .min(0)
  .max(maxPlannedSlotsPerCategory);
export const plannedSlotCountsInput = z
  .strictObject({
    NM: plannedSlotCountValue.optional(),
    HD: plannedSlotCountValue.optional(),
    HR: plannedSlotCountValue.optional(),
    DT: plannedSlotCountValue.optional(),
    FM: plannedSlotCountValue.optional(),
    TB: plannedSlotCountValue.optional(),
  });
export const mappoolBatchRow = z
  .object({
    category: z.enum(categories),
    position,
    beatmap: z.string().trim().min(1).max(250),
    expectedMetadataFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  })
  .strict();
const mappoolRequest = z.discriminatedUnion("action", [
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("history_import"),
      sourceEdition: z.string().min(1).max(80),
      sourcePool: z.string().min(1).max(80),
      sourceFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
      sourceKeys: z
        .array(z.string().min(1).max(80))
        .min(1)
        .max(50)
        .refine((keys) => new Set(keys).size === keys.length),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("batch_import"),
      text: z.string().max(16000),
      category: z.enum(categories).nullable(),
      rows: z.array(mappoolBatchRow).min(1).max(50).optional(),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("batch_remove"),
      entryIds: batchIds,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("batch_move"),
      entryIds: batchIds,
      category: z.enum(categories),
      position,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("batch_refresh"),
      entryIds: batchIds,
    })
    .strict(),

  z
    .object({
      ...confirmation,
      action: z.literal("round_create"),
      stage: z.enum(["group", "knockout", "exhibition"]),
      name,
      position,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      action: z.literal("round_edit"),
      roundId: z.uuid(),
      expectedVersion: z.number().int().nonnegative(),
      name,
      position,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      action: z.literal("round_delete"),
      roundId: z.uuid(),
      expectedVersion: z.number().int().nonnegative(),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      action: z.literal("pool_create"),
      roundId: z.uuid(),
      name,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("pool_delete"),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("pool_settings"),
      name,
      referenceSr: z.number().nonnegative().nullable().optional(),
      plannedSlotCounts: plannedSlotCountsInput.optional(),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("pool_slot_counts"),
      plannedSlotCounts: plannedSlotCountsInput,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("pool_publish"),
      published: z.boolean(),
    })
    .strict(),
  z.strictObject({
    ...confirmation,
    ...versioned,
    action: z.literal("pool_showcase_recording"),
    vodUrl: matchVodUrl.nullable(),
  }),
  z.strictObject({
    ...confirmation,
    ...versioned,
    action: z.literal("pool_mappack"),
    mappackUrl: httpsLinkUrl.nullable(),
  }),
  z.strictObject({
    ...confirmation,
    ...versioned,
    action: z.literal("pool_selection_lock"),
    locked: z.boolean(),
  }),
  z.strictObject({
    ...confirmation,
    ...versioned,
    action: z.literal("pool_showcase"),
    userId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    enabled: z.boolean(),
  }),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("entry_save"),
      downloadMirror: downloadMirrorSchema.nullable().optional(),
      difficultyConfiguration: z
        .enum(difficultyConfigurations)
        .nullable()
        .default(null),
      expectedMetadataFingerprint: z
        .string()
        .regex(/^[a-f0-9]{64}$/)
        .optional(),
      entryId: z.uuid().nullable(),
      promoteBackupId: z.uuid().optional(),
      beatmap: z.string().trim().min(1).max(250),
      category: z.enum(categories),
      position,
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("entry_remove"),
      entryId: z.uuid(),
    })
    .strict(),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("entry_refresh"),
      entryId: z.uuid(),
    })
    .strict(),
  z.strictObject({
    ...confirmation,
    ...versioned,
    action: z.literal("entry_suggester_set"),
    entryId: z.uuid(),
    suggester: z
      .discriminatedUnion("source", [
        z.strictObject({
          source: z.literal("mappooler"),
          osuId: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        }),
        z.strictObject({
          source: z.literal("workbench"),
          candidateId: z.uuid(),
        }),
        z.strictObject({
          source: z.literal("manual"),
          username: z.string().trim().min(1).max(80),
        }),
      ])
      .nullable(),
  }),
  z.strictObject({
    ...confirmation,
    ...versioned,
    action: z.literal("entry_skillsets_set"),
    entryId: z.uuid(),
    tags: z
      .array(z.enum(skillsetTags))
      .max(skillsetTags.length)
      .refine((tags) => new Set(tags).size === tags.length),
    expectedSkillsetVersion: z.number().int().min(0).max(2147483647),
  }),
  z
    .object({
      ...confirmation,
      ...versioned,
      action: z.literal("reorder"),
      category: z.enum(categories),
      entryIds: z.array(z.uuid()).min(1).max(999),
    })
    .strict(),
]);

const roundIdsSchema = z
  .array(z.uuid())
  .max(500)
  .refine((ids) => new Set(ids).size === ids.length);
const commentCreate = z.strictObject({
  action: z.literal("comment"),
  requestId: z.uuid(),
  body: z.string().trim().min(1).max(commentLength),
});
const commentEdit = z.strictObject({
  action: z.literal("comment_edit"),
  commentId: z.uuid(),
  version: z.string().regex(/^\d+$/),
  body: z.string().trim().min(1).max(commentLength),
});
const commentDelete = z.strictObject({
  action: z.literal("comment_delete"),
  commentId: z.uuid(),
  version: z.string().regex(/^\d+$/),
});
export const draftMapCommentInput = z.discriminatedUnion("action", [
  commentCreate,
  commentEdit,
  commentDelete,
]);

export const slotBackupCommandInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("add"),
    beatmap: z.string().trim().min(1).max(250),
  }),
  z.strictObject({
    action: z.literal("add_batch"),
    beatmaps: z.array(z.string().trim().min(1).max(250)).min(1).max(20),
  }),
  z.strictObject({
    action: z.literal("remove"),
    backupId: z.uuid(),
  }),
]);

export const selectionCommandInput = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("delete"),
    ...confirmation,
    candidateId: z.uuid(),
    expectedCategory: z.enum(candidateCategories),
    expectedCommentCount: z.number().int().nonnegative(),
  }),
  z
    .object({
      action: z.literal("skillsets"),
      candidateId: z.uuid(),
      tags: z
        .array(z.enum(skillsetTags))
        .max(skillsetTags.length)
        .refine((tags) => new Set(tags).size === tags.length),
      expectedVersion: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    })
    .strict(),
  z
    .object({
      action: z.literal("assign_rounds"),
      candidateId: z.uuid(),
      roundIds: roundIdsSchema,
      expectedRoundIds: roundIdsSchema,
    })
    .strict(),
  commentEdit.extend({ candidateId: z.uuid() }),
  commentDelete.extend({ candidateId: z.uuid() }),
  z
    .object({
      action: z.literal("classify"),
      candidateId: z.uuid(),
      category: z.enum(candidateCategories),
      expectedCategory: z.enum(candidateCategories),
    })
    .strict(),
  z
    .object({
      action: z.literal("add"),
      category: z.enum(candidateCategories).default("unassigned"),
      roundIds: roundIdsSchema.default([]),
      rows: z
        .array(
          z
            .object({
              beatmapId: z
                .number()
                .int()
                .positive()
                .max(Number.MAX_SAFE_INTEGER),
              fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
            })
            .strict(),
        )
        .min(1)
        .max(50)
        .refine(
          (rows) => new Set(rows.map((r) => r.beatmapId)).size === rows.length,
        ),
    })
    .strict(),
  commentCreate.extend({ candidateId: z.uuid() }),
]);

export const singleBeatmapPreviewInput = z.strictObject({
  beatmap: z.string().trim().min(1).max(250),
  difficultyConfiguration: z
    .enum(difficultyConfigurations)
    .nullable()
    .default(null),
});

export const batchBeatmapPreviewInput = z.strictObject({
  ...versioned,
  text: z.string().max(16000),
  category: z.enum(categories).nullable().default("NM"),
});

export const candidatePreviewInput = z.strictObject({
  text: z.string().max(16000),
  category: z.enum(candidateCategories).default("unassigned"),
});

const number = z.number();
const text = z.string();
const ruleset = z.enum(["osu", "taiko", "fruits", "mania"]);
const configuration = z.enum(difficultyConfigurations);
const difficultyStats = {
  ar: number.nullable(),
  od: number.nullable(),
  cs: number.nullable(),
  hp: number.nullable(),
};
const attributes = z.object({
  configuration,
  mods: z.array(text),
  ruleset,
  stars: number,
  maxCombo: number.nullable(),
  values: z.record(text, number),
  fetchedAt: text,
});
const beatmapMetadata = z.object({
  setId: number,
  title: text,
  artist: text,
  difficulty: text,
  mapper: text,
  stars: number,
  bpm: number,
  duration: number,
  status: text.optional(),
  checksum: text.nullable().optional(),
  mode: ruleset.optional(),
  ar: difficultyStats.ar.optional(),
  od: difficultyStats.od.optional(),
  cs: difficultyStats.cs.optional(),
  hp: difficultyStats.hp.optional(),
  attributes: attributes.optional(),
  difficultySnapshot: z
    .object({
      beatmapId: number,
      ruleset,
      checksum: text.nullable(),
      fetchedAt: text,
      base: z.object({
        ...difficultyStats,
        stars: number.nullable(),
        bpm: number.nullable(),
        duration: number.nullable(),
      }),
      variants: z.partialRecord(configuration, attributes),
    })
    .optional(),
}) satisfies z.ZodType<BeatmapMetadata>;

export const beatmapPreviewResponse = z.object({
  beatmapId: number,
  metadata: beatmapMetadata,
  fetchedAt: text,
  fingerprint: text,
});

const rowResult = {
  line: number,
  beatmapId: number.nullable(),
  error: text.nullable(),
  snapshot: beatmapPreviewResponse.nullable(),
};
export const mappoolBatchPreviewResponse = z.object({
  poolId: z.uuid(),
  version: number,
  rows: z.array(
    z.object({
      ...rowResult,
      category: z.enum(categories).nullable(),
      position: number.nullable(),
      warning: text.nullable(),
    }),
  ),
});

export const candidatePreviewResponse = z.object({
  rows: z.array(
    z.object({
      ...rowResult,
      input: text,
      status: z.enum(["ready", "duplicate", "invalid", "failed"]),
    }),
  ),
});

export const selectionReceipt = z.object({
  added: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export const slotBackupItemResponse = z.object({
  id: z.uuid(),
  beatmapId: number,
  metadata: beatmapMetadata,
  metadataFetchedAt: text,
  addedById: number,
  addedByName: text,
  createdAt: text,
});

export const slotBackupMutationResponse = z.object({
  added: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  backups: z.array(slotBackupItemResponse),
});

export type MappoolBatchPreview = z.output<typeof mappoolBatchPreviewResponse>;
export type CandidatePreview = z.output<typeof candidatePreviewResponse>;
export type SelectionReceipt = z.output<typeof selectionReceipt>;

const browserPost = {
  method: "POST",
  access: "browser",
  successStatus: 200,
} as const;
const editionPath = "/api/admin/tournaments/{edition}";
const commonErrors = {
  401: "An active browser session is required.",
  403: "Origin, authentication channel, or edition capability rejected.",
  404: "The edition or requested resource was not found.",
  500: "Unexpected failure.",
  503: "Site or osu! provider configuration is unavailable.",
};
const lookupErrors = {
  ...commonErrors,
  429: "The lookup budget or refresh rate limit was reached.",
  502: "osu! returned unavailable or incomplete metadata.",
  504: "The osu! lookup timed out.",
};

export const changeMappoolWrite = {
  ...browserPost,
  id: "changeMappool",
  path: `${editionPath}/mappools`,
  maxBodyBytes: defaultJsonBodyLimit,
  request: mappoolRequest,
  summary: "Manage rounds and official mappools",
  description:
    "Requires manage_mappools and explicit confirmation. Existing pool and round edits check their current version. Unpublished, unlocked draft pools without fixture, result, or replay dependencies can be deleted while retaining the round, selection workbench candidates, and audit history. Batch imports resolve slots from the pasted text and load official metadata before saving. A null category requires an explicit slot per map. When preview rows are supplied, the slots and official metadata fingerprints must still match. An entry_save with promoteBackupId consumes that backup and keeps the replaced official map in the same slot's backup list. Historical imports check the source fingerprint. Publication and map edits enforce the current pool and fixture locks. Exhibition pools can change public visibility even after a completed fixture locks their maps. A Mappack download URL can be saved before or after publication. A Showcase recording URL requires a published pool. Both links can be updated on pools locked by completed fixtures. Private suggester attribution uses a current Mappooler, a workbench candidate for the same edition and beatmap, or a manually entered name. Selection locking and Showcase access require configure_tournament. Grants apply to one eligible Streamer and the confirmed, locked, unpublished pool version. Replay access starts disabled and can be changed on an existing grant.",
  successDescription: "The current staff mappool workspace.",
  response: { readResource: "mappoolWorkspace" },
  errors: {
    ...lookupErrors,
    400: "Invalid command, source, slot, or round configuration.",
    409: "A stale version, changed metadata, conflicting slot, or pool lock prevents the change.",
  },
  consumers: [
    "src/components/exhibition-pool-import.tsx",
    "src/components/mappool-batch.tsx",
    "src/components/mappool-editor.tsx",
    "src/components/mappool-suggester.tsx",
    "src/components/mappool-workbench.tsx",
    "src/components/round-manager.tsx",
  ],
} as const satisfies WriteApiOperation;

export const previewMappoolWrite = {
  ...browserPost,
  id: "previewMappool",
  path: `${editionPath}/mappools/preview`,
  maxBodyBytes: 20000,
  request: z.union([singleBeatmapPreviewInput, batchBeatmapPreviewInput]),
  summary: "Preview an official beatmap or a batch of pool slots",
  description:
    "Requires manage_mappools. A beatmap ID or canonical difficulty URL returns its verified snapshot. A body with text selects the batch branch and requires an editable pool and its current version. The batch reports per-row errors and warnings. Previewing makes no pool or audit changes.",
  successDescription: "A single beatmap snapshot or the batch preview.",
  response: z.union([beatmapPreviewResponse, mappoolBatchPreviewResponse]),
  errors: {
    ...lookupErrors,
    400: "Invalid beatmap input or batch rows.",
    409: "The pool version is stale or the pool is locked.",
  },
  consumers: ["src/components/mappool-editor.tsx"],
} as const satisfies WriteApiOperation;

export const changeMappoolWorkbenchWrite = {
  ...browserPost,
  id: "changeMappoolWorkbench",
  path: `${editionPath}/mappool-workbench`,
  maxBodyBytes: defaultJsonBodyLimit,
  request: z.union([
    candidatePreviewInput.extend({ action: z.literal("preview") }).loose(),
    selectionCommandInput,
  ]),
  summary: "Preview and manage private selection candidates",
  description:
    "Requires select_mappools. Preview consumes provider budget without changing candidates. Candidate changes validate the submitted fingerprints or expected category, rounds or version as applicable. Candidate deletion requires authorship or manage_mappools and checks the comment count. Comment edits and deletion require authorship. Replaying an identical comment request ID returns a skipped count without adding another comment.",
  successDescription:
    "Per-row preview results or counts for a completed change.",
  response: z.union([candidatePreviewResponse, selectionReceipt]),
  errors: {
    ...lookupErrors,
    400: "Invalid preview, command, or cross-edition round reference.",
    409: "A stale value, changed preview, archive lock, duplicate, capacity limit, or conflicting request ID prevents the change.",
  },
  consumers: ["src/components/mappool-workbench.tsx"],
} as const satisfies WriteApiOperation;

export const changeDraftMappoolDiscussionWrite = {
  ...browserPost,
  id: "changeDraftMappoolDiscussion",
  path: `${editionPath}/mappools/entries/{entryId}/beatmaps/{beatmapId}/comments`,
  parameters: { entryId: z.uuid(), beatmapId: z.string().regex(/^[1-9]\d*$/) },
  maxBodyBytes: defaultJsonBodyLimit,
  request: draftMapCommentInput,
  summary: "Comment on a beatmap in a managed mappool",
  description:
    "Requires select_mappools and a saved slot with this beatmap in the edition. Draft and published pools share the same private discussion. Comments are shared with selection candidates with the same beatmap ID in this edition. Authors can edit and delete their own comments using the current version.",
  successDescription: "Counts for the completed change.",
  response: selectionReceipt,
  errors: {
    ...lookupErrors,
    400: "Invalid comment command.",
    404: "The slot or owned comment was not found.",
    409: "A stale version, archive lock, comment limit or request ID conflict prevents the change.",
  },
  consumers: [
    "src/components/draft-mappool-discussion.tsx",
    "src/components/mappool-discussion-panel.tsx",
  ],
} as const satisfies WriteApiOperation;

export const changeMappoolSlotDiscussionWrite = {
  ...browserPost,
  id: "changeMappoolSlotDiscussion",
  path: `${editionPath}/mappools/pools/{poolId}/slots/{category}/{position}/comments`,
  parameters: {
    poolId: z.uuid(),
    category: z.enum(categories),
    position: z.string().regex(/^[1-9]\d{0,2}$/),
  },
  maxBodyBytes: defaultJsonBodyLimit,
  request: draftMapCommentInput,
  summary: "Comment on a slot in a managed mappool",
  description:
    "Requires select_mappools and a saved or planned slot in the edition mappool. Slot comments stay attached to the edition, pool, category and position when the beatmap in the slot changes. Authors can edit and delete their own comments using the current version.",
  successDescription: "Counts for the completed change.",
  response: selectionReceipt,
  errors: {
    ...lookupErrors,
    400: "Invalid comment command.",
    404: "The slot or owned comment was not found.",
    409: "A stale version, archive lock, comment limit or request ID conflict prevents the change.",
  },
  consumers: [
    "src/components/draft-mappool-discussion.tsx",
    "src/components/mappool-discussion-panel.tsx",
  ],
} as const satisfies WriteApiOperation;

export const changeMappoolSlotBackupsWrite = {
  ...browserPost,
  id: "changeMappoolSlotBackups",
  path: `${editionPath}/mappools/pools/{poolId}/slots/{category}/{position}/backups`,
  parameters: {
    poolId: z.uuid(),
    category: z.enum(categories),
    position: z.string().regex(/^[1-9]\d{0,2}$/),
  },
  maxBodyBytes: defaultJsonBodyLimit,
  request: slotBackupCommandInput,
  summary: "Manage private backup beatmaps for a mappool slot",
  description:
    "Requires manage_mappools and an unlocked saved or planned slot in the edition mappool. Backups are stored separately from official pool entries, never replace or publish official maps, and reject duplicate beatmaps in the same slot.",
  successDescription: "Counts and the updated backup list for the slot.",
  response: slotBackupMutationResponse,
  errors: {
    ...lookupErrors,
    400: "Invalid backup command or beatmap input.",
    404: "The slot or backup entry was not found.",
    409: "A duplicate beatmap, backup limit, archive lock, or pool lock prevents the change.",
  },
  consumers: [
    "src/components/draft-mappool-discussion.tsx",
    "src/components/comment-bid-preview.tsx",
  ],
} as const satisfies WriteApiOperation;
