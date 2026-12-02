import { and, asc, eq, gt, inArray, lte } from "drizzle-orm";
import { fetch as discordFetch } from "undici";
import { db } from "@/db";
import {
  captainDiscordBindings as bindings,
  discordNextMatches as deliveries,
  discordResultSettings as settings,
  fixtures,
  teams,
} from "@/db/schema";
import { editionOperationState } from "./archive-guard";
import { remoteMode } from "./data-source";
import { fixtureHasNotStarted } from "./discord-match-reminders";
import { knockoutPair, upcomingKnockout } from "./discord-next-match-queue";
import { discordKnockoutMessage } from "./discord-result-message";
import {
  discordResultRuntime,
  readDiscordWebhook,
} from "./discord-result-secret";
import {
  deliverDiscordWebhook,
  type WebhookFetch,
  type WebhookOutcome,
} from "./discord-webhook-delivery";
import { publicCompetition } from "./public-competition";

type Delivery = typeof deliveries.$inferSelect;
const leaseMs = 120_000;
const key = (job: Delivery) =>
  and(
    eq(deliveries.fixtureId, job.fixtureId),
    eq(deliveries.teamOneId, job.teamOneId),
    eq(deliveries.teamTwoId, job.teamTwoId),
  );
const claimKey = (job: Delivery) =>
  and(
    key(job),
    eq(deliveries.status, "sending"),
    eq(deliveries.updatedAt, job.updatedAt),
  );

async function claimNext() {
  return db().transaction(async (tx) => {
    const now = new Date();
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
      .where(key(job))
      .returning();
    return claimed;
  });
}

async function prepareMessage(
  job: Delivery,
  runtime: NonNullable<ReturnType<typeof discordResultRuntime>>,
) {
  return db().transaction(
    async (tx) => {
      const [target] = await tx
        .select({
          slug: fixtures.editionSlug,
          locale: settings.locale,
          sealed: settings.proposalSealedUrl,
        })
        .from(deliveries)
        .innerJoin(fixtures, eq(fixtures.id, deliveries.fixtureId))
        .innerJoin(settings, eq(settings.editionSlug, fixtures.editionSlug))
        .where(
          and(
            claimKey(job),
            gt(deliveries.updatedAt, new Date(Date.now() - leaseMs)),
            eq(settings.proposalsEnabled, true),
            eq(settings.proposalDestinationId, job.destinationId),
            fixtureHasNotStarted(tx),
          ),
        )
        .for("share");
      if (!target?.sealed) return null;
      const edition = await editionOperationState(target.slug, tx);
      if (
        !edition?.configuration?.published ||
        edition.hasArchive ||
        edition.configuration.status === "completed"
      )
        return null;
      const competition = await publicCompetition(target.slug, tx);
      const match = competition?.fixtures.find((f) => f.id === job.fixtureId);
      if (!match?.home.team || !match.away.team || !upcomingKnockout(match))
        return null;
      const pair = knockoutPair(match);
      if (pair?.teamOneId !== job.teamOneId || pair.teamTwoId !== job.teamTwoId)
        return null;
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
            eq(teams.editionSlug, target.slug),
            inArray(teams.id, [job.teamOneId, job.teamTwoId]),
          ),
        )
        .orderBy(asc(bindings.discordUserId));
      return {
        status: "post" as const,
        url: readDiscordWebhook(
          target.sealed,
          runtime.key,
          `${target.slug}/proposals/${job.destinationId}`,
        ),
        message: discordKnockoutMessage({
          locale: target.locale,
          origin: runtime.origin,
          slug: target.slug,
          fixtureId: match.id,
          roundName: match.roundName,
          fixtureLabel: match.label,
          home: match.home.team.name,
          away: match.away.team.name,
          scheduledAt: match.scheduledAt,
          pool: match.pool,
          artworkTeamId: [match.home.team, match.away.team].find(
            (team) => team.avatarKey,
          )?.id,
          recipientUids: recipients.map((r) => r.uid),
        }),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

export async function drainDiscordNextMatches(
  send: WebhookFetch = discordFetch,
) {
  const runtime = discordResultRuntime();
  if (!runtime || remoteMode() || !process.env.DATABASE_URL) return;
  await db()
    .update(deliveries)
    .set({ status: "attention", failure: "uncertain", updatedAt: new Date() })
    .where(
      and(
        eq(deliveries.status, "sending"),
        lte(deliveries.updatedAt, new Date(Date.now() - leaseMs)),
      ),
    );
  for (let i = 0; i < 8; i++) {
    const job = await claimNext();
    if (!job) return;
    // Only a failed POST is ambiguous. Reads can safely be retried after a
    // transient database error (e.g. a concurrent publication changing).
    const plan = await prepareMessage(job, runtime).catch(() => ({
      status: "retry" as const,
      failure: "unavailable" as const,
      delay: 30_000,
    }));
    let outcome: WebhookOutcome | { status: "cancelled"; failure: null };
    if (!plan) outcome = { status: "cancelled", failure: null };
    else if (plan.status === "retry") outcome = plan;
    else if (!plan.url)
      outcome = { status: "attention", failure: "credential" };
    else
      outcome = await deliverDiscordWebhook(plan.url, plan.message, null, send);
    const now = new Date();
    const status =
      outcome.status === "retry"
        ? job.attempts < 8
          ? "pending"
          : "attention"
        : outcome.status;
    await db()
      .update(deliveries)
      .set({
        status,
        failure: outcome.status === "sent" ? null : outcome.failure,
        updatedAt: now,
        nextAttemptAt:
          outcome.status === "retry"
            ? new Date(now.getTime() + outcome.delay)
            : now,
      })
      .where(claimKey(job));
  }
}
