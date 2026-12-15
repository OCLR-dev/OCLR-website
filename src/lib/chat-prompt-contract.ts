import { z } from "zod";
import type { WriteApiOperation } from "./write-api-contract";

export const chatPromptLimit = 3000;
export const defaultChatOutputTokens = 2048;
export const maximumChatOutputTokens = 16384;
const outputTokens = z.number().int().min(1).max(maximumChatOutputTokens);
const revision = z.number().int().min(0).max(2147483647);

export const updateChatPromptWrite = {
  id: "updateChatPrompt",
  path: "/api/admin/settings/chat",
  method: "PATCH",
  access: "browser",
  maxBodyBytes: 20000,
  request: z.strictObject({
    prompt: z
      .string()
      .max(chatPromptLimit)
      .trim()
      .refine((prompt) => !prompt.includes("\0")),
    maxOutputTokens: outputTokens.optional(),
    expectedRevision: revision.max(2147483646),
  }),
  summary: "Update the sitewide Liru chat settings",
  description:
    "Requires a local browser session and global configure_tournament permission. A blank prompt restores the built-in behavior. maxOutputTokens sets the limit for subsequent replies. Omitting it preserves the saved limit and the original prompt-only response shape. A stale revision is rejected and unchanged saves do not create audit events.",
  successStatus: 200,
  successDescription:
    "The saved prompt and revision, plus the output limit when requested.",
  successHeaders: { "Cache-Control": z.literal("no-store") },
  response: z.strictObject({
    prompt: z.string().max(chatPromptLimit),
    maxOutputTokens: outputTokens.optional(),
    revision,
  }),
  errors: {
    400: "Invalid prompt, output token limit or revision.",
    401: "A signed-in website session is required.",
    403: "Origin, authentication channel or required permission rejected.",
    409: "The current prompt revision differs from the supplied revision.",
    413: "The request body exceeds the allowed size.",
    415: "JSON is required.",
    500: "Unexpected failure.",
    503: "Site origin configuration is unavailable or invalid.",
  },
  consumers: ["src/components/site-chat-prompt-form.tsx"],
} as const satisfies WriteApiOperation;

const artworkIssue = z.strictObject({
  stage: z.enum(["download", "decode", "vision", "legacy"]),
  reason: z.string().max(64),
  skipped: z.boolean(),
  upstreamStatus: z.number().int().optional(),
});
export type ArtworkIssue = z.infer<typeof artworkIssue>;
const artworkReport = z.strictObject({
  retryOnly: z.boolean(),
  skipped: z.number().int().nonnegative(),
  issues: z
    .array(artworkIssue.extend({ edition: z.string(), image: z.string() }))
    .max(100),
});
export type ArtworkReport = z.infer<typeof artworkReport>;

export const chatIndexStatusSchema = z
  .strictObject({
    status: z.enum(["running", "complete", "partial", "failed"]),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime().nullable(),
    updated: z.number().int().nonnegative(),
    removed: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
    pending: z.number().int().nonnegative(),
    artwork: artworkReport.nullable(),
  })
  .nullable();

export type ChatIndexStatus = z.infer<typeof chatIndexStatusSchema>;

export const syncChatIndexWrite = {
  id: "syncChatIndex",
  path: "/api/admin/settings/chat/index",
  method: "POST",
  access: "browser",
  request: z.strictObject({ retryArtwork: z.literal(true).optional() }),
  maxBodyBytes: 64,
  summary: "Refresh the public Liru search index",
  description:
    "Global Admin only. Starts one background pass or joins the running pass. Set retryArtwork to retry only unresolved public artwork. GET on the same path returns the latest progress.",
  successStatus: 202,
  successDescription:
    "Latest run status. No conversation text or credentials are included.",
  successHeaders: { "Cache-Control": z.literal("no-store") },
  response: chatIndexStatusSchema,
  errors: {
    400: "Invalid request.",
    401: "Browser sign-in required.",
    403: "Origin, channel or permission denied.",
    413: "Request too large.",
    415: "JSON required.",
    500: "Unexpected failure.",
    503: "Site origin unavailable.",
  },
  consumers: ["src/components/site-chat-prompt-form.tsx"],
} as const satisfies WriteApiOperation;
