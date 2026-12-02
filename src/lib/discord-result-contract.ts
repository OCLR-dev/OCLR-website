import { z } from "zod";
import { locales } from "../i18n/config";
import type { WriteApiOperation } from "./write-api-contract";

export const discordDeliveryStatuses = [
  "pending",
  "sending",
  "sent",
  "attention",
  "cancelled",
] as const;
export const discordDeliveryFailures = [
  "rate_limited",
  "unavailable",
  "uncertain",
  "rejected",
  "missing_message",
  "destination_changed",
  "credential",
] as const;
const revision = z.number().int().min(0).max(2147483647);

export function discordWebhookUrl(input: string) {
  const match =
    /^https:\/\/discord\.com\/api\/(?:v10\/)?webhooks\/([1-9]\d{16,19})\/([a-zA-Z0-9_-]{1,256})\/?$/.exec(
      input.trim(),
    );
  return match
    ? `https://discord.com/api/v10/webhooks/${match[1]}/${match[2]}`
    : null;
}

const deliveryState = {
  status: z.enum(discordDeliveryStatuses),
  failure: z.enum(discordDeliveryFailures).nullable(),
};
const settings = z.strictObject({
  available: z.boolean(),
  revision,
  configured: z.boolean(),
  proposalConfigured: z.boolean(),
  enabled: z.boolean(),
  proposalsEnabled: z.boolean(),
  locale: z.enum(locales),
  attentionCount: z.number().int().nonnegative(),
  recent: z
    .array(
      z.union([
        z.strictObject({
          fixtureId: z.uuid(),
          fixtureLabel: z.string(),
          kind: z.enum([
            "result",
            "proposal",
            "reminder",
            "fixture_change",
            "next_match",
            "pending_reminder",
          ]),
          ...deliveryState,
        }),
        z.strictObject({
          poolId: z.uuid(),
          poolName: z.string(),
          kind: z.literal("mappool"),
          ...deliveryState,
        }),
      ]),
    )
    .max(8),
});
export type DiscordResultSettings = z.infer<typeof settings>;

export const updateDiscordResultSettingsWrite = {
  id: "updateDiscordResultSettings",
  path: "/api/admin/tournaments/{edition}/discord-results",
  method: "PATCH",
  access: "browser",
  maxBodyBytes: 2048,
  request: z
    .strictObject({
      expectedRevision: revision.max(2147483646),
      enabled: z.boolean(),
      proposalsEnabled: z.boolean().optional(),
      locale: z.enum(locales),
      webhookUrl: z.string().trim().max(512).optional(),
      remove: z.boolean().optional(),
      proposalWebhookUrl: z.string().trim().max(512).optional(),
      removeProposal: z.boolean().optional(),
    })
    .refine(
      (input) =>
        (!input.remove || (!input.webhookUrl && !input.enabled)) &&
        (!input.removeProposal ||
          (!input.proposalWebhookUrl && !input.proposalsEnabled)),
    ),
  summary: "Update an edition's Discord notification settings",
  description:
    "Requires an edition settings grant and the current settings revision. Results and captain notifications (mappool releases and changes, fixture changes, confirmed knockout opponents, reschedule requests and response reminders, and pre-match reminders) use separate encrypted webhook URLs and independent enable and remove controls. Omitting proposalsEnabled preserves the saved choice. A blank URL retains the destination. A populated URL replaces it. An explicit remove clears it and disables notifications. URLs are accepted only over the site’s same-origin browser session and stored encrypted.",
  successStatus: 200,
  successDescription: "Settings metadata and recent delivery status.",
  successHeaders: { "Cache-Control": z.literal("no-store") },
  response: settings,
  errors: {
    400: "Invalid settings or Discord webhook URL.",
    401: "A signed-in website session is required.",
    403: "Origin, authentication channel or edition settings permission rejected.",
    404: "The edition does not exist.",
    409: "The settings revision changed.",
    413: "The request body exceeds the allowed size.",
    415: "JSON is required.",
    500: "Unexpected failure.",
    503: "Webhook storage or site origin is unavailable.",
  },
  consumers: ["src/components/discord-result-settings.tsx"],
} as const satisfies WriteApiOperation;

export const testDiscordResultWebhookWrite = {
  id: "testDiscordResultWebhook",
  path: updateDiscordResultSettingsWrite.path,
  method: "POST",
  access: "browser",
  maxBodyBytes: 128,
  request: z.strictObject({
    expectedRevision: revision,
    kind: z.enum(["result", "proposal"]).optional(),
  }),
  summary: "Send an edition's Discord result notification test",
  description:
    "Requires the current settings revision and edition settings permission. Sends one test message to the selected destination (results by default), even if automatic notifications are disabled.",
  successStatus: 200,
  successDescription: "Discord confirmed receiving the test message.",
  successHeaders: { "Cache-Control": z.literal("no-store") },
  response: z.strictObject({ delivered: z.literal(true) }),
  errors: {
    400: "Invalid request or no webhook is saved.",
    401: "A signed-in website session is required.",
    403: "Origin, authentication channel or edition settings permission rejected.",
    404: "The edition does not exist.",
    409: "The settings revision changed.",
    413: "The request body exceeds the allowed size.",
    415: "JSON is required.",
    429: "The test is rate limited by the site or Discord.",
    500: "Unexpected failure.",
    502: "Discord did not confirm delivery.",
    503: "The webhook credential or site origin is unavailable.",
  },
  consumers: updateDiscordResultSettingsWrite.consumers,
} as const satisfies WriteApiOperation;
