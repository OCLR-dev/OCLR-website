import { db } from "@/db";
import {
  discordResultSettings,
  editionEvents,
  editionState,
} from "@/db/schema";
import { and, eq, gt } from "drizzle-orm";
import type { User } from "./auth/sessions";
import { assertCapability, assertUserWriteChannel } from "./auth/staff";
import { testDiscordResultWebhookWrite } from "./discord-result-contract";
import {
  deliverDiscordWebhook,
  type WebhookFetch,
} from "./discord-result-delivery";
import { discordResultTestMessage } from "./discord-result-message";
import {
  discordResultRuntime,
  readDiscordWebhook,
} from "./discord-result-secret";
import { HttpError } from "./http-error";

const testEvent = "discord_result_test_requested";
const cooldownMs = 10_000;

export async function sendDiscordResultTest(
  actor: User,
  slug: string,
  input: unknown,
  request?: WebhookFetch,
) {
  assertUserWriteChannel();
  await assertCapability(actor, "configure_tournament", slug);
  const parsed = testDiscordResultWebhookWrite.request.safeParse(input);
  if (!parsed.success)
    throw new HttpError(
      400,
      "Enter valid Discord result notification settings.",
    );
  const runtime = discordResultRuntime();
  if (!runtime)
    throw new HttpError(
      503,
      "Discord result notification storage is unavailable.",
    );

  const target = await db().transaction(async (tx) => {
    const [edition] = await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    await assertCapability(actor, "configure_tournament", slug, tx);
    if (!edition) throw new HttpError(404, "Tournament not found.");
    const [saved] = await tx
      .select({
        revision: discordResultSettings.revision,
        destinationId: discordResultSettings.destinationId,
        sealedUrl: discordResultSettings.sealedUrl,
        locale: discordResultSettings.locale,
      })
      .from(discordResultSettings)
      .where(eq(discordResultSettings.editionSlug, slug));
    if ((saved?.revision ?? 0) !== parsed.data.expectedRevision)
      throw new HttpError(
        409,
        "Discord notification settings changed. Refresh before testing.",
      );
    if (!saved?.destinationId || !saved.sealedUrl)
      throw new HttpError(
        400,
        "Save the Discord webhook URL before sending a test notification.",
      );
    const url = readDiscordWebhook(
      saved.sealedUrl,
      runtime.key,
      `${slug}/${saved.destinationId}`,
    );
    if (!url) throw new HttpError(503, "discord_failure_credential");

    // Reserve the attempt under the edition lock before contacting Discord.
    const now = new Date();
    const [recentTest] = await tx
      .select({ id: editionEvents.id })
      .from(editionEvents)
      .where(
        and(
          eq(editionEvents.editionSlug, slug),
          eq(editionEvents.kind, testEvent),
          gt(editionEvents.createdAt, new Date(now.getTime() - cooldownMs)),
        ),
      )
      .limit(1);
    if (recentTest)
      throw new HttpError(
        429,
        "Wait a moment before sending another Discord test notification.",
      );
    await tx.insert(editionEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      kind: testEvent,
      detail: {},
      createdAt: now,
    });
    return { url, locale: saved.locale };
  });

  const outcome = await deliverDiscordWebhook(
    target.url,
    discordResultTestMessage(target.locale, slug),
    null,
    request,
  );
  if (outcome.status === "sent") return { delivered: true } as const;
  throw new HttpError(
    outcome.failure === "rate_limited" ? 429 : 502,
    `discord_failure_${outcome.failure}`,
  );
}
