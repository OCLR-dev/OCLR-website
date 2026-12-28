import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  lt,
  lte,
  notExists,
  sql,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { fetch as discordFetch } from "undici";
import { db } from "@/db";
import {
  captainDiscordBindings as bindings,
  discordMappoolDeliveries as deliveries,
  discordResultSettings as settings,
  editionState,
  fixtures,
  mappoolEntries,
  mappoolShowcaseRecordings,
  mappools,
  teams,
  tournamentRounds,
} from "@/db/schema";
import { fixtureHasNotStarted } from "./discord-match-reminders";
import { remoteMode } from "./data-source";
import { discordMappoolMessage } from "./discord-result-message";
import {
  discordResultRuntime,
  readDiscordWebhook,
} from "./discord-result-secret";
import {
  deliverDiscordWebhook,
  discordDeliveryUpdate,
  type DiscordDeliveryOutcome,
  type WebhookFetch,
} from "./discord-webhook-delivery";
import { compareMappoolSlots, slotLabel } from "./mappool-model";
import { publicCompetition } from "./public-competition";

type Delivery = typeof deliveries.$inferSelect;
type Reader = Pick<ReturnType<typeof db>, "select" | "selectDistinct">;
type MessagePlan =
  | DiscordDeliveryOutcome
  | {
      status: "deliver";
      messageId: string | null;
      changes: Delivery["changes"];
      url: string;
      message: ReturnType<typeof discordMappoolMessage>;
      nextCursor: string | null;
    };
const mentionWindow = 24 * 60 * 60_000;
// 80 mentions of 20-digit snowflakes fit within Discord's 2,000-character limit.
const recipientsPerMessage = 80;
const leaseDuration = 120_000;
const jobKey = (job: Delivery) =>
  and(eq(deliveries.poolId, job.poolId), eq(deliveries.version, job.version));
const claimKey = (job: Delivery) =>
  and(
    jobKey(job),
    eq(deliveries.status, "sending"),
    eq(deliveries.updatedAt, job.updatedAt),
  );

async function claimNext(now: Date) {
  return db().transaction(async (tx) => {
    // The previous worker may have sent its message before losing its lease.
    await tx
      .update(deliveries)
      .set({ status: "attention", failure: "uncertain", updatedAt: now })
      .where(
        and(
          eq(deliveries.status, "sending"),
          lte(deliveries.updatedAt, new Date(now.getTime() - leaseDuration)),
        ),
      );
    const earlier = alias(deliveries, "earlier_notice");
    const [job] = await tx
      .select()
      .from(deliveries)
      .where(
        and(
          eq(deliveries.status, "pending"),
          lte(deliveries.nextAttemptAt, now),
          // Keep the release and its edits in order across workers and 429s.
          notExists(
            tx
              .select({ version: earlier.version })
              .from(earlier)
              .where(
                and(
                  eq(earlier.poolId, deliveries.poolId),
                  lt(earlier.version, deliveries.version),
                  inArray(earlier.status, ["pending", "sending"]),
                ),
              ),
          ),
        ),
      )
      .orderBy(asc(deliveries.nextAttemptAt), asc(deliveries.version))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!job) return null;
    const [claimed] = await tx
      .update(deliveries)
      .set({ status: "sending", updatedAt: now, attempts: job.attempts + 1 })
      .where(jobKey(job))
      .returning();
    return claimed;
  });
}

async function publicPoolSnapshot(tx: Reader, job: Delivery) {
  const entries = await tx
    .select({
      category: mappoolEntries.category,
      position: mappoolEntries.position,
      bid: mappoolEntries.beatmapId,
      setId: sql<number | null>`${mappoolEntries.metadata}->'setId'`,
    })
    .from(mappoolEntries)
    .where(eq(mappoolEntries.poolId, job.poolId));
  const current = new Map(
    entries.map((entry) => [
      slotLabel(entry.category, entry.position),
      entry.bid,
    ]),
  );
  const covers = entries
    .filter(
      ({ setId }) => setId !== null && Number.isSafeInteger(setId) && setId > 0,
    )
    .sort(compareMappoolSlots);
  const firstCover = covers[0]?.setId ?? null;
  if (job.kind === "links") {
    // Look up the receipt at delivery time. The announcement may still have
    // been queued when the links were saved. Never edit a slot-only alert.
    const [announcement] = await tx
      .select({ messageId: deliveries.messageId, changes: deliveries.changes })
      .from(deliveries)
      .where(
        and(
          eq(deliveries.poolId, job.poolId),
          eq(deliveries.destinationId, job.destinationId),
          lt(deliveries.version, job.version),
          inArray(deliveries.kind, ["published", "links"]),
          eq(deliveries.status, "sent"),
        ),
      )
      .orderBy(desc(deliveries.version))
      .limit(1);
    return {
      messageId: announcement?.messageId ?? null,
      changes: announcement?.changes ?? [],
      coverSetId: firstCover,
    };
  }
  if (!job.changes.length)
    return { messageId: null, changes: [], coverSetId: firstCover };
  const later = await tx
    .select({ changes: deliveries.changes })
    .from(deliveries)
    .where(
      and(
        eq(deliveries.poolId, job.poolId),
        gt(deliveries.version, job.version),
        inArray(deliveries.kind, ["published", "changed"]),
      ),
    );
  const superseded = new Set(
    later.flatMap((event) => event.changes.map((change) => change.slot)),
  );
  const changes = job.changes.filter(
    ({ slot, after }) =>
      !superseded.has(slot) && (current.get(slot) ?? null) === after,
  );
  const changed = new Set(changes.map(({ slot }) => slot));
  const cover = covers.find((entry) =>
    changed.has(slotLabel(entry.category, entry.position)),
  );
  return { messageId: null, changes, coverSetId: cover?.setId ?? firstCover };
}

async function affectedCaptains(tx: Reader, slug: string, job: Delivery) {
  const now = new Date();
  const deadline = new Date(
    Math.min(job.createdAt.getTime(), now.getTime()) + mentionWindow,
  );
  if (deadline <= now) return [];
  const scheduled = await tx
    .select({ id: fixtures.id })
    .from(fixtures)
    .where(
      and(
        eq(fixtures.editionSlug, slug),
        eq(fixtures.mappoolId, job.poolId),
        isNotNull(fixtures.publishedAt),
        eq(fixtures.status, "scheduled"),
        gt(fixtures.scheduledAt, now),
        lte(fixtures.scheduledAt, deadline),
        fixtureHasNotStarted(tx),
      ),
    );
  if (!scheduled.length) return [];
  const ids = new Set(scheduled.map((fixture) => fixture.id));
  const competition = await publicCompetition(slug, tx);
  const teamIds = competition?.fixtures.flatMap((fixture) =>
    ids.has(fixture.id) &&
    fixture.confirmed &&
    fixture.pool?.id === job.poolId &&
    !fixture.result &&
    fixture.scheduledAt &&
    Date.parse(fixture.scheduledAt) > Date.now() &&
    fixture.home.team &&
    !fixture.home.team.exhibition &&
    fixture.away.team &&
    !fixture.away.team.exhibition
      ? [fixture.home.team.id, fixture.away.team.id]
      : [],
  );
  if (!teamIds?.length) return [];
  const recipients = await tx
    .selectDistinct({ uid: bindings.discordUserId })
    .from(teams)
    .innerJoin(
      bindings,
      and(
        eq(bindings.editionSlug, teams.editionSlug),
        eq(bindings.captainId, teams.captainId),
      ),
    )
    .where(
      and(
        eq(teams.editionSlug, slug),
        inArray(teams.id, [...new Set(teamIds)]),
        job.lastRecipientUid
          ? gt(bindings.discordUserId, job.lastRecipientUid)
          : undefined,
      ),
    )
    .orderBy(asc(bindings.discordUserId))
    .limit(recipientsPerMessage + 1);
  return recipients.map((recipient) => recipient.uid);
}

async function prepareMessage(
  job: Delivery,
  runtime: NonNullable<ReturnType<typeof discordResultRuntime>>,
): Promise<MessagePlan> {
  return db().transaction(
    async (tx) => {
      const [pool] = await tx
        .select({
          slug: mappools.editionSlug,
          poolName: mappools.name,
          roundName: tournamentRounds.name,
          mappackUrl: mappools.mappackUrl,
          showcaseVodUrl: sql<
            string | null
          >`(select ${mappoolShowcaseRecordings.vodUrl} from ${mappoolShowcaseRecordings} where ${mappoolShowcaseRecordings.poolId} = ${mappools.id})`,
          locale: settings.locale,
          sealed: settings.proposalSealedUrl,
        })
        .from(deliveries)
        .innerJoin(mappools, eq(mappools.id, deliveries.poolId))
        .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
        .innerJoin(tournamentRounds, eq(tournamentRounds.id, mappools.roundId))
        .innerJoin(settings, eq(settings.editionSlug, mappools.editionSlug))
        .where(
          and(
            claimKey(job),
            gt(deliveries.updatedAt, new Date(Date.now() - leaseDuration)),
            isNotNull(mappools.publishedAt),
            sql`${editionState.configuration}->>'published' = 'true'`,
            eq(settings.proposalsEnabled, true),
            eq(settings.proposalDestinationId, job.destinationId),
          ),
        )
        .for("share");
      if (!pool?.sealed) return { status: "cancelled", failure: null } as const;
      const url = readDiscordWebhook(
        pool.sealed,
        runtime.key,
        `${pool.slug}/proposals/${job.destinationId}`,
      );
      if (!url) return { status: "attention", failure: "credential" } as const;
      const { messageId, changes, coverSetId } = await publicPoolSnapshot(
        tx,
        job,
      );
      if (job.kind === "changed" && !changes.length)
        return { status: "cancelled", failure: null } as const;
      const recipientUids =
        job.kind !== "links" && changes.length
          ? await affectedCaptains(tx, pool.slug, job)
          : [];
      if (job.lastRecipientUid && !recipientUids.length)
        return { status: "sent" } as const;
      const page = recipientUids.slice(0, recipientsPerMessage);
      return {
        status: "deliver" as const,
        messageId,
        changes,
        url,
        nextCursor:
          recipientUids.length > page.length ? page[page.length - 1] : null,
        message: discordMappoolMessage({
          locale: pool.locale,
          origin: runtime.origin,
          slug: pool.slug,
          poolName: pool.poolName,
          roundName: pool.roundName,
          poolId: job.poolId,
          kind: job.kind === "links" ? "published" : job.kind,
          changes,
          coverSetId,
          mappackUrl: pool.mappackUrl,
          showcaseVodUrl: pool.showcaseVodUrl,
          recipientUids: page,
          continuation: !!job.lastRecipientUid,
        }),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

export async function drainDiscordMappools(send: WebhookFetch = discordFetch) {
  const runtime = discordResultRuntime();
  if (!runtime || remoteMode() || !process.env.DATABASE_URL) return;
  for (let index = 0; index < 8; index++) {
    const job = await claimNext(new Date());
    if (!job) return;
    // A database failure while reading the public snapshot is safe to retry.
    const prepare = () =>
      prepareMessage(job, runtime).catch(() => ({
        status: "retry" as const,
        failure: "unavailable" as const,
        delay: 30_000,
      }));
    let plan = await prepare();
    let outcome: DiscordDeliveryOutcome & { messageId?: string } =
      plan.status === "deliver"
        ? await deliverDiscordWebhook(
            plan.url,
            plan.messageId
              ? { ...plan.message, attachments: [] }
              : plan.message,
            plan.messageId,
            send,
          )
        : plan;
    if (
      outcome.status === "attention" &&
      outcome.failure === "missing_message"
    ) {
      // Recheck visibility and the destination before replacing a deleted post.
      plan = await prepare();
      outcome =
        plan.status === "deliver"
          ? await deliverDiscordWebhook(plan.url, plan.message, null, send)
          : plan;
    }
    // Keep the first page and its displayed diff for future link edits.
    const receipt =
      job.kind !== "changed" &&
      !job.lastRecipientUid &&
      plan.status === "deliver" &&
      outcome.status === "sent" &&
      outcome.messageId
        ? { messageId: outcome.messageId, changes: plan.changes }
        : {};
    const now = new Date();
    if (
      outcome.status === "sent" &&
      plan.status === "deliver" &&
      plan.nextCursor
    ) {
      // Advance only on a confirmed POST. A lost receipt goes to attention so
      // retries cannot repeat mentions Discord may already have delivered.
      await db()
        .update(deliveries)
        .set({
          ...receipt,
          lastRecipientUid: plan.nextCursor,
          status: "pending",
          attempts: 0,
          failure: null,
          updatedAt: now,
          nextAttemptAt: now,
        })
        .where(claimKey(job));
      continue;
    }
    await db()
      .update(deliveries)
      .set({ ...discordDeliveryUpdate(outcome, job.attempts, now), ...receipt })
      .where(claimKey(job));
  }
}
