import { and, asc, eq, gt, inArray, lte, notExists } from "drizzle-orm";
import { fetch as discordFetch } from "undici";
import { db } from "@/db";
import {
  captainDiscordBindings as bindings,
  discordFixtureChanges as deliveries,
  discordResultSettings as settings,
  fixtures,
  teams,
} from "@/db/schema";
import { isActiveFixtureStatus } from "./fixture-status";
import { remoteMode } from "./data-source";
import { discordScheduleChangeMessage } from "./discord-result-message";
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
import { publicCompetition } from "./public-competition";

type Fixture = typeof fixtures.$inferSelect;
type Delivery = typeof deliveries.$inferSelect;
type Writer = Pick<ReturnType<typeof db>, "select" | "insert" | "update">;
type Change = {
  kind: Delivery["kind"];
  previousStart: string | null;
  destinationId: string;
};
const jobKey = (row: Delivery) =>
  and(
    eq(deliveries.fixtureId, row.fixtureId),
    eq(deliveries.version, row.version),
  );
const claimKey = (row: Delivery) =>
  and(
    jobKey(row),
    eq(deliveries.status, "sending"),
    eq(deliveries.updatedAt, row.updatedAt),
  );

function changeKind(
  before: Fixture,
  after: Pick<Fixture, "scheduledAt" | "status">,
): Change["kind"] | undefined {
  if (before.status !== "cancelled" && after.status === "cancelled")
    return "cancelled";
  if (before.status === "cancelled" && isActiveFixtureStatus(after.status))
    return "restored";
  if (
    after.status === "scheduled" &&
    before.scheduledAt?.getTime() !== after.scheduledAt?.getTime()
  )
    return "rescheduled";
}

async function publicMatch(
  slug: string,
  fixtureId: string,
  reader?: Pick<Writer, "select">,
) {
  const competition = await publicCompetition(slug, reader);
  return competition?.fixtures.find((f) => f.id === fixtureId);
}

// Capture only the old time visible to players before the authoritative fixture write.
export async function prepareFixtureChange(
  tx: Writer,
  before: Fixture,
  next: Pick<Fixture, "scheduledAt" | "status">,
): Promise<Change | null> {
  const kind = changeKind(before, next);
  if (!before.publishedAt || !kind) return null;
  const [target] = await tx
    .select({ id: settings.proposalDestinationId })
    .from(settings)
    .where(
      and(
        eq(settings.editionSlug, before.editionSlug),
        eq(settings.proposalsEnabled, true),
      ),
    );
  if (!target?.id) return null;
  const published = await publicMatch(before.editionSlug, before.id, tx);
  return published
    ? { kind, previousStart: published.scheduledAt, destinationId: target.id }
    : null;
}

export async function queueFixtureChange(
  tx: Writer,
  after: Fixture,
  change: Change,
) {
  const published = await publicMatch(after.editionSlug, after.id, tx);
  if (
    !published ||
    (change.kind === "rescheduled" &&
      change.previousStart === published.scheduledAt)
  )
    return;
  await tx
    .update(deliveries)
    .set({ status: "cancelled", failure: null, updatedAt: new Date() })
    .where(
      and(eq(deliveries.fixtureId, after.id), eq(deliveries.status, "pending")),
    );
  await tx.insert(deliveries).values({
    fixtureId: after.id,
    version: after.version,
    destinationId: change.destinationId,
    kind: change.kind,
    previousStart: change.previousStart ? new Date(change.previousStart) : null,
    officialStart: published.scheduledAt
      ? new Date(published.scheduledAt)
      : null,
    homeTeamId: published.home.team?.id,
    awayTeamId: published.away.team?.id,
  });
}

async function claimNext(now: Date) {
  return db().transaction(async (tx) => {
    await tx
      .update(deliveries)
      .set({ status: "attention", failure: "uncertain", updatedAt: now })
      .where(
        and(
          eq(deliveries.status, "sending"),
          lte(deliveries.updatedAt, new Date(now.getTime() - 120_000)),
        ),
      );
    const [job] = await tx
      .select()
      .from(deliveries)
      .where(
        and(
          eq(deliveries.status, "pending"),
          lte(deliveries.nextAttemptAt, now),
        ),
      )
      .orderBy(asc(deliveries.nextAttemptAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!job) return null;
    const [claimed] = await tx
      .update(deliveries)
      .set({ status: "sending", attempts: job.attempts + 1, updatedAt: now })
      .where(jobKey(job))
      .returning();
    return claimed;
  });
}

async function sendChange(
  job: Delivery,
  runtime: NonNullable<ReturnType<typeof discordResultRuntime>>,
  send: WebhookFetch,
): Promise<DiscordDeliveryOutcome | { status: "refresh" }> {
  const [target] = await db()
    .select({ slug: fixtures.editionSlug, version: fixtures.version })
    .from(fixtures)
    .where(
      and(
        eq(fixtures.id, job.fixtureId),
        // A rate-limited send can become pending again after a newer edit committed.
        notExists(
          db()
            .select({ version: deliveries.version })
            .from(deliveries)
            .where(
              and(
                eq(deliveries.fixtureId, job.fixtureId),
                gt(deliveries.version, job.version),
              ),
            ),
        ),
      ),
    );
  if (!target) return { status: "cancelled", failure: null };
  const published = await publicMatch(target.slug, job.fixtureId);
  const officialStart = job.officialStart?.toISOString() ?? null;
  if (
    !published ||
    (published.home.team?.id ?? null) !== job.homeTeamId ||
    (published.away.team?.id ?? null) !== job.awayTeamId ||
    (job.kind !== "cancelled" && published.scheduledAt !== officialStart) ||
    (job.kind === "cancelled"
      ? published.status !== "cancelled"
      : job.kind === "restored"
        ? !isActiveFixtureStatus(published.status)
        : published.status !== "scheduled")
  )
    return { status: "cancelled", failure: null };
  const teamIds = [job.homeTeamId, job.awayTeamId].filter(
    (id): id is string => !!id,
  );
  const recipients = teamIds.length
    ? await db()
        .select({ uid: bindings.discordUserId })
        .from(teams)
        .innerJoin(
          bindings,
          and(
            eq(bindings.editionSlug, teams.editionSlug),
            eq(bindings.captainId, teams.captainId),
          ),
        )
        .where(
          and(eq(teams.editionSlug, target.slug), inArray(teams.id, teamIds)),
        )
        .orderBy(asc(bindings.captainId))
    : [];

  // Recheck destination, publication and claim ownership immediately before POST.
  const [active] = await db()
    .select({
      locale: settings.locale,
      sealed: settings.proposalSealedUrl,
      publishedAt: fixtures.publishedAt,
      status: fixtures.status,
      version: fixtures.version,
    })
    .from(deliveries)
    .innerJoin(fixtures, eq(fixtures.id, deliveries.fixtureId))
    .innerJoin(settings, eq(settings.editionSlug, fixtures.editionSlug))
    .where(
      and(
        claimKey(job),
        eq(settings.proposalsEnabled, true),
        eq(settings.proposalDestinationId, job.destinationId),
        gt(deliveries.updatedAt, new Date(Date.now() - 120_000)),
      ),
    );
  if (!active?.sealed)
    return { status: "cancelled", failure: "destination_changed" };
  if (
    active.publishedAt?.toISOString() !== published.publishedAt ||
    active.status !== published.status
  )
    return { status: "cancelled", failure: null };
  // The edit racing the projection may only have changed a label. Reload the
  // public view on the next pass before deciding whether it is superseded.
  if (active.version !== target.version) return { status: "refresh" };
  const url = readDiscordWebhook(
    active.sealed,
    runtime.key,
    `${target.slug}/proposals/${job.destinationId}`,
  );
  if (!url) return { status: "attention", failure: "credential" };
  return deliverDiscordWebhook(
    url,
    discordScheduleChangeMessage({
      locale: active.locale,
      origin: runtime.origin,
      slug: target.slug,
      fixtureId: job.fixtureId,
      kind: job.kind,
      roundName: published.roundName,
      fixtureLabel: published.label,
      home: published.home.team?.name ?? null,
      away: published.away.team?.name ?? null,
      previousStart: job.previousStart?.toISOString() ?? null,
      officialStart,
      recipientUids: recipients.map((r) => r.uid),
    }),
    null,
    send,
  );
}

export async function drainDiscordFixtureChanges(
  send: WebhookFetch = discordFetch,
) {
  const runtime = discordResultRuntime();
  if (!runtime || remoteMode() || !process.env.DATABASE_URL) return;
  for (let i = 0; i < 8; i++) {
    const job = await claimNext(new Date());
    if (!job) return;
    const outcome = await sendChange(job, runtime, send);
    const now = new Date();
    if (outcome.status === "refresh") {
      await db()
        .update(deliveries)
        .set({
          status: "pending",
          failure: null,
          attempts: job.attempts - 1,
          updatedAt: now,
          nextAttemptAt: new Date(now.getTime() + 1000),
        })
        .where(claimKey(job));
      continue;
    }
    await db()
      .update(deliveries)
      .set(discordDeliveryUpdate(outcome, job.attempts, now))
      .where(claimKey(job));
  }
}
