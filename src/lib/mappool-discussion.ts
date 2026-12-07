import { createHash } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  editionState,
  mappoolCandidateComments as comments,
  mappoolCandidates,
  mappoolEntries,
  mappoolEvents,
  mappools,
  mappoolSlotComments as slotComments,
} from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability, assertReadCapability } from "./auth/staff";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import {
  categories,
  plannedSlotCount,
  slotDiscussionKey,
  type MappoolCategory,
} from "./mappool-model";
import { commentLimit } from "./mappool-workbench-model";
import {
  draftMapCommentInput,
  type SelectionReceipt,
} from "./mappool-write-contracts";

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
type Reader = Pick<Transaction, "select">;
type CommentCommand = z.infer<typeof draftMapCommentInput>;
type Source = { candidateId: string } | { entryId: string };

export function discussionScope(slug: string, beatmapId: number) {
  return and(eq(comments.editionSlug, slug), eq(comments.beatmapId, beatmapId));
}

export function readMapDiscussion(
  reader: Reader,
  slug: string,
  beatmapId: number,
) {
  return reader
    .select({
      id: comments.id,
      authorId: comments.authorId,
      authorName: comments.authorName,
      body: comments.body,
      version: sql<string>`xmin::text`,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .where(discussionScope(slug, beatmapId))
    .orderBy(comments.createdAt, comments.id);
}

function bodyHash(body: string) {
  return createHash("sha256").update(body).digest("hex");
}

export async function mutateMapDiscussion(
  tx: Transaction,
  actor: User,
  slug: string,
  beatmapId: number,
  command: CommentCommand,
  source: Source,
): Promise<SelectionReceipt> {
  const scope = discussionScope(slug, beatmapId);
  const owned = and(scope, eq(comments.authorId, actor.osuId));
  async function originalBodyHash(commentId: string, fallback: string) {
    const [event] = await tx
      .select({ after: mappoolEvents.after })
      .from(mappoolEvents)
      .where(
        and(
          eq(mappoolEvents.editionSlug, slug),
          eq(mappoolEvents.actorId, actor.osuId),
          inArray(mappoolEvents.action, [
            "candidate_comment",
            "candidate_comment_edit",
            "candidate_comment_delete",
          ]),
          sql`${mappoolEvents.after}->>'commentId' = ${commentId}`,
          sql`${mappoolEvents.after}->>'requestBodyHash' IS NOT NULL`,
        ),
      )
      .limit(1);
    return typeof event?.after.requestBodyHash === "string"
      ? event.after.requestBodyHash
      : bodyHash(fallback);
  }

  if (command.action !== "comment") {
    const [current] = await tx
      .select({
        id: comments.id,
        requestId: comments.requestId,
        body: comments.body,
        version: sql<string>`xmin::text`,
      })
      .from(comments)
      .where(and(owned, eq(comments.id, command.commentId)))
      .for("update");
    if (!current) throw new HttpError(404, "Comment not found.");
    if (current.version !== command.version)
      throw new HttpError(
        409,
        "This comment has changed. Cancel and refresh before trying again.",
      );
    const requestBodyHash = await originalBodyHash(current.id, current.body);
    if (command.action === "comment_edit")
      await tx
        .update(comments)
        .set({ body: command.body })
        .where(eq(comments.id, current.id));
    else await tx.delete(comments).where(eq(comments.id, current.id));
    await tx.insert(mappoolEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      action:
        command.action === "comment_edit"
          ? "candidate_comment_edit"
          : "candidate_comment_delete",
      before: {
        ...source,
        beatmapId,
        commentId: current.id,
        version: current.version,
      },
      after: {
        ...source,
        beatmapId,
        commentId: current.id,
        requestId: current.requestId,
        requestBodyHash,
      },
    });
    return { added: 0, skipped: 0 };
  }

  const sameRequest = await tx
    .select({ id: comments.id, body: comments.body })
    .from(comments)
    .where(and(owned, eq(comments.requestId, command.requestId)));
  if (sameRequest.length) {
    const hashes = await Promise.all(
      sameRequest.map(({ id, body }) => originalBodyHash(id, body)),
    );
    if (!hashes.includes(bodyHash(command.body)))
      throw new HttpError(
        409,
        "This comment request was already used. Reload the comments.",
      );
    return { added: 0, skipped: 1 };
  }
  // Older deletion audits named only the candidate. Interpret them through its
  // saved BID while retaining the original audit record.
  const [deleted] = await tx
    .select({ id: mappoolEvents.id })
    .from(mappoolEvents)
    .where(
      and(
        eq(mappoolEvents.editionSlug, slug),
        eq(mappoolEvents.actorId, actor.osuId),
        eq(mappoolEvents.action, "candidate_comment_delete"),
        sql`${mappoolEvents.after}->>'requestId' = ${command.requestId}`,
        sql`(
        ${mappoolEvents.after}->>'beatmapId' = ${String(beatmapId)}
        OR (
          ${mappoolEvents.after}->>'beatmapId' IS NULL AND EXISTS (
            SELECT 1 FROM ${mappoolCandidates}
            WHERE ${mappoolCandidates.editionSlug} = ${slug}
              AND ${mappoolCandidates.beatmapId} = ${beatmapId}
              AND ${mappoolCandidates.id}::text = ${mappoolEvents.after}->>'candidateId'
          )
        )
      )`,
      ),
    )
    .limit(1);
  if (deleted)
    throw new HttpError(
      409,
      "This comment request was already used. Reload the comments.",
    );

  const [count] = await tx
    .select({ value: sql<number>`count(*)::int` })
    .from(comments)
    .where(scope);
  if (count.value >= commentLimit)
    throw new HttpError(409, "This candidate has reached its comment limit.");

  const [comment] = await tx
    .insert(comments)
    .values({
      candidateId: "candidateId" in source ? source.candidateId : null,
      editionSlug: slug,
      beatmapId,
      requestId: command.requestId,
      body: command.body,
      authorId: actor.osuId,
      authorName: actor.username,
    })
    .returning({ id: comments.id });
  await tx.insert(mappoolEvents).values({
    editionSlug: slug,
    actorId: actor.osuId,
    action: "candidate_comment",
    after: {
      ...source,
      beatmapId,
      commentId: comment.id,
      requestId: command.requestId,
      requestBodyHash: bodyHash(command.body),
    },
  });
  return { added: 1, skipped: 0 };
}

async function mappoolEntryTarget(
  reader: Reader,
  slug: string,
  entryId: string,
  expectedBid: number | string,
) {
  const beatmapId = Number(expectedBid);
  if (
    !z.uuid().safeParse(entryId).success ||
    !Number.isSafeInteger(beatmapId) ||
    beatmapId < 1
  )
    throw new HttpError(404, "Map slot not found.");
  const [entry] = await reader
    .select({ beatmapId: mappoolEntries.beatmapId })
    .from(mappoolEntries)
    .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
    .where(and(eq(mappoolEntries.id, entryId), eq(mappools.editionSlug, slug)));
  if (!entry || entry.beatmapId !== beatmapId)
    throw new HttpError(404, "Map slot not found.");
  return entry.beatmapId;
}

export async function draftMapCommentCounts(
  slug: string,
  beatmapIds: number[],
) {
  if (!beatmapIds.length) return {};
  const rows = await db()
    .select({
      beatmapId: comments.beatmapId,
      count: sql<number>`count(*)::int`,
    })
    .from(comments)
    .where(
      and(
        eq(comments.editionSlug, slug),
        inArray(comments.beatmapId, beatmapIds),
      ),
    )
    .groupBy(comments.beatmapId);
  return Object.fromEntries(
    rows.map(({ beatmapId, count }) => [beatmapId, count]),
  );
}

export type DraftMapRecentComment = {
  id: string;
  authorId: number;
  authorName: string;
  body: string;
  createdAt: Date;
};

export async function draftMapRecentComments(
  slug: string,
  beatmapIds: number[],
): Promise<Record<number, DraftMapRecentComment[]>> {
  if (!beatmapIds.length) return {};
  const rows = await db()
    .select({
      id: comments.id,
      beatmapId: comments.beatmapId,
      authorId: comments.authorId,
      authorName: comments.authorName,
      body: comments.body,
      createdAt: comments.createdAt,
    })
    .from(comments)
    .where(
      and(
        eq(comments.editionSlug, slug),
        inArray(comments.beatmapId, beatmapIds),
      ),
    )
    .orderBy(desc(comments.createdAt), desc(comments.id));
  const recent: Record<number, DraftMapRecentComment[]> = {};
  for (const row of rows) {
    const list = recent[row.beatmapId] ?? [];
    if (list.length < 2) {
      list.push({
        id: row.id,
        authorId: row.authorId,
        authorName: row.authorName,
        body: row.body,
        createdAt: row.createdAt,
      });
      recent[row.beatmapId] = list;
    }
  }
  return recent;
}

export async function draftMapComments(
  actor: User,
  slug: string,
  entryId: string,
  bid: number | string,
) {
  if (remoteMode()) throw new HttpError(404, "Map slot not found.");
  return db().transaction(
    async (tx) => {
      await assertReadCapability(actor, "select_mappools", slug, tx);
      const beatmapId = await mappoolEntryTarget(tx, slug, entryId, bid);
      return readMapDiscussion(tx, slug, beatmapId);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function changeDraftMapComments(
  actor: User,
  slug: string,
  entryId: string,
  bid: number | string,
  input: unknown,
) {
  await assertCapability(actor, "select_mappools", slug);
  const command = draftMapCommentInput.safeParse(input);
  if (!command.success)
    throw new HttpError(400, "Enter a valid selection workbench change.");
  return db().transaction(async (tx) => {
    // The pool publisher and candidate changes use the same edition lock.
    await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    await assertCapability(actor, "select_mappools", slug, tx);
    await assertOperationalEdition(slug, tx);
    const beatmapId = await mappoolEntryTarget(tx, slug, entryId, bid);
    return mutateMapDiscussion(tx, actor, slug, beatmapId, command.data, {
      entryId,
    });
  });
}

type SlotTarget = {
  poolId: string;
  category: MappoolCategory;
  position: number;
};

export function slotDiscussionScope(
  slug: string,
  poolId: string,
  category: MappoolCategory,
  position: number,
) {
  return and(
    eq(slotComments.editionSlug, slug),
    eq(slotComments.poolId, poolId),
    eq(slotComments.category, category),
    eq(slotComments.position, position),
  );
}

export function readSlotDiscussion(
  reader: Reader,
  slug: string,
  poolId: string,
  category: MappoolCategory,
  position: number,
) {
  return reader
    .select({
      id: slotComments.id,
      authorId: slotComments.authorId,
      authorName: slotComments.authorName,
      body: slotComments.body,
      version: sql<string>`xmin::text`,
      createdAt: slotComments.createdAt,
    })
    .from(slotComments)
    .where(slotDiscussionScope(slug, poolId, category, position))
    .orderBy(slotComments.createdAt, slotComments.id);
}

export async function resolveMappoolSlotTarget(
  reader: Reader,
  slug: string,
  poolId: string,
  categoryInput: string,
  positionInput: number | string,
): Promise<
  SlotTarget & {
    lockedAt: Date | null;
    selectionLockedAt: Date | null;
    hasEntry: boolean;
  }
> {
  const parsedCategory = z.enum(categories).safeParse(categoryInput);
  const validPositionInput =
    typeof positionInput === "string"
      ? /^[1-9]\d{0,2}$/.test(positionInput)
      : Number.isSafeInteger(positionInput) &&
        positionInput >= 1 &&
        positionInput <= 999;
  const position = Number(positionInput);
  if (
    !z.uuid().safeParse(poolId).success ||
    !parsedCategory.success ||
    !validPositionInput
  )
    throw new HttpError(404, "Map slot not found.");
  const [pool] = await reader
    .select({
      id: mappools.id,
      plannedSlotCounts: mappools.plannedSlotCounts,
      lockedAt: mappools.lockedAt,
      selectionLockedAt: mappools.selectionLockedAt,
    })
    .from(mappools)
    .where(and(eq(mappools.id, poolId), eq(mappools.editionSlug, slug)))
    .limit(1);
  if (!pool) throw new HttpError(404, "Map slot not found.");
  const [entry] = await reader
    .select({
      id: mappoolEntries.id,
    })
    .from(mappoolEntries)
    .where(
      and(
        eq(mappoolEntries.poolId, poolId),
        eq(mappoolEntries.category, parsedCategory.data),
        eq(mappoolEntries.position, position),
      ),
    )
    .limit(1);
  const planned = plannedSlotCount(pool.plannedSlotCounts, parsedCategory.data);
  if (!entry && position > planned)
    throw new HttpError(404, "Map slot not found.");
  return {
    poolId: pool.id,
    category: parsedCategory.data,
    position,
    lockedAt: pool.lockedAt,
    selectionLockedAt: pool.selectionLockedAt,
    hasEntry: Boolean(entry),
  };
}

async function mappoolSlotTarget(
  reader: Reader,
  slug: string,
  poolId: string,
  categoryInput: string,
  positionInput: number | string,
): Promise<SlotTarget> {
  const target = await resolveMappoolSlotTarget(
    reader,
    slug,
    poolId,
    categoryInput,
    positionInput,
  );
  return {
    poolId: target.poolId,
    category: target.category,
    position: target.position,
  };
}

export async function mutateSlotDiscussion(
  tx: Transaction,
  actor: User,
  slug: string,
  target: SlotTarget,
  command: CommentCommand,
): Promise<SelectionReceipt> {
  const scope = slotDiscussionScope(
    slug,
    target.poolId,
    target.category,
    target.position,
  );
  const owned = and(scope, eq(slotComments.authorId, actor.osuId));
  async function originalBodyHash(commentId: string, fallback: string) {
    const [event] = await tx
      .select({ after: mappoolEvents.after })
      .from(mappoolEvents)
      .where(
        and(
          eq(mappoolEvents.editionSlug, slug),
          eq(mappoolEvents.poolId, target.poolId),
          eq(mappoolEvents.actorId, actor.osuId),
          inArray(mappoolEvents.action, [
            "slot_comment",
            "slot_comment_edit",
            "slot_comment_delete",
          ]),
          sql`${mappoolEvents.after}->>'commentId' = ${commentId}`,
          sql`${mappoolEvents.after}->>'requestBodyHash' IS NOT NULL`,
        ),
      )
      .limit(1);
    return typeof event?.after.requestBodyHash === "string"
      ? event.after.requestBodyHash
      : bodyHash(fallback);
  }

  if (command.action !== "comment") {
    const [current] = await tx
      .select({
        id: slotComments.id,
        requestId: slotComments.requestId,
        body: slotComments.body,
        version: sql<string>`xmin::text`,
      })
      .from(slotComments)
      .where(and(owned, eq(slotComments.id, command.commentId)))
      .for("update");
    if (!current) throw new HttpError(404, "Comment not found.");
    if (current.version !== command.version)
      throw new HttpError(
        409,
        "This comment has changed. Cancel and refresh before trying again.",
      );
    const requestBodyHash = await originalBodyHash(current.id, current.body);
    if (command.action === "comment_edit")
      await tx
        .update(slotComments)
        .set({ body: command.body })
        .where(eq(slotComments.id, current.id));
    else await tx.delete(slotComments).where(eq(slotComments.id, current.id));
    await tx.insert(mappoolEvents).values({
      editionSlug: slug,
      poolId: target.poolId,
      actorId: actor.osuId,
      action:
        command.action === "comment_edit"
          ? "slot_comment_edit"
          : "slot_comment_delete",
      before: {
        ...target,
        commentId: current.id,
        version: current.version,
      },
      after: {
        ...target,
        commentId: current.id,
        requestId: current.requestId,
        requestBodyHash,
      },
    });
    return { added: 0, skipped: 0 };
  }

  const sameRequest = await tx
    .select({ id: slotComments.id, body: slotComments.body })
    .from(slotComments)
    .where(and(owned, eq(slotComments.requestId, command.requestId)));
  if (sameRequest.length) {
    const hashes = await Promise.all(
      sameRequest.map(({ id, body }) => originalBodyHash(id, body)),
    );
    if (!hashes.includes(bodyHash(command.body)))
      throw new HttpError(
        409,
        "This comment request was already used. Reload the comments.",
      );
    return { added: 0, skipped: 1 };
  }

  const [deleted] = await tx
    .select({ id: mappoolEvents.id })
    .from(mappoolEvents)
    .where(
      and(
        eq(mappoolEvents.editionSlug, slug),
        eq(mappoolEvents.poolId, target.poolId),
        eq(mappoolEvents.actorId, actor.osuId),
        eq(mappoolEvents.action, "slot_comment_delete"),
        sql`${mappoolEvents.after}->>'requestId' = ${command.requestId}`,
        sql`${mappoolEvents.after}->>'category' = ${target.category}`,
        sql`${mappoolEvents.after}->>'position' = ${String(target.position)}`,
      ),
    )
    .limit(1);
  if (deleted)
    throw new HttpError(
      409,
      "This comment request was already used. Reload the comments.",
    );

  const [count] = await tx
    .select({ value: sql<number>`count(*)::int` })
    .from(slotComments)
    .where(scope);
  if (count.value >= commentLimit)
    throw new HttpError(409, "This map slot has reached its comment limit.");

  const [comment] = await tx
    .insert(slotComments)
    .values({
      editionSlug: slug,
      poolId: target.poolId,
      category: target.category,
      position: target.position,
      requestId: command.requestId,
      body: command.body,
      authorId: actor.osuId,
      authorName: actor.username,
    })
    .returning({ id: slotComments.id });
  await tx.insert(mappoolEvents).values({
    editionSlug: slug,
    poolId: target.poolId,
    actorId: actor.osuId,
    action: "slot_comment",
    after: {
      ...target,
      commentId: comment.id,
      requestId: command.requestId,
      requestBodyHash: bodyHash(command.body),
    },
  });
  return { added: 1, skipped: 0 };
}

export async function mappoolSlotCommentCounts(
  slug: string,
  poolIds: string[],
): Promise<Record<string, number>> {
  if (!poolIds.length) return {};
  const rows = await db()
    .select({
      poolId: slotComments.poolId,
      category: slotComments.category,
      position: slotComments.position,
      count: sql<number>`count(*)::int`,
    })
    .from(slotComments)
    .where(
      and(
        eq(slotComments.editionSlug, slug),
        inArray(slotComments.poolId, poolIds),
      ),
    )
    .groupBy(slotComments.poolId, slotComments.category, slotComments.position);
  return Object.fromEntries(
    rows.map(({ poolId, category, position, count }) => [
      slotDiscussionKey(poolId, category, position),
      count,
    ]),
  );
}

export async function mappoolSlotRecentComments(
  slug: string,
  poolIds: string[],
): Promise<Record<string, DraftMapRecentComment[]>> {
  if (!poolIds.length) return {};
  const rows = await db()
    .select({
      id: slotComments.id,
      poolId: slotComments.poolId,
      category: slotComments.category,
      position: slotComments.position,
      authorId: slotComments.authorId,
      authorName: slotComments.authorName,
      body: slotComments.body,
      createdAt: slotComments.createdAt,
    })
    .from(slotComments)
    .where(
      and(
        eq(slotComments.editionSlug, slug),
        inArray(slotComments.poolId, poolIds),
      ),
    )
    .orderBy(desc(slotComments.createdAt), desc(slotComments.id));
  const recent: Record<string, DraftMapRecentComment[]> = {};
  for (const row of rows) {
    const key = slotDiscussionKey(row.poolId, row.category, row.position);
    const list = recent[key] ?? [];
    if (list.length < 2) {
      list.push({
        id: row.id,
        authorId: row.authorId,
        authorName: row.authorName,
        body: row.body,
        createdAt: row.createdAt,
      });
      recent[key] = list;
    }
  }
  return recent;
}

export async function mappoolSlotComments(
  actor: User,
  slug: string,
  poolId: string,
  category: string,
  position: number | string,
) {
  if (remoteMode()) throw new HttpError(404, "Map slot not found.");
  return db().transaction(
    async (tx) => {
      await assertReadCapability(actor, "select_mappools", slug, tx);
      const target = await mappoolSlotTarget(
        tx,
        slug,
        poolId,
        category,
        position,
      );
      return readSlotDiscussion(
        tx,
        slug,
        target.poolId,
        target.category,
        target.position,
      );
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function changeMappoolSlotComments(
  actor: User,
  slug: string,
  poolId: string,
  category: string,
  position: number | string,
  input: unknown,
) {
  await assertCapability(actor, "select_mappools", slug);
  const command = draftMapCommentInput.safeParse(input);
  if (!command.success)
    throw new HttpError(400, "Enter a valid selection workbench change.");
  return db().transaction(async (tx) => {
    await tx
      .select({ slug: editionState.slug })
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    await assertCapability(actor, "select_mappools", slug, tx);
    await assertOperationalEdition(slug, tx);
    const target = await mappoolSlotTarget(
      tx,
      slug,
      poolId,
      category,
      position,
    );
    return mutateSlotDiscussion(tx, actor, slug, target, command.data);
  });
}
