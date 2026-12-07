import { createHash } from "node:crypto";
import {
  and,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notLike,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import { db } from "@/db";
import {
  refereeIrcCommands as commands,
  refereeIrcConnections as connections,
} from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import { matchClosedSince } from "./osu-matches";
import { HttpError } from "./http-error";
import { refereeCommands } from "./referee-commands";
import { changeRefereeIrcBrowserWrite } from "./referee-irc-browser-contract";
import {
  allowedIrcCommand,
  allowedMakeCommand,
  creationFailureReasons,
  type IrcStartAttempt,
} from "./referee-irc-model";
import {
  isIrcConnected,
  readLatestIrcConnection,
  readRefereeIrcState,
  refereeIrcView,
} from "./referee-irc-reads";
import {
  assertRefereeRoomClosable,
  expireIrcCommands,
  lockRefereeIrc,
  queueBpPlan,
} from "./referee-irc-transaction";
import { validateRefereeAction } from "./referee-model";
import {
  bpSyncSource,
  bpFollowUp,
  isSavedTurnNotice,
  isScoreNotice,
  type BpPlanItem,
  scoreNoticePrefix,
  selectionSyncSuperseded,
} from "./referee-sync";
import { assertRefereeAccess, readRefereeWorkspace } from "./referee-workspace";

const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function refereeIrcBrowserCommand(
  actor: User,
  slug: string,
  fixtureId: string,
  input: unknown,
) {
  await assertCapability(actor, "record_results", slug);
  const parsed = changeRefereeIrcBrowserWrite.request.safeParse(input);
  if (!parsed.success) throw new HttpError(400, "Invalid IRC command request.");
  const action = parsed.data;
  if (action.action === "check_close") {
    const eligible = and(
      eq(commands.id, action.commandId),
      eq(commands.fixtureId, fixtureId),
      eq(commands.text, "!mp close"),
      isNotNull(commands.dispatchedAt),
      inArray(commands.status, ["sending", "sent", "unknown"]),
    );
    const claim = await db().transaction(async (tx) => {
      await assertRefereeAccess(tx, actor, slug, fixtureId, true);
      await assertOperationalEdition(slug, tx);
      // The command's saved target identifies the MP link even after disconnect.
      const [row] = await tx
        .update(commands)
        .set({ mpCloseCheckedAt: new Date() })
        .where(
          and(
            eligible,
            or(
              isNull(commands.mpCloseCheckedAt),
              lt(commands.mpCloseCheckedAt, new Date(Date.now() - 15000)),
            ),
          ),
        )
        .returning({
          target: commands.target,
          dispatchedAt: commands.dispatchedAt,
        });
      return row;
    });
    const room = claim && /^#mp_([1-9]\d*)$/.exec(claim.target);
    if (room && claim.dispatchedAt) {
      let closed = false;
      try {
        closed = await matchClosedSince(Number(room[1]), claim.dispatchedAt);
      } catch (error) {
        if (!(error instanceof HttpError)) throw error;
        // Missing or temporarily unavailable MP history can be checked again.
      }
      if (closed)
        await db().transaction(async (tx) => {
          await lockRefereeIrc(tx);
          await assertRefereeAccess(tx, actor, slug, fixtureId, true);
          await assertOperationalEdition(slug, tx);
          await tx
            .update(commands)
            .set({
              status: "confirmed",
              confirmedAt: new Date(),
              recordError: null,
            })
            .where(eligible);
        });
    }
    return refereeIrcView(actor, slug, fixtureId);
  }
  return db().transaction(async (tx) => {
    await lockRefereeIrc(tx);
    await assertRefereeAccess(tx, actor, slug, fixtureId, true);
    await assertOperationalEdition(slug, tx);
    const c = await readLatestIrcConnection(tx, fixtureId);
    if (action.action === "disconnect") {
      if (c) {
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
      }
      return readRefereeIrcState(tx, actor, slug, fixtureId);
    }
    if (action.expectedConnectionId && c?.id !== action.expectedConnectionId)
      throw new HttpError(
        409,
        "The IRC connection changed. Check the command in OCLR IRC before sending again.",
      );
    if (action.action === "sync_selection") {
      const w = await readRefereeWorkspace(tx, actor, slug, fixtureId);
      const source = bpSyncSource(w, action.eventId);
      if (!source || source.event.actorId !== actor.osuId)
        throw new HttpError(
          409,
          "Choose a saved BP event from your current fixture.",
        );
      const prior = await tx
        .select()
        .from(commands)
        .where(
          and(
            eq(commands.fixtureId, fixtureId),
            eq(commands.actorId, actor.osuId),
            eq(commands.requestKey, action.eventId),
          ),
        );
      if (prior.length) {
        if (
          prior[0].automation?.eventId !== action.eventId ||
          prior[0].automation?.step !== "notice"
        )
          throw new HttpError(
            409,
            "This request key was already used for a different operation.",
          );
        return readRefereeIrcState(tx, actor, slug, fixtureId);
      }
      if (
        action.expectedConnectionId &&
        c &&
        c.status !== "revoked" &&
        !isIrcConnected(c)
      )
        throw new HttpError(
          503,
          "Connect the local IRC app to this fixture first.",
        );
      if (!c || !isIrcConnected(c) || !c.roomId)
        throw new HttpError(
          409,
          "Connect the local IRC app to this fixture first.",
        );
      if (!c.bpSync)
        throw new HttpError(
          409,
          "Update OCLR IRC and reconnect to use automatic BP sync.",
        );
      if (
        !w.canRecord ||
        source.selection.voided !== source.withdrawn ||
        selectionSyncSuperseded(w, source.event, source.selectionId) ||
        (w.session &&
          w.session.dependencyFingerprint !== w.dependencyFingerprint)
      )
        throw new HttpError(
          409,
          "The saved BP event changed. Reload before syncing.",
        );
      const generated = refereeCommands({
        settings: w.defaultSettings,
        policy: w.policy?.commands ?? null,
        rules: w.rules,
        teams: w.teams,
        selectedMap: source.map,
      });
      const plan: BpPlanItem[] = [{ step: "notice", text: source.text }];
      // A late Ban sync can announce history, but must not switch the room
      // back after the referee has moved on to another map.
      const isBan = source.selection.kind === "ban";
      if (
        !source.withdrawn &&
        (!isBan || w.projection.lastSelectionId === source.selectionId)
      ) {
        for (const step of ["map", "mods"] as const) {
          if (step === "mods" && isBan) continue;
          const text = generated.find((c) => c.kind === step)?.text;
          if (!text || !allowedIrcCommand(text))
            throw new HttpError(
              409,
              "Configure the saved map and Mods rules before automatic BP sync.",
            );
          plan.push({ step, text });
        }
      }
      plan.push(...bpFollowUp(w, source.event));
      await queueBpPlan(
        tx,
        c,
        actor.osuId,
        {
          eventId: source.event.id,
          selectionId: source.selectionId,
          withdrawn: source.withdrawn,
        },
        plan,
      );
      return readRefereeIrcState(tx, actor, slug, fixtureId);
    }
    const [prior] = await tx
      .select()
      .from(commands)
      .where(
        and(
          eq(commands.fixtureId, fixtureId),
          eq(commands.actorId, actor.osuId),
          eq(commands.requestKey, action.requestKey),
        ),
      );
    if (prior) {
      if (prior.requestHash !== digest(action))
        throw new HttpError(
          409,
          "This request key was already used for a different operation.",
        );
      return readRefereeIrcState(tx, actor, slug, fixtureId);
    }
    if (
      action.expectedConnectionId &&
      c &&
      c.status !== "revoked" &&
      !isIrcConnected(c)
    )
      throw new HttpError(
        503,
        "Connect the local IRC app to this fixture first.",
      );
    if (!c || !isIrcConnected(c))
      throw new HttpError(
        409,
        "Connect the local IRC app to this fixture first.",
      );
    if (c.roomId > 0 && /^!mp make(?:\s|$)/i.test(action.text))
      throw new HttpError(
        409,
        "OCLR IRC is already attached to a match room. Leave that room and reconnect website IRC before creating another one.",
      );
    if (action.forceFromCommandId) {
      const [previous] =
        c.roomId === 0 && !action.selection
          ? await tx
              .select()
              .from(commands)
              .where(eq(commands.connectionId, c.id))
              .orderBy(desc(commands.createdAt), desc(commands.id))
              .limit(1)
          : [];
      if (
        previous?.id !== action.forceFromCommandId ||
        previous.actorId !== actor.osuId ||
        previous.target !== "BanchoBot" ||
        previous.status !== "failed" ||
        previous.recordError !== "relay:make_force_available" ||
        previous.text !== action.text ||
        !allowedMakeCommand(action.text)
      ) {
        throw new HttpError(
          409,
          "Check the previous room creation in the local IRC app before reconnecting.",
        );
      }
    }
    if (
      c.roomId === 0 &&
      (
        await tx
          .select({ id: commands.id })
          .from(commands)
          .where(
            and(
              eq(commands.connectionId, c.id),
              or(
                ne(commands.status, "failed"),
                isNull(commands.recordError),
                notInArray(
                  commands.recordError,
                  creationFailureReasons.map((reason) => "relay:" + reason),
                ),
              ),
            ),
          )
          .limit(1)
      ).length
    )
      throw new HttpError(
        409,
        "Check the previous room creation in the local IRC app before reconnecting.",
      );
    await expireIrcCommands(tx, c.id);
    if (
      (
        await tx
          .select()
          .from(commands)
          .where(
            and(
              eq(commands.connectionId, c.id),
              inArray(commands.status, ["queued", "sending", "sent"]),
              or(
                ne(commands.status, "queued"),
                and(
                  notLike(commands.text, `${scoreNoticePrefix}%`),
                  sql`${commands.automation}->>'step' IS DISTINCT FROM 'turn_timer'`,
                ),
              ),
            ),
          )
      ).length
    )
      throw new HttpError(
        409,
        "Wait for the current IRC command before sending another.",
      );
    if (
      !(c.roomId === 0
        ? allowedMakeCommand(action.text) && !action.selection
        : allowedIrcCommand(action.text) ||
          (!action.selection &&
            c.bpSync &&
            isScoreNotice(action.text) &&
            isSavedTurnNotice(
              await readRefereeWorkspace(tx, actor, slug, fixtureId),
              action.text,
            )))
    )
      throw new HttpError(
        400,
        "This IRC command is not available for remote sending.",
      );
    if (action.text === "!mp close")
      assertRefereeRoomClosable(
        await readRefereeWorkspace(tx, actor, slug, fixtureId),
      );
    if (action.selection) {
      const w = await readRefereeWorkspace(tx, actor, slug, fixtureId);
      if (
        (w.session?.revision ?? 0) !== action.selection.expectedRevision ||
        w.dependencyFingerprint !== action.selection.dependencyFingerprint ||
        (w.session &&
          w.session.dependencyFingerprint !== w.dependencyFingerprint)
      )
        throw new HttpError(
          409,
          "The referee workspace changed. Refresh before saving.",
        );
      const m = w.maps.find((m) => m.id === action.selection!.entryId);
      const mode = w.rules
        ? ({ osu: 0, taiko: 1, fruits: 2, mania: 3 } as const)[w.rules.mode]
        : null;
      if (
        !m ||
        mode === null ||
        action.text !== `!mp map ${m.beatmapId} ${mode}`
      )
        throw new HttpError(
          400,
          "The IRC command does not match the selected map.",
        );
      try {
        validateRefereeAction(
          {
            ...(w.session?.basis ?? {
              policy: w.policy,
              teamIds: w.teams.map((t) => t.id),
              maps: w.maps,
              series: w.series,
            }),
            orders: {
              firstBanTeamId: w.session?.firstBanTeamId ?? null,
              firstPickTeamId: w.session?.firstPickTeamId ?? null,
            },
            events: w.events,
          },
          { action: "record_selection", entryId: m.id },
        );
      } catch {
        throw new HttpError(
          409,
          "This map is not available for the current BP step.",
        );
      }
    }
    let startAttempt: IrcStartAttempt | null = null;
    if (action.text.startsWith("!mp start ")) {
      const w = await readRefereeWorkspace(tx, actor, slug, fixtureId);
      const pick = w.projection.activeSelections.find(
        (selection) => selection.id === w.projection.lastSelectionId,
      );
      const attempt = pick?.attempts.at(-1);
      if (pick && attempt?.status === "pending") {
        startAttempt = {
          pickId: pick.id,
          attemptId: attempt.id,
          beatmapId: pick.beatmapId,
          expectedRevision: w.session?.revision ?? 0,
          dependencyFingerprint: w.dependencyFingerprint,
        };
      }
    }
    await tx.insert(commands).values({
      connectionId: c.id,
      fixtureId,
      actorId: actor.osuId,
      requestKey: action.requestKey,
      requestHash: digest(action),
      text: action.text,
      target: c.roomId === 0 ? "BanchoBot" : `#mp_${c.roomId}`,
      selection: action.forceFromCommandId
        ? { forceFromCommandId: action.forceFromCommandId }
        : (action.selection ?? startAttempt),
    });
    return readRefereeIrcState(tx, actor, slug, fixtureId);
  });
}
