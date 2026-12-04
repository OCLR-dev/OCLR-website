import { db } from "@/db";
import {
  discordFixtureChanges,
  discordMatchReminders,
  discordNextMatches,
  discordMappoolDeliveries,
  mappools,
  discordResultDeliveries,
  discordResultSettings,
  discordScheduleDeliveries,
  scheduleRequests,
  resultAuditEvents,
  editionEvents,
  editionState,
  fixtures,
} from "@/db/schema";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { defaultLocale } from "../i18n/config";
import type { User } from "./auth/sessions";
import {
  assertCapability,
  hasCapability,
  assertUserWriteChannel,
} from "./auth/staff";
import { remoteMode } from "./data-source";
import {
  discordWebhookUrl,
  updateDiscordResultSettingsWrite,
  type DiscordResultSettings,
} from "./discord-result-contract";
import {
  discordResultRuntime,
  sealDiscordWebhook,
} from "./discord-result-secret";
import { HttpError } from "./http-error";
import { inReadChannel } from "./read-channel";

type DeliveryKind = DiscordResultSettings["recent"][number]["kind"];
type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
const initial = {
  revision: 0,
  destinationId: null,
  proposalDestinationId: null,
  enabled: false,
  proposalsEnabled: false,
  locale: defaultLocale,
};
const metadata = {
  revision: discordResultSettings.revision,
  destinationId: discordResultSettings.destinationId,
  proposalDestinationId: discordResultSettings.proposalDestinationId,
  enabled: discordResultSettings.enabled,
  proposalsEnabled: discordResultSettings.proposalsEnabled,
  locale: discordResultSettings.locale,
};

async function settingsSummary(
  slug: string,
  reader: Pick<Transaction, "select"> = db(),
): Promise<DiscordResultSettings> {
  const [saved] = await reader
    .select(metadata)
    .from(discordResultSettings)
    .where(eq(discordResultSettings.editionSlug, slug));
  const deliveries = reader
    .select({
      entityId: discordResultDeliveries.fixtureId,
      label: fixtures.label,
      kind: sql<DeliveryKind>`'result'`.as("kind"),
      status: discordResultDeliveries.status,
      failure: discordResultDeliveries.failure,
      updatedAt: discordResultDeliveries.updatedAt,
    })
    .from(discordResultDeliveries)
    .innerJoin(fixtures, eq(fixtures.id, discordResultDeliveries.fixtureId))
    .where(eq(discordResultDeliveries.editionSlug, slug))
    .unionAll(
      reader
        .select({
          entityId: scheduleRequests.fixtureSnapshotId,
          label: scheduleRequests.label,
          kind: sql<DeliveryKind>`CASE WHEN ${discordScheduleDeliveries.responseReminder} THEN 'pending_reminder' ELSE 'proposal' END`.as("kind"),
          status: discordScheduleDeliveries.status,
          failure: discordScheduleDeliveries.failure,
          updatedAt: discordScheduleDeliveries.updatedAt,
        })
        .from(discordScheduleDeliveries)
        .innerJoin(
          scheduleRequests,
          eq(scheduleRequests.id, discordScheduleDeliveries.requestId),
        )
        .where(eq(scheduleRequests.editionSlug, slug)),
    )
    .unionAll(
      reader
        .select({
          entityId: discordMatchReminders.fixtureId,
          label: fixtures.label,
          kind: sql<DeliveryKind>`'reminder'`.as("kind"),
          status: discordMatchReminders.status,
          failure: discordMatchReminders.failure,
          updatedAt: discordMatchReminders.updatedAt,
        })
        .from(discordMatchReminders)
        .innerJoin(fixtures, eq(fixtures.id, discordMatchReminders.fixtureId))
        .where(eq(fixtures.editionSlug, slug)),
    )
    .unionAll(
      reader
        .select({
          entityId: discordFixtureChanges.fixtureId,
          label: fixtures.label,
          kind: sql<DeliveryKind>`'fixture_change'`.as("kind"),
          status: discordFixtureChanges.status,
          failure: discordFixtureChanges.failure,
          updatedAt: discordFixtureChanges.updatedAt,
        })
        .from(discordFixtureChanges)
        .innerJoin(fixtures, eq(fixtures.id, discordFixtureChanges.fixtureId))
        .where(eq(fixtures.editionSlug, slug)),
    )
    .unionAll(
      reader
        .select({
          entityId: discordNextMatches.fixtureId,
          label: fixtures.label,
          kind: sql<DeliveryKind>`'next_match'`.as("kind"),
          status: discordNextMatches.status,
          failure: discordNextMatches.failure,
          updatedAt: discordNextMatches.updatedAt,
        })
        .from(discordNextMatches)
        .innerJoin(fixtures, eq(fixtures.id, discordNextMatches.fixtureId))
        .where(eq(fixtures.editionSlug, slug)),
    )
    .unionAll(
      reader
        .select({
          entityId: discordMappoolDeliveries.poolId,
          label: mappools.name,
          kind: sql<DeliveryKind>`'mappool'`.as("kind"),
          status: discordMappoolDeliveries.status,
          failure: discordMappoolDeliveries.failure,
          updatedAt: discordMappoolDeliveries.updatedAt,
        })
        .from(discordMappoolDeliveries)
        .innerJoin(mappools, eq(mappools.id, discordMappoolDeliveries.poolId))
        .where(eq(mappools.editionSlug, slug)),
    )
    .as("notifications");
  const recent = await reader
    .select({
      entityId: deliveries.entityId,
      label: deliveries.label,
      kind: deliveries.kind,
      status: deliveries.status,
      failure: deliveries.failure,
    })
    .from(deliveries)
    .orderBy(
      sql`(${deliveries.status} = 'attention') DESC`,
      desc(deliveries.updatedAt),
    )
    .limit(8);
  const [attention] = await reader
    .select({ count: count() })
    .from(deliveries)
    .where(eq(deliveries.status, "attention"));
  const {
    revision,
    destinationId,
    proposalDestinationId,
    enabled,
    proposalsEnabled,
    locale,
  } = saved ?? initial;
  return {
    available: Boolean(discordResultRuntime()),
    revision,
    configured: Boolean(destinationId),
    proposalConfigured: Boolean(proposalDestinationId),
    enabled,
    proposalsEnabled,
    locale,
    recent: recent.map(({ entityId, label, kind, ...state }) =>
      kind === "mappool"
        ? { kind, poolId: entityId, poolName: label, ...state }
        : { kind, fixtureId: entityId, fixtureLabel: label, ...state },
    ),
    attentionCount: attention.count,
  };
}

export async function discordResultSettingsForAdmin(actor: User, slug: string) {
  if (
    remoteMode() ||
    inReadChannel() ||
    !(await hasCapability(actor, "configure_tournament", slug))
  )
    return null;
  return settingsSummary(slug);
}

export async function saveDiscordResultSettings(
  actor: User,
  slug: string,
  input: unknown,
) {
  assertUserWriteChannel();
  await assertCapability(actor, "configure_tournament", slug);
  const parsed = updateDiscordResultSettingsWrite.request.safeParse(input);
  if (!parsed.success)
    throw new HttpError(
      400,
      "Enter valid Discord result notification settings.",
    );
  const {
    webhookUrl,
    proposalWebhookUrl,
    remove,
    removeProposal,
    enabled,
    locale,
    expectedRevision,
  } = parsed.data;
  const url = webhookUrl ? discordWebhookUrl(webhookUrl) : null;
  const proposalUrl = proposalWebhookUrl
    ? discordWebhookUrl(proposalWebhookUrl)
    : null;
  if ((webhookUrl && !url) || (proposalWebhookUrl && !proposalUrl))
    throw new HttpError(400, "Enter a Discord HTTPS webhook URL.");
  const runtime = discordResultRuntime();
  if (
    (url || proposalUrl || enabled || parsed.data.proposalsEnabled) &&
    !runtime
  )
    throw new HttpError(
      503,
      "Discord result notification storage is unavailable.",
    );

  return db().transaction(async (tx) => {
    const [edition] = await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    await assertCapability(actor, "configure_tournament", slug, tx);
    if (!edition) throw new HttpError(404, "Tournament not found.");
    const [saved] = await tx
      .select(metadata)
      .from(discordResultSettings)
      .where(eq(discordResultSettings.editionSlug, slug));
    const before = saved ?? initial;
    if (before.revision !== expectedRevision)
      throw new HttpError(
        409,
        "Discord notification settings changed. Refresh before saving.",
      );

    const destinationId = url
      ? randomUUID()
      : remove
        ? null
        : before.destinationId;
    const proposalDestinationId = proposalUrl
      ? randomUUID()
      : removeProposal
        ? null
        : before.proposalDestinationId;
    const proposalsEnabled =
      !removeProposal &&
      (parsed.data.proposalsEnabled ?? before.proposalsEnabled);
    if (proposalsEnabled && !proposalDestinationId)
      throw new HttpError(
        400,
        "Save a captains’ channel webhook before enabling reschedule notifications.",
      );
    if (enabled && !destinationId)
      throw new HttpError(
        400,
        "Save a Discord webhook URL before enabling notifications.",
      );
    if (
      destinationId === before.destinationId &&
      proposalDestinationId === before.proposalDestinationId &&
      enabled === before.enabled &&
      proposalsEnabled === before.proposalsEnabled &&
      locale === before.locale
    )
      return settingsSummary(slug, tx);

    const meta = {
      destinationId,
      revision: before.revision + 1,
      proposalDestinationId,
      proposalsEnabled,
      enabled,
      locale,
    };
    const credential =
      url && runtime
        ? {
            sealedUrl: sealDiscordWebhook(
              url,
              runtime.key,
              `${slug}/${destinationId}`,
            ),
          }
        : remove
          ? { sealedUrl: null }
          : {};
    const proposalCredential =
      proposalUrl && runtime
        ? {
            proposalSealedUrl: sealDiscordWebhook(
              proposalUrl,
              runtime.key,
              `${slug}/proposals/${proposalDestinationId}`,
            ),
          }
        : removeProposal
          ? { proposalSealedUrl: null }
          : {};
    if (saved) {
      await tx
        .update(discordResultSettings)
        .set({ ...meta, ...credential, ...proposalCredential })
        .where(eq(discordResultSettings.editionSlug, slug));
    } else {
      await tx
        .insert(discordResultSettings)
        .values({
          editionSlug: slug,
          ...meta,
          ...credential,
          ...proposalCredential,
        });
    }

    if (
      before.destinationId &&
      (!enabled || before.destinationId !== destinationId)
    ) {
      await tx
        .update(discordResultDeliveries)
        .set({
          status: sql`CASE WHEN ${discordResultDeliveries.messageId} IS NULL THEN 'cancelled' ELSE 'attention' END`,
          failure: "destination_changed",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(discordResultDeliveries.editionSlug, slug),
            eq(discordResultDeliveries.destinationId, before.destinationId),
            inArray(discordResultDeliveries.status, ["pending"]),
          ),
        );
    }

    if (
      before.proposalDestinationId &&
      (!proposalsEnabled ||
        proposalDestinationId !== before.proposalDestinationId)
    ) {
      for (const delivery of [
        discordMappoolDeliveries,
        discordFixtureChanges,
        discordNextMatches,
      ]) {
        await tx
          .update(delivery)
          .set({
            status: sql`CASE WHEN ${delivery.status} = 'sending' THEN 'attention' ELSE 'cancelled' END`,
            failure: "destination_changed",
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(delivery.destinationId, before.proposalDestinationId),
              inArray(delivery.status, ["pending", "sending"]),
            ),
          );
      }
      await tx
        .update(discordScheduleDeliveries)
        .set({
          status: sql`CASE WHEN ${discordScheduleDeliveries.status} = 'sending' THEN 'attention' ELSE 'cancelled' END`,
          failure: "destination_changed",
          updatedAt: new Date(),
        })
        .where(
          and(
            eq(
              discordScheduleDeliveries.destinationId,
              before.proposalDestinationId,
            ),
            proposalDestinationId === before.proposalDestinationId
              ? eq(discordScheduleDeliveries.manual, false)
              : undefined,
            inArray(discordScheduleDeliveries.status, ["pending", "sending"]),
          ),
        );
    }

    await tx.insert(editionEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      kind: "discord_result_settings",
      detail: {
        before: {
          configured: Boolean(before.destinationId),
          enabled: before.enabled,
          proposalConfigured: Boolean(before.proposalDestinationId),
          proposalsEnabled: before.proposalsEnabled,
          locale: before.locale,
        },
        after: {
          configured: Boolean(destinationId),
          proposalConfigured: Boolean(proposalDestinationId),
          enabled,
          proposalsEnabled,
          locale,
        },
        destinationChanged: before.destinationId !== destinationId,
        proposalDestinationChanged:
          before.proposalDestinationId !== proposalDestinationId,
      },
    });
    return settingsSummary(slug, tx);
  });
}

export async function queueDiscordResultRepost(
  tx: Transaction,
  slug: string,
  fixtureId: string,
  resultVersion: number,
  publishedRevision: number,
) {
  if (!discordResultRuntime())
    throw new HttpError(
      503,
      "Discord result notification storage is unavailable.",
    );
  const [setting] = await tx
    .select({
      id: discordResultSettings.destinationId,
      enabled: discordResultSettings.enabled,
    })
    .from(discordResultSettings)
    .where(eq(discordResultSettings.editionSlug, slug))
    .for("share");
  if (!setting?.enabled || !setting.id)
    throw new HttpError(
      409,
      "Enable the results webhook for this edition first.",
    );
  const delivery = discordResultDeliveries;
  await tx
    .insert(delivery)
    .values({
      editionSlug: slug,
      fixtureId,
      destinationId: setting.id,
      resultVersion,
      publishedRevision,
    })
    .onConflictDoUpdate({
      target: [delivery.fixtureId, delivery.destinationId],
      set: {
        resultVersion,
        publishedRevision,
        repostRequested: sql`${delivery.messageId} is not null`,
        status: sql`case when ${delivery.status} = 'sending' then 'sending' else 'pending' end`,
        failure: null,
        attempts: 0,
        updatedAt: new Date(),
        nextAttemptAt: sql`case when ${delivery.failure} = 'rate_limited' then ${delivery.nextAttemptAt} else now() end`,
      },
    });
  return setting.id;
}

export async function discordResultRepostStatus(
  actor: User,
  slug: string,
  fixtureId: string,
  requestKey: string,
) {
  assertUserWriteChannel();
  await assertCapability(actor, "publish_results", slug);
  if (
    !z.uuid().safeParse(fixtureId).success ||
    !z.uuid().safeParse(requestKey).success
  )
    throw new HttpError(404, "Fixture not found.");
  const deliveries = discordResultDeliveries;
  const audit = resultAuditEvents;
  const [delivery] = await db()
    .select({ status: deliveries.status, failure: deliveries.failure })
    .from(deliveries)
    .innerJoin(
      audit,
      and(
        eq(audit.fixtureId, deliveries.fixtureId),
        sql`${audit.detail}->>'destinationId' = ${deliveries.destinationId}::text`,
        sql`${audit.detail}->'after'->>'version' = ${deliveries.resultVersion}::text`,
      ),
    )
    .where(
      and(
        eq(deliveries.editionSlug, slug),
        eq(deliveries.fixtureId, fixtureId),
        eq(audit.action, "result_repost_discord"),
        eq(audit.actorId, actor.osuId),
        eq(audit.requestKey, requestKey),
      ),
    );
  if (!delivery) throw new HttpError(404, "Fixture not found.");
  return delivery;
}

export async function queueDiscordResult(
  tx: Transaction,
  slug: string,
  fixtureId: string,
  resultVersion: number,
  publishedRevision: number | null,
) {
  const delivery = discordResultDeliveries;
  const needsReview = sql`${delivery.status} = 'attention' AND ${delivery.failure} IS DISTINCT FROM 'destination_changed'`;
  const waitingForDiscord = sql`${delivery.status} = 'pending' AND ${delivery.failure} = 'rate_limited'`;
  const nextAttemptAt = sql`CASE WHEN ${waitingForDiscord} THEN ${delivery.nextAttemptAt} ELSE now() END`;
  const [setting] = await tx
    .select({
      id: discordResultSettings.destinationId,
      enabled: discordResultSettings.enabled,
    })
    .from(discordResultSettings)
    .where(eq(discordResultSettings.editionSlug, slug));
  if (!setting) return;
  if (setting.id && setting.enabled && publishedRevision !== null) {
    await tx
      .insert(delivery)
      .values({
        editionSlug: slug,
        fixtureId,
        destinationId: setting.id,
        resultVersion,
        publishedRevision,
      })
      .onConflictDoUpdate({
        target: [delivery.fixtureId, delivery.destinationId],
        set: {
          resultVersion,
          publishedRevision,
          updatedAt: new Date(),
          nextAttemptAt,
          attempts: 0,
          status: sql`CASE WHEN ${delivery.status} = 'sending' OR (${needsReview}) THEN ${delivery.status} ELSE 'pending' END`,
          failure: sql`CASE WHEN (${needsReview}) OR (${waitingForDiscord}) THEN ${delivery.failure} ELSE NULL END`,
        },
        setWhere: sql`${delivery.resultVersion} < ${resultVersion}`,
      });
  }

  // Withdraw a previously published message and flag older destinations for review.
  await tx
    .update(delivery)
    .set({
      resultVersion,
      publishedRevision: null,
      updatedAt: new Date(),
      nextAttemptAt,
      attempts: 0,
      status: sql`CASE
      WHEN ${delivery.status} = 'sending' THEN 'sending'
      WHEN ${needsReview} THEN 'attention'
      WHEN ${delivery.messageId} IS NULL THEN 'cancelled'
      WHEN ${delivery.destinationId} = ${setting.id} AND ${setting.enabled} THEN 'pending'
      ELSE 'attention'
    END`,
      failure: sql`CASE
      WHEN (${needsReview}) OR (${waitingForDiscord}) THEN ${delivery.failure}
      WHEN ${delivery.messageId} IS NOT NULL AND (${delivery.destinationId} IS DISTINCT FROM ${setting.id} OR NOT ${setting.enabled})
        THEN 'destination_changed'
      ELSE NULL
    END`,
    })
    .where(
      and(
        eq(delivery.editionSlug, slug),
        eq(delivery.fixtureId, fixtureId),
        sql`${delivery.resultVersion} < ${resultVersion}`,
        publishedRevision === null
          ? undefined
          : sql`${delivery.destinationId} IS DISTINCT FROM ${setting.id}`,
      ),
    );
}
