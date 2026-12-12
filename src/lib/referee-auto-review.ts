import { and, asc, eq, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  fixtures,
  refereeAutoReviews as jobs,
  resultAuditEvents,
} from "@/db/schema";
import { assertUserWriteChannel } from "./auth/staff";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import { SYSTEM_RESULT_APPROVER } from "./match-model";
import { approveQueuedRefereeResult, PendingMatchHistory } from "./results";

const maxAttempts = 30;

// A lease outlasts the provider's two-minute history budget. Never hold a
// transaction open while waiting for osu! or for a room to close.
async function claim() {
  return db().transaction(async (tx) => {
    const [due] = await tx
      .select()
      .from(jobs)
      .where(lte(jobs.nextAttemptAt, sql`now()`))
      .orderBy(asc(jobs.nextAttemptAt))
      .limit(1)
      .for("update", { skipLocked: true });
    if (!due) return;
    const [leased] = await tx
      .update(jobs)
      .set({
        attempts: due.attempts + 1,
        nextAttemptAt: sql`now() + interval '3 minutes'`,
      })
      .where(eq(jobs.fixtureId, due.fixtureId))
      .returning();
    return leased;
  });
}

export async function drainRefereeAutoReviews() {
  assertUserWriteChannel();
  for (let i = 0; i < 4; i++) {
    const job = await claim();
    if (!job) return;
    try {
      await approveQueuedRefereeResult(job.eventId, job.attempts);
    } catch (error) {
      const lease = and(
        eq(jobs.fixtureId, job.fixtureId),
        eq(jobs.eventId, job.eventId),
        eq(jobs.attempts, job.attempts),
      );
      const pending = error instanceof PendingMatchHistory;
      const transient =
        !(error instanceof HttpError) ||
        error.status === 429 ||
        error.status >= 500;
      if (transient && job.attempts < maxAttempts) {
        const delay = Math.min(60, 15 * job.attempts);
        await db()
          .update(jobs)
          .set({
            nextAttemptAt: sql`now() + ${delay} * interval '1 second'`,
          })
          .where(lease);
        continue;
      }
      await db().transaction(async (tx) => {
        // Take the audit FK lock before the queue row, as referee corrections do.
        await tx
          .select({ id: fixtures.id })
          .from(fixtures)
          .where(eq(fixtures.id, job.fixtureId))
          .for("key share");
        const [removed] = await tx.delete(jobs).where(lease).returning();
        if (!removed) return;
        await tx.insert(resultAuditEvents).values({
          fixtureId: job.fixtureId,
          actorId: SYSTEM_RESULT_APPROVER,
          action: "result_auto_review_manual",
          detail: {
            refereeEventId: job.eventId,
            externalMatchId: job.matchId,
            attempts: job.attempts,
            reason: pending
              ? "incomplete"
              : transient
                ? "unavailable"
                : "review_required",
          },
        });
      });
    }
  }
}

export function startRefereeAutoReviews() {
  if (remoteMode() || !process.env.DATABASE_URL) return;
  const server = globalThis as typeof globalThis & {
    oclrRefereeReviewTimer?: NodeJS.Timeout;
  };
  if (server.oclrRefereeReviewTimer) return;
  let draining = false;
  server.oclrRefereeReviewTimer = setInterval(async () => {
    if (draining) return;
    draining = true;
    try {
      await drainRefereeAutoReviews();
    } catch {
      console.error("Could not process pending referee reviews.");
    } finally {
      draining = false;
    }
  }, 10_000).unref();
}
