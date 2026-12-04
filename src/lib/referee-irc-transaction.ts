import { randomUUID } from "node:crypto";
import { hashToken } from "./auth/tokens";
import type { BpPlanItem, BpSyncMetadata } from "./referee-sync";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import type { db } from "@/db";
import { HttpError } from "./http-error";
import type { RefereeWorkspace } from "./referee-workspace";
import { refereeIrcCommands as commands } from "@/db/schema";
import { observedIrcCommandStatus } from "./referee-irc-reads";

export type IrcTransaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

/** Recheck both when queued and when claimed by the desktop relay. */
export function assertRefereeRoomClosable(workspace: RefereeWorkspace) {
  if (
    !workspace.canRecord ||
    !workspace.projection.complete ||
    workspace.session?.dependencyFingerprint !== workspace.dependencyFingerprint
  )
    throw new HttpError(409, "Complete the series before closing the room.");
}

export async function lockRefereeIrc(tx: IrcTransaction) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(17301)`);
}

export async function expireIrcCommands(
  tx: IrcTransaction,
  connectionId: string,
) {
  const rows = await tx
    .select()
    .from(commands)
    .where(
      and(
        eq(commands.connectionId, connectionId),
        inArray(commands.status, ["queued", "sending", "sent"]),
      ),
    );
  for (const command of rows) {
    const status = observedIrcCommandStatus(command);
    if (status !== command.status)
      await tx
        .update(commands)
        .set({ status })
        .where(eq(commands.id, command.id));
  }
}

/** Both the saved-result and saved-selection paths hold the fixture IRC lock. */
export async function queueBpPlan(
  tx: IrcTransaction,
  connection: { id: string; roomId: number; fixtureId: string },
  actorId: number,
  source: Pick<BpSyncMetadata, "eventId" | "selectionId" | "withdrawn">,
  plan: BpPlanItem[],
) {
  const [last] = await tx
    .select({ createdAt: commands.createdAt })
    .from(commands)
    .where(eq(commands.connectionId, connection.id))
    .orderBy(desc(commands.createdAt))
    .limit(1);
  const baseTime = Math.max(Date.now(), (last?.createdAt.getTime() ?? 0) + 1);
  let predecessorId: string | null = null;
  const rows = plan.map(({ step, text }, index) => {
    const id = randomUUID();
    const automation = { ...source, step, predecessorId };
    predecessorId = id;
    return {
      id,
      fixtureId: connection.fixtureId,
      connectionId: connection.id,
      actorId,
      requestKey: index === 0 ? source.eventId : id,
      requestHash: hashToken(JSON.stringify({ eventId: source.eventId, step })),
      text,
      target: `#mp_${connection.roomId}`,
      createdAt: new Date(baseTime + index),
      automation,
    };
  });
  await tx.insert(commands).values(rows);
}
