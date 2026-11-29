import { db } from "@/db";
import {
  editionEvents,
  editionState,
  mappoolEntries,
  mappoolReviews,
  mappools,
  users,
} from "@/db/schema";
import { and, desc, eq, isNotNull, or, sql } from "drizzle-orm";
import type { User } from "./auth/sessions";
import { assertUserWriteChannel } from "./auth/staff";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import {
  deleteMappoolReviewWrite,
  editMappoolReviewWrite,
  postMappoolReviewWrite,
} from "./mappool-review-write-contract";

export type MappoolReviewTarget = {
  edition: string;
  entryId: string;
  beatmapId: string;
};
type Reader = Pick<ReturnType<typeof db>, "select">;
const fields = {
  id: mappoolReviews.id,
  authorId: mappoolReviews.authorId,
  text: mappoolReviews.body,
  rating: mappoolReviews.rating,
  createdAt: mappoolReviews.createdAt,
  version: sql<string>`mappool_reviews.xmin::text`,
};
type ReviewRow = Pick<
  typeof mappoolReviews.$inferSelect,
  "id" | "authorId" | "rating" | "createdAt"
> & {
  text: string;
  version: string;
  author: string;
};

function publicReview(row: ReviewRow) {
  return { ...row, createdAt: row.createdAt.toISOString() };
}

function targetBeatmap(target: MappoolReviewTarget) {
  const params = postMappoolReviewWrite.parameters;
  const beatmapId = Number(target.beatmapId);
  if (
    !params.entryId.safeParse(target.entryId).success ||
    !params.beatmapId.safeParse(target.beatmapId).success ||
    !Number.isSafeInteger(beatmapId)
  )
    throw new HttpError(400, "Check the review and try again.");
  return beatmapId;
}

async function requirePublishedMap(
  reader: Reader,
  target: MappoolReviewTarget,
  beatmapId: number,
  lock = false,
) {
  const query = reader
    .select({ id: mappoolEntries.id })
    .from(mappoolEntries)
    .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
    .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
    .where(
      and(
        eq(mappoolEntries.id, target.entryId),
        eq(mappoolEntries.beatmapId, beatmapId),
        eq(mappools.editionSlug, target.edition),
        isNotNull(mappools.publishedAt),
        sql`${editionState.configuration}->>'published' = 'true'`,
      ),
    );
  const [entry] = await (lock ? query.for("share") : query);
  if (!entry) throw new HttpError(404, "Published map not found.");
}

const forMap = (entryId: string, beatmapId: number) =>
  and(
    eq(mappoolReviews.entryId, entryId),
    eq(mappoolReviews.beatmapId, beatmapId),
  );

export async function publicMappoolReviews(
  target: MappoolReviewTarget,
  viewerId?: number,
) {
  if (remoteMode()) throw new HttpError(404, "Published map not found.");
  const beatmapId = targetBeatmap(target);
  return db().transaction(
    async (tx) => {
      await requirePublishedMap(tx, target, beatmapId);
      const rows = await tx
        .select({ ...fields, author: users.username })
        .from(mappoolReviews)
        .innerJoin(users, eq(users.osuId, mappoolReviews.authorId))
        .where(forMap(target.entryId, beatmapId))
        .orderBy(
          ...(viewerId === undefined
            ? []
            : [desc(eq(mappoolReviews.authorId, viewerId))]),
          desc(mappoolReviews.createdAt),
          desc(mappoolReviews.id),
        )
        .limit(20);
      return rows.map(publicReview);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

export async function postMappoolReview(
  actor: User,
  target: MappoolReviewTarget,
  input: unknown,
) {
  assertUserWriteChannel();
  const parsed = postMappoolReviewWrite.request.safeParse(input);
  if (!parsed.success)
    throw new HttpError(400, "Check the review and try again.");
  const beatmapId = targetBeatmap(target);
  const { requestId, rating, text } = parsed.data;
  return db().transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(hashtextextended(${`mappool-review:${actor.osuId}`}, 0))`,
    );
    await requirePublishedMap(tx, target, beatmapId, true);
    const [existing] = await tx
      .select({
        ...fields,
        entryId: mappoolReviews.entryId,
        beatmapId: mappoolReviews.beatmapId,
        requestId: mappoolReviews.requestId,
      })
      .from(mappoolReviews)
      .where(
        and(
          eq(mappoolReviews.authorId, actor.osuId),
          or(
            eq(mappoolReviews.requestId, requestId),
            forMap(target.entryId, beatmapId),
          ),
        ),
      )
      .orderBy(desc(eq(mappoolReviews.requestId, requestId)))
      .limit(1);
    if (existing) {
      const {
        entryId,
        beatmapId: savedBeatmap,
        requestId: savedRequest,
        ...row
      } = existing;
      if (
        entryId === target.entryId &&
        savedBeatmap === beatmapId &&
        savedRequest === requestId &&
        row.rating === rating &&
        row.text === text
      )
        return publicReview({ ...row, author: actor.username });
      throw new HttpError(
        409,
        "You already reviewed this map or used this request. Reload messages before trying again.",
      );
    }
    const [used] = await tx
      .select({ id: editionEvents.id })
      .from(editionEvents)
      .where(
        and(
          eq(editionEvents.actorId, actor.osuId),
          eq(editionEvents.kind, "mappool_review_posted"),
          sql`${editionEvents.detail}->>'requestId' = ${requestId}`,
        ),
      )
      .limit(1);
    if (used)
      throw new HttpError(409, "This message request has already been used.");
    const [recent] = await tx
      .select({ total: sql<number>`count(*)::int` })
      .from(editionEvents)
      .where(
        and(
          eq(editionEvents.actorId, actor.osuId),
          eq(editionEvents.kind, "mappool_review_posted"),
          sql`${editionEvents.createdAt} > now() - interval '1 minute'`,
        ),
      );
    if (recent.total >= 5)
      throw new HttpError(429, "Please wait before posting another message.");
    const [saved] = await tx
      .insert(mappoolReviews)
      .values({
        entryId: target.entryId,
        beatmapId,
        authorId: actor.osuId,
        requestId,
        rating,
        body: text,
      })
      .returning(fields);
    await tx.insert(editionEvents).values({
      editionSlug: target.edition,
      actorId: actor.osuId,
      kind: "mappool_review_posted",
      detail: {
        entity: { type: "mappool_review", id: saved.id },
        entryId: target.entryId,
        requestId,
      },
    });
    return publicReview({ ...saved, author: actor.username });
  });
}

export async function changeMappoolReview(
  actor: User,
  target: MappoolReviewTarget,
  messageId: string,
  action: "edit" | "delete",
  input: unknown,
) {
  assertUserWriteChannel();
  const edit =
    action === "edit" ? editMappoolReviewWrite.request.safeParse(input) : null;
  const parsed = edit ?? deleteMappoolReviewWrite.request.safeParse(input);
  if (
    !parsed.success ||
    !editMappoolReviewWrite.parameters.messageId.safeParse(messageId).success
  )
    throw new HttpError(400, "Check the review and try again.");
  const beatmapId = targetBeatmap(target);
  return db().transaction(async (tx) => {
    await requirePublishedMap(tx, target, beatmapId, true);
    const [current] = await tx
      .select({ version: fields.version })
      .from(mappoolReviews)
      .where(
        and(
          forMap(target.entryId, beatmapId),
          eq(mappoolReviews.id, messageId),
          eq(mappoolReviews.authorId, actor.osuId),
        ),
      )
      .for("update");
    if (!current) throw new HttpError(404, "Message not found.");
    if (current.version !== parsed.data.version)
      throw new HttpError(
        409,
        "This message has changed. Refresh before trying again.",
      );
    let result = null;
    if (edit?.success) {
      const [saved] = await tx
        .update(mappoolReviews)
        .set({ rating: edit.data.rating, body: edit.data.text })
        .where(eq(mappoolReviews.id, messageId))
        .returning(fields);
      result = publicReview({ ...saved, author: actor.username });
    } else {
      await tx.delete(mappoolReviews).where(eq(mappoolReviews.id, messageId));
    }
    await tx.insert(editionEvents).values({
      editionSlug: target.edition,
      actorId: actor.osuId,
      kind:
        action === "edit" ? "mappool_review_edited" : "mappool_review_deleted",
      detail: {
        entity: { type: "mappool_review", id: messageId },
        entryId: target.entryId,
      },
    });
    return result;
  });
}
