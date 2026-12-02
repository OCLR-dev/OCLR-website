import { db } from "@/db";
import {
  captainDiscordBindings,
  discordResultSettings as settings,
  discordScheduleDeliveries as deliveries,
  scheduleRequests,
  users,
} from "@/db/schema";
import { and, asc, eq, gt, inArray, lte } from "drizzle-orm";
import { fetch as discordFetch } from "undici";
import { getPublicEdition } from "./content";
import { remoteMode } from "./data-source";
import {
  discordScheduleChangeMessage,
  discordScheduleMessage,
} from "./discord-result-message";
import {
  discordResultRuntime,
  readDiscordWebhook,
} from "./discord-result-secret";
import {
  deliverDiscordWebhook,
  type WebhookFetch,
  type WebhookOutcome,
} from "./discord-webhook-delivery";
import { publicFixture } from "./public-competition";
import { HttpError } from "./http-error";
import { readScheduleContext } from "./schedule-data";
import {
  scheduleProposalTimes,
  scheduleResponseReminderAt,
  scheduleStatus,
} from "./schedule-model";

type Delivery = typeof deliveries.$inferSelect;
type Outcome =
  | WebhookOutcome
  | { status: "cancelled"; failure: Delivery["failure"] }
  | { status: "deferred"; until: Date };
const jobKey = (job: Delivery) =>
  and(
    eq(deliveries.requestId, job.requestId),
    eq(deliveries.version, job.version),
    eq(deliveries.responseReminder, job.responseReminder),
  );

async function claimProposal(now: Date) {
  return db().transaction(async (tx) => {
    // A worker that disappeared while posting may already have reached Discord.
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

async function reminderTarget(
  proposal: typeof scheduleRequests.$inferSelect,
  respondingCaptain: number,
) {
  return db().transaction(
    async (tx) => {
      const [recipient] = await tx
        .select({ osuId: users.osuId, username: users.username })
        .from(users)
        .where(eq(users.osuId, respondingCaptain));
      if (!recipient) return null;
      // Use the captain workspace's current eligibility, including appointments,
      // active memberships, referee activity, result drafts and the saved basis.
      let context;
      try {
        context = await readScheduleContext(
          tx,
          recipient,
          proposal.editionSlug,
        );
      } catch (error) {
        if (
          error instanceof HttpError &&
          (error.status === 403 || error.status === 404)
        )
          return null;
        throw error;
      }
      const fixture = context.matches.find(
        ({ fixture }) => fixture.id === proposal.fixtureId,
      )?.fixture;
      if (!fixture) return null;
      const live = context.match(fixture);
      if (
        scheduleStatus(
          proposal.status,
          live.eligible,
          proposal.basis,
          live.basis,
          proposal.proposedAt.toISOString(),
          context.now,
          proposal.proposedTimes,
        ) !== "waiting"
      )
        return null;
      return {
        edition: context.state.configuration,
        fixture: context.publicFixtures.find(
          (match) => match.id === fixture.id,
        ),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

async function checkReminderTime(
  job: Delivery,
  proposal: typeof scheduleRequests.$inferSelect,
  deadline: number,
): Promise<Outcome | null> {
  const [original] = await db()
    .select({
      status: deliveries.status,
      nextAttemptAt: deliveries.nextAttemptAt,
      updatedAt: deliveries.updatedAt,
    })
    .from(deliveries)
    .where(
      and(
        eq(deliveries.requestId, job.requestId),
        eq(deliveries.version, job.version),
        eq(deliveries.responseReminder, false),
      ),
    );
  const now = Date.now();
  if (original?.status === "pending" || original?.status === "sending") {
    // Give the original (including a manual re-send) time to finish its POST.
    const afterOriginal = Math.max(
      now + 10_000,
      original.nextAttemptAt.getTime(),
    );
    return {
      status: "deferred",
      until: new Date(Math.min(afterOriginal, deadline)),
    };
  }
  const notifiedAt = Math.max(
    proposal.updatedAt.getTime(),
    original?.updatedAt.getTime() ?? 0,
  );
  const due = scheduleResponseReminderAt(notifiedAt, deadline);
  return due.getTime() > now ? { status: "deferred", until: due } : null;
}

async function sendProposal(
  job: Delivery,
  runtime: NonNullable<ReturnType<typeof discordResultRuntime>>,
  send: WebhookFetch,
): Promise<Outcome> {
  const [proposal] = await db()
    .select()
    .from(scheduleRequests)
    .where(eq(scheduleRequests.id, job.requestId));
  const awaitingResponse = !job.agreedStart && !job.decision;
  if (
    !proposal?.fixtureId ||
    (awaitingResponse &&
      (proposal.status !== "waiting" || proposal.version !== job.version))
  )
    return { status: "cancelled", failure: null };

  // Approval is terminal. Its version identifies the approval job even if the
  // worker also has an earlier agreement for this request in its queue.
  const approved =
    proposal.status === "approved" && proposal.version === job.version;
  const slug = proposal.editionSlug;
  const times = job.agreedStart
    ? [job.agreedStart.toISOString()]
    : scheduleProposalTimes(
        proposal.proposedAt.toISOString(),
        proposal.proposedTimes,
      ).filter((time) => Date.parse(time) > Date.now());
  const proposedByHome = proposal.proposerId === proposal.basis.homeCaptainId;
  const respondingCaptain = proposedByHome
    ? proposal.basis.awayCaptainId
    : proposal.basis.homeCaptainId;
  const deadline = Math.min(
    Date.parse(proposal.basis.scheduledAt),
    ...times.map(Date.parse),
  );
  if (job.responseReminder) {
    if (!times.length || deadline <= Date.now())
      return { status: "cancelled", failure: null };
    const delay = await checkReminderTime(job, proposal, deadline);
    if (delay) return delay;
  }
  const target = job.responseReminder
    ? await reminderTarget(proposal, respondingCaptain)
    : null;
  const edition = job.responseReminder
    ? target?.edition
    : await getPublicEdition(slug);
  const fixture = job.responseReminder
    ? target?.fixture
    : edition && (await publicFixture(slug, proposal.fixtureId));
  if (
    !edition ||
    !fixture?.confirmed ||
    !fixture.home.team ||
    !fixture.away.team ||
    fixture.home.team.id !== proposal.basis.homeTeamId ||
    fixture.away.team.id !== proposal.basis.awayTeamId ||
    (approved && fixture.scheduledAt !== job.agreedStart?.toISOString()) ||
    (awaitingResponse &&
      (fixture.scheduledAt !== proposal.basis.scheduledAt ||
        Date.parse(fixture.scheduledAt) <= Date.now() ||
        fixture.status !== "scheduled")) ||
    (awaitingResponse && !times.length)
  )
    return { status: "cancelled", failure: null };

  const recipients =
    job.decision?.captainIds ??
    (approved
      ? [proposal.basis.homeCaptainId, proposal.basis.awayCaptainId]
      : [job.agreedStart ? proposal.proposerId : respondingCaptain]);
  // Recheck both the current proposal and its edition destination immediately before the POST.
  const rows = await db()
    .select({
      recipientUid: captainDiscordBindings.discordUserId,
      destination: settings.proposalDestinationId,
      enabled: settings.proposalsEnabled,
      manual: deliveries.manual,
      locale: settings.locale,
      sealed: settings.proposalSealedUrl,
      version: scheduleRequests.version,
      status: scheduleRequests.status,
    })
    .from(deliveries)
    .innerJoin(scheduleRequests, eq(scheduleRequests.id, deliveries.requestId))
    .innerJoin(settings, eq(settings.editionSlug, scheduleRequests.editionSlug))
    .leftJoin(
      captainDiscordBindings,
      and(
        eq(captainDiscordBindings.editionSlug, scheduleRequests.editionSlug),
        inArray(captainDiscordBindings.captainId, recipients),
      ),
    )
    .where(
      and(
        jobKey(job),
        eq(deliveries.status, "sending"),
        eq(deliveries.updatedAt, job.updatedAt),
        gt(deliveries.updatedAt, new Date(Date.now() - 120_000)),
      ),
    )
    .orderBy(asc(captainDiscordBindings.captainId));
  const [active] = rows;
  if (
    !active ||
    (!active.enabled && !active.manual) ||
    active.destination !== job.destinationId
  )
    return { status: "cancelled", failure: "destination_changed" };
  if (
    awaitingResponse &&
    (active.status !== "waiting" || active.version !== job.version)
  )
    return { status: "cancelled", failure: null };
  const url =
    active.sealed &&
    readDiscordWebhook(
      active.sealed,
      runtime.key,
      `${slug}/proposals/${job.destinationId}`,
    );
  if (!url) return { status: "attention", failure: "credential" };
  const context = {
    origin: runtime.origin,
    slug,
    locale: active.locale,
    roundName: fixture.roundName,
    fixtureLabel: fixture.label,
    home: fixture.home.team.name,
    away: fixture.away.team.name,
    recipientUids: rows.flatMap((row) =>
      row.recipientUid ? [row.recipientUid] : [],
    ),
  };
  if (job.decision) {
    return deliverDiscordWebhook(
      url,
      discordScheduleChangeMessage({
        ...context,
        kind: job.decision.kind,
        officialStart: fixture.scheduledAt,
        fixtureCancelled: fixture.status === "cancelled",
      }),
      null,
      send,
    );
  }
  if (job.responseReminder && Date.now() >= deadline)
    return { status: "cancelled", failure: null };
  const actorIsHome =
    job.agreedStart || job.responseReminder ? !proposedByHome : proposedByHome;
  const actingTeam = actorIsHome ? fixture.home.team : fixture.away.team;
  return deliverDiscordWebhook(
    url,
    discordScheduleMessage({
      ...context,
      editionName: edition.name,
      actingTeam: actingTeam.name,
      ...(job.responseReminder && {
        fixtureId: fixture.id,
        artworkTeamId: actingTeam.avatarKey ? actingTeam.id : undefined,
      }),
      kind: job.responseReminder
        ? "response_reminder"
        : approved
          ? "approval"
          : job.agreedStart
            ? "agreement"
            : "proposal",
      official: proposal.basis.scheduledAt,
      times,
    }),
    null,
    send,
  );
}

export async function drainDiscordProposals(send: WebhookFetch = discordFetch) {
  const runtime = discordResultRuntime();
  if (!runtime || remoteMode() || !process.env.DATABASE_URL) return;
  for (let i = 0; i < 8; i++) {
    const job = await claimProposal(new Date());
    if (!job) return;
    const outcome = await sendProposal(job, runtime, send);
    const now = new Date();
    const status =
      outcome.status === "deferred"
        ? "pending"
        : outcome.status === "retry"
          ? job.attempts < 8
            ? "pending"
            : "attention"
          : outcome.status;
    await db()
      .update(deliveries)
      .set({
        status,
        failure:
          outcome.status === "sent" || outcome.status === "deferred"
            ? null
            : outcome.failure,
        ...(outcome.status === "deferred" && { attempts: job.attempts - 1 }),
        updatedAt: now,
        nextAttemptAt:
          outcome.status === "deferred"
            ? outcome.until
            : outcome.status === "retry"
              ? new Date(now.getTime() + outcome.delay)
              : now,
      })
      .where(
        and(
          jobKey(job),
          eq(deliveries.status, "sending"),
          eq(deliveries.updatedAt, job.updatedAt),
        ),
      );
  }
}
