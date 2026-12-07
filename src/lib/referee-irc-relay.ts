import { and, desc, eq, gt, inArray, notLike, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  fixtureReferees,
  fixtures,
  refereeIrcCommands as commands,
  refereeIrcConnections as connections,
  users,
} from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { HttpError } from "./http-error";
import { refereeCommand } from "./referee";
import {
  refereeCommands,
  refereeCountdownMaxSeconds,
} from "./referee-commands";
import {
  allowedMakeCommand,
  confirmsIrcCommand,
  normalizedIrcUsername,
  observedIrcStart,
  observedIrcReply,
  safeIrcMessages,
} from "./referee-irc-model";
import {
  assertRefereeRoomClosable,
  expireIrcCommands,
  lockRefereeIrc,
  type IrcTransaction,
} from "./referee-irc-transaction";
import {
  refereeRelayWrite,
  type RefereeRelayReceipt,
} from "./referee-relay-contract";
import {
  bpSyncSource,
  bpFollowUp,
  isSavedTurnNotice,
  selectionSyncSuperseded,
  isBpNotice,
  isScoreNotice,
  scoreNoticePrefix,
  scoreNoticeSource,
} from "./referee-sync";
import { assertRefereeAccess, readRefereeWorkspace } from "./referee-workspace";

type DesktopActor = User & { sessionId: string };

function confirmedReceipt(
  selection: (typeof commands.$inferSelect)["selection"],
) {
  return {
    status: "confirmed" as const,
    confirmedAt: new Date(),
    recordError: null,
    // Keep the pinned attempt available until the actual start is observed.
    ...(selection && "attemptId" in selection
      ? { selection: { ...selection, countdownConfirmed: true as const } }
      : {}),
  };
}

async function assigned(
  tx: IrcTransaction,
  actor: DesktopActor,
  fixtureId: string,
) {
  if (!refereeRelayWrite.parameters.fixtureId.safeParse(fixtureId).success)
    throw new HttpError(404, "Fixture not found.");
  const [f] = await tx
    .select()
    .from(fixtures)
    .where(eq(fixtures.id, fixtureId));
  if (!f) throw new HttpError(404, "Fixture not found.");
  await assertRefereeAccess(tx, actor, f.editionSlug, fixtureId, true);
  await assertOperationalEdition(f.editionSlug, tx);
  if (
    !(
      await tx
        .select()
        .from(fixtureReferees)
        .where(
          and(
            eq(fixtureReferees.fixtureId, fixtureId),
            eq(fixtureReferees.userId, actor.osuId),
          ),
        )
    ).length
  )
    throw new HttpError(403, "You are not assigned to this fixture.");
  return f.editionSlug;
}
export async function refereeIrcRelay(
  actor: DesktopActor,
  fixtureId: string,
  input: unknown,
): Promise<RefereeRelayReceipt> {
  const parsed = refereeRelayWrite.request.safeParse(input);
  if (!parsed.success) throw new HttpError(400, "Invalid IRC relay request.");
  const action = parsed.data;
  return db().transaction(async (tx) => {
    await lockRefereeIrc(tx);
    const slug = await assigned(tx, actor, fixtureId);
    if (action.action === "bind") {
      if (
        normalizedIrcUsername(action.ircUsername) !==
        normalizedIrcUsername(actor.username)
      )
        throw new HttpError(
          403,
          "The IRC identity does not match the authorized osu! account.",
        );
      await tx
        .update(connections)
        .set({ status: "revoked", messages: [] })
        .where(eq(connections.fixtureId, fixtureId));
      await tx
        .update(commands)
        .set({ status: "unknown" })
        .where(
          and(
            eq(commands.fixtureId, fixtureId),
            inArray(commands.status, ["queued", "sending", "sent"]),
          ),
        );
      const [c] = await tx
        .insert(connections)
        .values({
          fixtureId,
          editionSlug: slug,
          actorId: actor.osuId,
          desktopSessionId: actor.sessionId,
          roomId: action.roomId,
          ircUsername: action.ircUsername,
        })
        .returning();
      return {
        connectionId: c.id,
        sequence: 0,
        command: null,
        receiptReasons: true,
        creationReasons: true,
        forceMake: true,
        bpSync: true,
        scoreNotices: true,
        namedScoreNotices: true,
      };
    }
    const [c] = await tx
      .select()
      .from(connections)
      .where(
        and(
          eq(connections.id, action.connectionId),
          eq(connections.fixtureId, fixtureId),
          eq(connections.actorId, actor.osuId),
          eq(connections.desktopSessionId, actor.sessionId),
        ),
      );
    if (!c || c.status === "revoked")
      throw new HttpError(403, "The IRC connection has been revoked.");
    if (action.action === "disconnect") {
      await tx
        .update(connections)
        .set({ status: "revoked", messages: [] })
        .where(eq(connections.id, c.id));
      await tx
        .update(commands)
        .set({ status: "unknown" })
        .where(
          and(
            eq(commands.connectionId, c.id),
            inArray(commands.status, ["queued", "sending", "sent"]),
          ),
        );
      return { connectionId: c.id, sequence: c.sequence, command: null };
    }
    if (action.sequence <= c.sequence)
      return { connectionId: c.id, sequence: c.sequence, command: null };
    if (
      action.roomId !== undefined &&
      c.roomId !== 0 &&
      c.roomId !== action.roomId
    )
      throw new HttpError(409, "The IRC room binding changed.");
    if (action.roomId !== undefined && c.roomId === 0) {
      const [creation] = await tx
        .select()
        .from(commands)
        .where(
          and(
            eq(commands.connectionId, c.id),
            eq(commands.target, "BanchoBot"),
            inArray(commands.status, ["sending", "sent", "unknown"]),
          ),
        );
      if (!creation || !allowedMakeCommand(creation.text))
        throw new HttpError(409, "No dispatched room creation.");
    }
    const messages = safeIrcMessages(action.projection.messages);
    await tx
      .update(connections)
      .set({
        sequence: action.sequence,
        bpSync: action.bpSync === true,
        ...(action.roomId !== undefined ? { roomId: action.roomId } : {}),
        status: action.projection.status,
        messages,
        lastSeenAt: new Date(),
      })
      .where(eq(connections.id, c.id));
    // Expire before processing receipts: a late reply cannot revive an expired
    // command or finalize a legacy BP intent after the ambiguity deadline.
    await expireIrcCommands(tx, c.id);
    for (const receipt of action.receipts) {
      const [command] = await tx
        .select()
        .from(commands)
        .where(
          and(
            eq(commands.id, receipt.commandId),
            eq(commands.connectionId, c.id),
          ),
        );
      if (!command || !["sending", "sent"].includes(command.status)) continue;
      if (receipt.status === "notified") {
        if (
          !(
            (command.automation?.step === "notice" &&
              isBpNotice(command.text)) ||
            (isScoreNotice(command.text) &&
              (!command.automation ||
                ["notice", "turn"].includes(command.automation.step)))
          ) ||
          command.selection
        )
          continue;
        await tx
          .update(commands)
          .set({ status: "notified" })
          .where(eq(commands.id, command.id));
        continue;
      }
      if (receipt.status === "confirmed") {
        if (
          !confirmsIrcCommand(command.text, command.target, receipt.evidence) ||
          !messages.some(
            (m) =>
              !command.baselineMessageIds.includes(m.id) &&
              m.sender === receipt.evidence?.sender &&
              m.text === receipt.evidence?.text,
          )
        )
          continue;
        if (command.selection && "entryId" in command.selection) {
          const [issuer] = await tx
            .select()
            .from(users)
            .where(eq(users.osuId, command.actorId));
          try {
            if (!issuer)
              throw new HttpError(403, "Referee access has changed.");
            await refereeCommand(
              issuer,
              slug,
              fixtureId,
              {
                action: "record_selection",
                ...command.selection,
                requestKey: command.requestKey,
              },
              tx,
            );
          } catch (error) {
            if (!(error instanceof HttpError)) throw error;
            await tx
              .update(commands)
              .set({
                status: "record_failed",
                recordError: error.message,
                confirmedAt: new Date(),
              })
              .where(eq(commands.id, command.id));
            continue;
          }
        }
        await tx
          .update(commands)
          .set(
            command.text === "!mp close"
              ? { status: "sent" }
              : confirmedReceipt(command.selection),
          )
          .where(eq(commands.id, command.id));
      } else
        await tx
          .update(commands)
          .set({
            status: receipt.status,
            ...(["failed", "unknown"].includes(receipt.status) && receipt.reason
              ? { recordError: `relay:${receipt.reason}` }
              : {}),
          })
          .where(eq(commands.id, command.id));
    }
    if (action.projection.status === "connected" && c.roomId > 0) {
      const now = Date.now();
      const [start] = await tx
        .select()
        .from(commands)
        .where(
          and(
            eq(commands.connectionId, c.id),
            gt(
              commands.dispatchedAt,
              new Date(now - refereeCountdownMaxSeconds * 1000 - 10000),
            ),
          ),
        )
        .orderBy(desc(commands.dispatchedAt), desc(commands.createdAt))
        .limit(1);
      const awaitingReply =
        start?.status === "sent" ||
        (start?.status === "unknown" &&
          start.recordError === "relay:reply_timeout") ||
        (start?.automation &&
          start.status === "failed" &&
          start.recordError === "relay:bancho_rejected");
      const elapsed = start?.dispatchedAt
        ? now - start.dispatchedAt.getTime()
        : Infinity;
      if (
        start?.dispatchedAt &&
        (!start.selection || "attemptId" in start.selection) &&
        start.target === `#mp_${c.roomId}` &&
        awaitingReply &&
        elapsed <= 45000 &&
        observedIrcReply(
          messages,
          start.baselineMessageIds,
          c.ircUsername,
          start.text,
          start.target,
          start.dispatchedAt,
        )
      ) {
        await tx
          .update(commands)
          .set(confirmedReceipt(start.selection))
          .where(eq(commands.id, start.id));
      }
      const attempt =
        start?.selection && "attemptId" in start.selection
          ? start.selection
          : null;
      const delay = Number(/^!mp start (\d+)$/.exec(start?.text ?? "")?.[1]);
      if (
        start &&
        attempt &&
        (awaitingReply ||
          (start.status === "confirmed" && attempt.countdownConfirmed)) &&
        elapsed <= Math.max(45000, delay * 1000 + 10000) &&
        start.target === `#mp_${c.roomId}` &&
        observedIrcStart(
          messages,
          start.baselineMessageIds,
          c.ircUsername,
          start.text,
          attempt.beatmapId,
        )
      ) {
        let recordError: string | null = null;
        try {
          const [issuer] = await tx
            .select()
            .from(users)
            .where(eq(users.osuId, start.actorId));
          if (!issuer) throw new HttpError(403, "Referee access has changed.");
          await refereeCommand(
            issuer,
            slug,
            fixtureId,
            {
              action: "start_attempt",
              pickId: attempt.pickId,
              expectedRevision: attempt.expectedRevision,
              dependencyFingerprint: attempt.dependencyFingerprint,
              requestKey: start.requestKey,
            },
            tx,
          );
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          recordError = error.message;
        }
        const recordedAttempt = { ...attempt };
        delete recordedAttempt.countdownConfirmed;
        await tx
          .update(commands)
          .set({
            status: recordError === null ? "confirmed" : "record_failed",
            recordError,
            confirmedAt: new Date(),
            selection: recordedAttempt,
          })
          .where(eq(commands.id, start.id));
      }
    }
    let command: RefereeRelayReceipt["command"] = null;
    if (
      action.projection.status === "connected" &&
      !(
        await tx
          .select()
          .from(commands)
          .where(
            and(
              eq(commands.connectionId, c.id),
              inArray(commands.status, ["sending", "sent"]),
            ),
          )
      ).length
    ) {
      const [queued] = await tx
        .select()
        .from(commands)
        .where(
          and(
            eq(commands.connectionId, c.id),
            eq(commands.status, "queued"),
            // A timed-out predecessor may still be confirmed from a late IRC reply.
            // Leave its dependents queued while unrelated commands remain eligible.
            sql`not exists (
              select 1 from ${commands} as predecessor
              where predecessor.id::text = ${commands.automation}->>'predecessorId'
                and (
                  predecessor.status in ('queued', 'sending', 'sent')
                  or (
                    predecessor.dispatched_at > now() - interval '45 seconds'
                    and (
                      (predecessor.status = 'unknown' and predecessor.record_error = 'relay:reply_timeout')
                      or (predecessor.status = 'failed' and predecessor.record_error = 'relay:bancho_rejected')
                    )
                  )
                )
            )`,
            action.scoreNotices && action.bpSync
              ? undefined
              : and(
                  notLike(commands.text, `${scoreNoticePrefix}%`),
                  sql`${commands.automation}->>'step' IS DISTINCT FROM 'turn_timer'`,
                ),
          ),
        )
        .orderBy(commands.createdAt)
        .limit(1);
      if (queued) {
        let dispatchText = queued.text;
        const [issuer] = await tx
          .select()
          .from(users)
          .where(eq(users.osuId, queued.actorId));
        try {
          if (!issuer) throw new HttpError(403, "Referee access has changed.");
          await assertRefereeAccess(tx, issuer, slug, fixtureId, true);
          if (queued.text === "!mp close")
            assertRefereeRoomClosable(
              await readRefereeWorkspace(tx, issuer, slug, fixtureId),
            );
          if (queued.automation || isScoreNotice(queued.text)) {
            const w = await readRefereeWorkspace(tx, issuer, slug, fixtureId);
            const a = queued.automation;
            if (
              !w.canRecord ||
              w.session?.dependencyFingerprint !== w.dependencyFingerprint
            )
              throw new HttpError(
                409,
                "The saved BP event changed. Reload before syncing.",
              );
            if (a?.predecessorId) {
              const [previous] = await tx
                .select({ status: commands.status })
                .from(commands)
                .where(eq(commands.id, a.predecessorId));
              if (
                !previous ||
                !["notified", "confirmed"].includes(previous.status)
              )
                throw new HttpError(
                  409,
                  "Automatic BP sync stopped. Check the saved BP event and preceding IRC step.",
                );
            }
            const event = a && w.events.find((item) => item.id === a.eventId);
            let expected: string | null | undefined;
            if (!a) {
              if (isSavedTurnNotice(w, queued.text)) expected = queued.text;
            } else if (event) {
              if (a.step === "notice" && isScoreNotice(queued.text)) {
                expected = scoreNoticeSource(
                  w,
                  event,
                  action.namedScoreNotices,
                );
                if (expected) dispatchText = expected;
              } else if (
                a.step === "turn" ||
                a.step === "turn_timer" ||
                a.step === "prepare_timer"
              ) {
                expected = bpFollowUp(w, event).find(
                  (item) => item.step === a.step,
                )?.text;
              } else {
                const source = bpSyncSource(w, event.id);
                if (
                  source &&
                  source.selection.voided === a.withdrawn &&
                  !selectionSyncSuperseded(w, event, source.selectionId) &&
                  (a.step === "notice" ||
                    source.selection.kind === "ban" ||
                    w.projection.lastSelectionId === a.selectionId)
                ) {
                  expected =
                    a.step === "notice"
                      ? source.text
                      : refereeCommands({
                          settings: w.defaultSettings,
                          policy: w.policy?.commands ?? null,
                          rules: w.rules,
                          teams: w.teams,
                          selectedMap: source.map,
                        }).find((c) => c.kind === a.step)?.text;
                }
              }
            }
            if (expected !== dispatchText)
              throw new HttpError(
                409,
                "The saved BP event changed. Reload before syncing.",
              );
          }
          if (queued.selection && "expectedRevision" in queued.selection) {
            const w = await readRefereeWorkspace(tx, issuer, slug, fixtureId);
            if (
              (w.session?.revision ?? 0) !==
                queued.selection.expectedRevision ||
              w.dependencyFingerprint !==
                queued.selection.dependencyFingerprint ||
              (w.session &&
                w.session.dependencyFingerprint !== w.dependencyFingerprint)
            )
              throw new HttpError(
                409,
                "The referee workspace changed. Refresh before saving.",
              );
          }
        } catch (error) {
          if (!(error instanceof HttpError)) throw error;
          await tx
            .update(commands)
            .set({ status: "failed", recordError: error.message })
            .where(eq(commands.id, queued.id));
          return {
            connectionId: c.id,
            sequence: action.sequence,
            command: null,
          };
        }
        await tx
          .update(commands)
          .set({
            status: "sending",
            text: dispatchText,
            dispatchedAt: new Date(),
            baselineMessageIds: messages.map((m) => m.id),
          })
          .where(eq(commands.id, queued.id));
        command = {
          id: queued.id,
          text: dispatchText,
          target: queued.target,
          ...(queued.selection && "forceFromCommandId" in queued.selection
            ? { forceFromCommandId: queued.selection.forceFromCommandId }
            : {}),
        };
      }
    }
    return { connectionId: c.id, sequence: action.sequence, command };
  });
}
