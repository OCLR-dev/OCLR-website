import { z } from "zod";
import { REPLAY_BEATMAP_MAX_BYTES } from "./replay-model";
import { replayWriteCommand } from "./replay-write-contract";
import type { WriteApiOperation } from "./write-api-contract";

export const beatmapCacheMirrorIds = [
  "saved",
  "beatconnect",
  "sayobot",
  "catboy",
] as const;
const mirrorId = z.enum(beatmapCacheMirrorIds);
export const beatmapCacheStatus = z.strictObject({
  version: z.number().int().nonnegative(),
  mirrors: z.array(z.strictObject({ id: mirrorId, name: z.string() })),
  package: z
    .strictObject({
      source: z.enum(["mirror", "upload"]),
      size: z.number().int().positive().max(REPLAY_BEATMAP_MAX_BYTES),
      cachedAt: z.iso.datetime(),
    })
    .nullable(),
});

export const beatmapCacheWrite = {
  id: "changeMappoolBeatmapCache",
  path: "/api/admin/tournaments/{edition}/mappools/entries/{entryId}/beatmap-cache",
  method: "POST",
  parameters: { entryId: z.uuid() },
  access: "browser",
  requestMediaType: "multipart/form-data",
  maxBodyBytes: REPLAY_BEATMAP_MAX_BYTES + 16384,
  request: z.discriminatedUnion("action", [
    replayWriteCommand.extend({ action: z.literal("sync"), mirror: mirrorId }),
    replayWriteCommand.extend({
      action: z.literal("upload"),
      file: z.file().max(REPLAY_BEATMAP_MAX_BYTES),
    }),
    replayWriteCommand.extend({ action: z.literal("remove") }),
  ]),
  summary: "Manage a mappool entry's cached beatmap package",
  description:
    "Requires current edition-scoped manage_mappools access and an operational edition. Send expectedVersion as a decimal integer and confirmed as the literal true. Sync identifies an approved saved or built-in mirror by ID. Upload sends one .osz. Changes are versioned and audited. Published pools can serve the cached package for a preferred replay or an automatic beatmap preview.",
  successStatus: 200,
  successDescription:
    "The current pool version, available mirror choices and saved cache status.",
  response: beatmapCacheStatus,
  errors: {
    400: "Invalid multipart fields or confirmation.",
    401: "An authenticated browser session is required.",
    403: "Origin, browser session, or edition mappool management permission rejected.",
    404: "No matching edition and map entry.",
    409: "The pool version, selected mirror, or operational state changed.",
    413: "The package or multipart request exceeds its byte limit.",
    415: "Expected multipart/form-data.",
    422: "The package, archive, difficulty, or mirror destination could not be validated.",
    429: "The service is busy or the mirror rate limited the request.",
    500: "Unexpected failure.",
    502: "The mirror failed to return the archive.",
    503: "Private storage or archive validation is unavailable.",
    504: "The download or upload was interrupted.",
    507: "The beatmap cache reached its storage limit.",
  },
  consumers: ["src/components/mappool-beatmap-cache.tsx"],
} as const satisfies WriteApiOperation;

export type BeatmapCacheStatus = z.infer<typeof beatmapCacheStatus>;
export type BeatmapCacheCommand = z.infer<typeof beatmapCacheWrite.request>;

export const archiveBeatmapCacheWrite = {
  ...beatmapCacheWrite,
  id: "changeArchiveBeatmapCache",
  path: "/api/admin/tournaments/{edition}/mappools/archive/{beatmapId}/beatmap-cache",
  parameters: { beatmapId: z.string().regex(/^[1-9]\d{0,9}$/) },
  summary: "Manage a published historical beatmap's cached package",
  description:
    "Requires edition-scoped manage_mappools access. Send the cache expectedVersion as a decimal integer and confirmed as true. Sync fetches from a built-in mirror for the published archive's beatmapset ID (or official BID lookup when static archive metadata omits the set ID), defaulting to Catboy with fallback to the other built-in mirrors. Upload supplies a publicly shareable OSZ. Changes are audited and affect all occurrences of this BID in the published archive.",
  successDescription:
    "Current cache version, available built-in mirrors and saved package status.",
  errors: {
    ...beatmapCacheWrite.errors,
    404: "No matching published archive entry.",
    409: "Cache version, map identity or mirror availability changed.",
  },
} as const satisfies WriteApiOperation;
