import { seasonSettings } from "./season-settings";
import { validatePlayoffTime } from "./playoff-operations";
import { playoffFormat } from "./playoff-format";
import { createHash } from "node:crypto";
import { and, eq, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  discordResultSettings,
  discordScheduleDeliveries,
  editionEvents,
  editionState,
  fixtures,
  resultAuditEvents,
  scheduleAvailability,
  scheduleEvents,
  scheduleRequests,
} from "@/db/schema";
import type { User } from "./auth/sessions";
import { assertUserWriteChannel } from "./auth/staff";
import { discordResultRuntime } from "./discord-result-secret";
import { HttpError } from "./http-error";
import {
  assertScheduleBrowserChannel,
  readScheduleContext,
} from "./schedule-data";
import {
  activeSchedule,
  scheduleProposalTimes,
  scheduleResponseReminderAt,
  scheduleStatus,
} from "./schedule-model";
import {
  scheduleRequestWrite,
  type ScheduleRequestReceipt,
} from "./scheduling-write-contracts";

type ScheduleDecision =
  (typeof discordScheduleDeliveries.$inferSelect)["decision"];

async function queueScheduleNotice(
  tx: Pick<ReturnType<typeof db>, "select" | "insert" | "update">,
  request: typeof scheduleRequests.$inferSelect,
  decision: ScheduleDecision = null,
) {
  if (request.version > 1) {
    await tx
      .update(discordScheduleDeliveries)
      .set({ status: "cancelled", failure: null, updatedAt: new Date() })
      .where(
        and(
          eq(discordScheduleDeliveries.requestId, request.id),
          lt(discordScheduleDeliveries.version, request.version),
          eq(discordScheduleDeliveries.responseReminder, true),
          eq(discordScheduleDeliveries.status, "pending"),
        ),
      );
  }
  const [destination] = await tx
    .select({ id: discordResultSettings.proposalDestinationId })
    .from(discordResultSettings)
    .where(
      and(
        eq(discordResultSettings.editionSlug, request.editionSlug),
        eq(discordResultSettings.proposalsEnabled, true),
      ),
    );
  if (destination?.id) {
    const notice = {
      requestId: request.id,
      version: request.version,
      destinationId: destination.id,
    };
    await tx.insert(discordScheduleDeliveries).values({
      ...notice,
      agreedStart:
        request.status === "pending" || request.status === "approved"
          ? request.proposedAt
          : null,
      decision,
    });
    if (request.status === "waiting") {
      const candidates = scheduleProposalTimes(
        request.proposedAt.toISOString(),
        request.proposedTimes,
      );
      const deadline = Math.min(
        Date.parse(request.basis.scheduledAt),
        ...candidates.map(Date.parse),
      );
      await tx.insert(discordScheduleDeliveries).values({
        ...notice,
        responseReminder: true,
        nextAttemptAt: scheduleResponseReminderAt(
          request.updatedAt.getTime(),
          deadline,
        ),
      });
    }
  }
}

export async function scheduleCommand(
  actor: User,
  slug: string,
  input: unknown,
): Promise<ScheduleRequestReceipt> {
  assertScheduleBrowserChannel();
  assertUserWriteChannel();
  const parsed = scheduleRequestWrite.request.safeParse(input);
  if (!parsed.success)
    throw new HttpError(
      400,
      "Enter valid schedule details and the current revision.",
    );
  const cmd = parsed.data;
  const hash = createHash("sha256").update(JSON.stringify(cmd)).digest("hex");
  return db().transaction(async (tx) => {
    // Same lock order as role changes, fixture editing, results and referee start.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(17301)`);
    const [lockedEdition] = await tx
      .select()
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    const playoffs = seasonSettings({
      slug,
      seasonSettings: lockedEdition?.configuration?.seasonSettings,
    }).playoffs;
    assertUserWriteChannel();
    const c = await readScheduleContext(tx, actor, slug);
    const f = c.matches.find((m) => m.fixture.id === cmd.fixtureId)?.fixture;
    if (
      !f ||
      (!c.admin &&
        (!c.confirmedIds.has(f.id) ||
          ![f.homeTeamId, f.awayTeamId].includes(c.own!.membership.teamId)))
    )
      throw new HttpError(404, "Fixture not found.");
    if (cmd.action === "notify_discord" && !c.admin)
      throw new HttpError(403, "Schedule management permission is required.");
    const [prior] = await tx
      .select()
      .from(scheduleEvents)
      .where(
        and(
          eq(scheduleEvents.editionSlug, slug),
          eq(scheduleEvents.actorId, actor.osuId),
          eq(scheduleEvents.requestKey, cmd.requestKey),
        ),
      );
    if (prior) {
      if (prior.requestHash !== hash)
        throw new HttpError(
          409,
          "This request key was already used for a different operation.",
        );
      return { saved: true };
    }
    const live = c.match(f);
    if (!live.eligible || !live.basis)
      throw new HttpError(
        409,
        "This fixture is no longer available for rescheduling.",
      );
    if (f.version !== cmd.expectedFixtureVersion)
      throw new HttpError(
        409,
        "The schedule changed. Reload before continuing.",
      );
    let requestId: string | null = null;
    let detail: Record<string, unknown>;
    if (cmd.action === "availability") {
      if (
        !c.own ||
        ![f.homeTeamId, f.awayTeamId].includes(c.own.membership.teamId)
      )
        throw new HttpError(
          403,
          "Only current players can save their own availability.",
        );
      const [before] = await tx
        .select({ version: scheduleAvailability.version })
        .from(scheduleAvailability)
        .where(
          and(
            eq(scheduleAvailability.fixtureId, f.id),
            eq(scheduleAvailability.userId, actor.osuId),
          ),
        );
      if ((before?.version ?? 0) !== cmd.expectedVersion)
        throw new HttpError(
          409,
          "The schedule changed. Reload before continuing.",
        );
      await tx
        .insert(scheduleAvailability)
        .values({
          fixtureId: f.id,
          userId: actor.osuId,
          membershipId: c.own.membership.id,
          intervals: cmd.intervals,
          version: cmd.expectedVersion + 1,
        })
        .onConflictDoUpdate({
          target: [scheduleAvailability.fixtureId, scheduleAvailability.userId],
          set: {
            intervals: cmd.intervals,
            version: cmd.expectedVersion + 1,
            membershipId: c.own.membership.id,
          },
        });
      detail = { fixtureId: f.id, version: cmd.expectedVersion + 1 }; // personal intervals are not copied into shared audit/history
    } else {
      const isCaptain = [
        live.basis.homeCaptainId,
        live.basis.awayCaptainId,
      ].includes(actor.osuId);
      if (
        !isCaptain &&
        !(
          c.admin &&
          ["approve", "reject", "notify_discord"].includes(cmd.action)
        )
      )
        throw new HttpError(
          403,
          "Only the participating captains can negotiate this request.",
        );
      const rows = await tx
        .select()
        .from(scheduleRequests)
        .where(
          and(
            eq(scheduleRequests.fixtureId, f.id),
            eq(scheduleRequests.editionSlug, slug),
          ),
        );
      for (const row of rows)
        if (
          activeSchedule(row.status) &&
          scheduleStatus(
            row.status,
            true,
            row.basis,
            live.basis,
            row.proposedAt.toISOString(),
            c.now,
            row.proposedTimes,
          ) === "expired"
        )
          await tx
            .update(scheduleRequests)
            .set({
              status: "expired",
              version: row.version + 1,
              updatedAt: new Date(),
            })
            .where(eq(scheduleRequests.id, row.id));
      const before = cmd.requestId
        ? rows.find((r) => r.id === cmd.requestId)
        : null;
      if (
        cmd.requestId &&
        (!before ||
          before.version !== cmd.expectedVersion ||
          scheduleStatus(
            before.status,
            true,
            before.basis,
            live.basis,
            before.proposedAt.toISOString(),
            c.now,
            before.proposedTimes,
          ) === "expired")
      )
        throw new HttpError(
          409,
          "The schedule changed. Reload before continuing.",
        );
      if (cmd.action === "notify_discord") {
        if (before?.status !== "waiting")
          throw new HttpError(
            409,
            "The schedule changed. Reload before continuing.",
          );
        if (!discordResultRuntime())
          throw new HttpError(
            503,
            "Discord result notification storage is unavailable.",
          );
        const [settings] = await tx
          .select({
            destinationId: discordResultSettings.proposalDestinationId,
          })
          .from(discordResultSettings)
          .where(eq(discordResultSettings.editionSlug, slug));
        if (!settings?.destinationId)
          throw new HttpError(
            400,
            "Save a captains’ channel webhook in tournament settings first.",
          );
        const deliveryKey = and(
          eq(discordScheduleDeliveries.requestId, before.id),
          eq(discordScheduleDeliveries.version, before.version),
          eq(discordScheduleDeliveries.responseReminder, false),
        );
        const [job] = await tx
          .select()
          .from(discordScheduleDeliveries)
          .where(deliveryKey)
          .for("update");
        const now = new Date();
        if (!job) {
          await tx.insert(discordScheduleDeliveries).values({
            requestId: before.id,
            version: before.version,
            destinationId: settings.destinationId,
            manual: true,
          });
        } else if (job.status === "pending" || job.status === "sending") {
          // Keep the existing claim, retry count and Discord retry deadline.
          await tx
            .update(discordScheduleDeliveries)
            .set({ manual: true })
            .where(deliveryKey);
        } else {
          if (
            job.destinationId === settings.destinationId &&
            ((job.status === "sent" &&
              now.getTime() - job.updatedAt.getTime() < 60_000) ||
              (job.failure === "rate_limited" && job.nextAttemptAt > now))
          )
            throw new HttpError(
              429,
              "Please wait before sending this Discord notification again.",
            );
          await tx
            .update(discordScheduleDeliveries)
            .set({
              destinationId: settings.destinationId,
              manual: true,
              status: "pending",
              failure: null,
              attempts: 0,
              nextAttemptAt: now,
              updatedAt: now,
            })
            .where(deliveryKey);
        }
        requestId = before.id;
        detail = { fixtureId: f.id, version: before.version };
      } else if (cmd.action === "propose") {
        if (!isCaptain)
          throw new HttpError(
            403,
            "Only the participating captains can negotiate this request.",
          );
        const times = (
          "proposedTimes" in cmd ? cmd.proposedTimes : [cmd.proposedAt]
        ).map((value) => new Date(value).toISOString());
        if (
          times.some((value) => {
            const instant = Date.parse(value);
            return instant <= c.now || instant === f.scheduledAt!.getTime();
          })
        )
          throw new HttpError(
            400,
            "Choose a future time different from the official time.",
          );
        if (new Set(times).size !== times.length)
          throw new HttpError(400, "Choose distinct proposed times.");
        if (before && before.status !== "waiting")
          throw new HttpError(
            409,
            "Withdraw the pending request before proposing another time.",
          );
        if (
          !before &&
          (cmd.expectedVersion !== 0 ||
            rows.some(
              (r) =>
                activeSchedule(r.status) &&
                scheduleStatus(
                  r.status,
                  true,
                  r.basis,
                  live.basis,
                  r.proposedAt.toISOString(),
                  c.now,
                  r.proposedTimes,
                ) !== "expired",
            ))
        )
          throw new HttpError(
            409,
            "An active request already exists. Reload before continuing.",
          );
        const values = {
          basis: live.basis,
          proposedAt: new Date(times[0]),
          proposedTimes: times,
          proposerId: actor.osuId,
          status: "waiting" as const,
          version: (before?.version ?? 0) + 1,
          updatedAt: new Date(),
          decisionNote: null,
        };
        const [after] = before
          ? await tx
              .update(scheduleRequests)
              .set(values)
              .where(eq(scheduleRequests.id, before.id))
              .returning()
          : await tx
              .insert(scheduleRequests)
              .values({
                ...values,
                fixtureId: f.id,
                fixtureSnapshotId: f.id,
                editionSlug: slug,
                label: f.label,
              })
              .returning();
        requestId = after.id;
        await queueScheduleNotice(tx, after);
        detail = { before: before ?? null, after };
      } else {
        if (!before || !activeSchedule(before.status))
          throw new HttpError(
            409,
            "The schedule changed. Reload before continuing.",
          );
        if (
          cmd.action === "accept" &&
          (before.status !== "waiting" ||
            before.proposerId === actor.osuId ||
            !isCaptain)
        )
          throw new HttpError(
            403,
            "The other captain must confirm this proposal.",
          );
        if (
          cmd.action === "withdraw" &&
          (!isCaptain ||
            (before.status === "waiting" && before.proposerId !== actor.osuId))
        )
          throw new HttpError(
            403,
            "You can only withdraw your own proposal or agreement.",
          );
        const review =
          cmd.action === "approve" ||
          (cmd.action === "reject" && before.status === "pending");
        if (review && (!c.admin || isCaptain || before.status !== "pending"))
          throw new HttpError(
            403,
            "An independent schedule administrator must review this request.",
          );
        if (
          cmd.action === "reject" &&
          before.status === "waiting" &&
          (!isCaptain || before.proposerId === actor.osuId)
        )
          throw new HttpError(
            403,
            "The other captain must respond to this proposal.",
          );
        if (review && cmd.action === "reject" && !cmd.decisionNote)
          throw new HttpError(
            400,
            "Explain the rejected schedule request to both captains.",
          );
        let proposedAt = before.proposedAt;
        if (cmd.action === "accept") {
          const times = scheduleProposalTimes(
            before.proposedAt.toISOString(),
            before.proposedTimes,
          );
          const chosen = cmd.proposedAt
            ? new Date(cmd.proposedAt).toISOString()
            : times.length === 1
              ? times[0]
              : null;
          if (!chosen || !times.includes(chosen) || Date.parse(chosen) <= c.now)
            throw new HttpError(
              400,
              "Choose one of the future proposed times.",
            );
          proposedAt = new Date(chosen);
        }
        const status =
          cmd.action === "accept"
            ? "pending"
            : cmd.action === "approve"
              ? "approved"
              : cmd.action === "withdraw"
                ? "withdrawn"
                : "rejected";
        const [after] = await tx
          .update(scheduleRequests)
          .set({
            status,
            proposedAt,
            version: before.version + 1,
            decisionNote: cmd.decisionNote ?? null,
            updatedAt: new Date(),
          })
          .where(eq(scheduleRequests.id, before.id))
          .returning();
        if (cmd.action === "approve") {
          if (playoffFormat(slug, playoffs))
            validatePlayoffTime(
              c.matches.map((m) => m.fixture),
              f.id,
              before.proposedAt,
            );
          const [updated] = await tx
            .update(fixtures)
            .set({
              scheduledAt: before.proposedAt,
              version: f.version + 1,
              updatedAt: new Date(),
            })
            .where(eq(fixtures.id, f.id))
            .returning();
          await tx.insert(resultAuditEvents).values({
            fixtureId: f.id,
            actorId: actor.osuId,
            action: "fixture_reschedule",
            detail: {
              entity: { type: "fixture", id: f.id },
              before: f,
              after: updated,
              requestId: before.id,
            },
          });
        }
        const captains = [
          before.basis.homeCaptainId,
          before.basis.awayCaptainId,
        ];
        let decision: ScheduleDecision = null;
        if (cmd.action === "withdraw") {
          decision = {
            kind: "withdrawn",
            captainIds: captains.filter((id) => id !== actor.osuId),
          };
        } else if (cmd.action === "reject") {
          decision = review
            ? { kind: "rejected", captainIds: captains }
            : { kind: "declined", captainIds: [before.proposerId] };
        }
        await queueScheduleNotice(tx, after, decision);
        requestId = after.id;
        detail = { before, after };
      }
    }
    await tx.insert(scheduleEvents).values({
      editionSlug: slug,
      requestId,
      actorId: actor.osuId,
      requestKey: cmd.requestKey,
      requestHash: hash,
      action: cmd.action,
      detail,
    });
    await tx.insert(editionEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      kind: "competition_schedule",
      detail: { action: cmd.action, requestId, ...detail },
    });
    return { saved: true };
  });
}
