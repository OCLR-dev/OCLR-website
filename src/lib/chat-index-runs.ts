import { and, desc, eq, sql } from "drizzle-orm";
import { db, getPool } from "@/db";
import { chatIndexRuns as runs } from "@/db/schema";
import { assertCapability, assertUserWriteChannel } from "./auth/staff";
import type { User } from "./auth/sessions";
import type { ArtworkReport, ChatIndexStatus } from "./chat-prompt-contract";

// Both the CLI worker and the settings button own this session lock for a full pass.
const lockClass = 1329810514;
const lockKey = 1437;

export async function chatIndexStatus(actor: User): Promise<ChatIndexStatus> {
  assertUserWriteChannel();
  await assertCapability(actor, "configure_tournament");
  const [run] = await db()
    .select({
      status: runs.status,
      updated: runs.updated,
      removed: runs.removed,
      failed: runs.failed,
      pending: runs.pending,
      artwork: runs.artwork,
      startedAt: runs.startedAt,
      finishedAt: runs.finishedAt,
      // A server restart drops the session lock even if it couldn't write a final result.
      active: sql<boolean>`exists (select 1 from pg_catalog.pg_locks where locktype = 'advisory'
      and database = (select oid from pg_catalog.pg_database where datname = current_database())
      and classid = ${lockClass} and objid = ${lockKey} and objsubid = 2 and granted and pid = ${runs.lockPid})`,
    })
    .from(runs)
    .orderBy(desc(runs.id))
    .limit(1);
  if (!run) return null;
  const { active, startedAt, finishedAt, ...data } = run;
  return {
    ...data,
    status: data.status === "running" && !active ? "failed" : data.status,
    startedAt: startedAt.toISOString(),
    finishedAt: finishedAt?.toISOString() ?? null,
  };
}

export async function reserveChatIndex(actor?: User, retryOnly = false) {
  assertUserWriteChannel();
  const connection = await getPool().connect();
  // A checked-out pg client can disconnect between batches. Stop before
  // starting more work once its advisory lock is gone.
  let disconnected = false;
  const onDisconnect = () => {
    disconnected = true;
  };
  connection.on("error", onDisconnect);
  try {
    const {
      rows: [lock],
    } = await connection.query<{ locked: boolean; pid: number }>(
      "select pg_try_advisory_lock($1,$2) as locked, pg_backend_pid() as pid",
      [lockClass, lockKey],
    );
    if (!lock.locked) {
      connection.off("error", onDisconnect);
      connection.release();
      return null;
    }
    const artwork: ArtworkReport = { retryOnly, skipped: 0, issues: [] };
    const { id } = await db().transaction(async (tx) => {
      if (actor)
        await assertCapability(actor, "configure_tournament", undefined, tx);
      await tx
        .update(runs)
        .set({ status: "failed", finishedAt: new Date() })
        .where(eq(runs.status, "running"));
      const [run] = await tx
        .insert(runs)
        .values({ actorId: actor?.osuId, lockPid: lock.pid, artwork })
        .returning({ id: runs.id });
      return run;
    });
    const current = and(eq(runs.id, id), eq(runs.status, "running"));
    return {
      artwork,
      ensureActive() {
        if (disconnected) throw new Error("Index lock connection closed");
      },
      async progress(counts: {
        updated: number;
        removed: number;
        failed: number;
      }) {
        await db()
          .update(runs)
          .set({ ...counts, artwork })
          .where(current);
      },
      async finish(
        status: "complete" | "partial" | "failed",
        counts?: {
          updated: number;
          removed: number;
          failed: number;
          pending: number;
        },
      ) {
        try {
          await db()
            .update(runs)
            .set({ ...counts, status, artwork, finishedAt: new Date() })
            .where(current);
        } finally {
          // Destroy the dedicated connection so a session lock can never return to the pool.
          connection.release(true);
        }
      },
    };
  } catch (error) {
    connection.release(true);
    throw error;
  }
}
