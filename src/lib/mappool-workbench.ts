import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  editionState,
  mappoolCandidateComments,
  mappoolCandidateRounds,
  mappoolCandidates,
  mappoolEvents,
  tournamentRounds,
} from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import { getEdition } from "./content";
import { HttpError } from "./http-error";
import type { BeatmapSnapshot } from "./mappool-model";
import { canonicalSkillsets } from "./mappool-skillsets";
import { discussionScope, mutateMapDiscussion } from "./mappool-discussion";
import { candidateLimit } from "./mappool-workbench-model";
import {
  selectionCommandInput,
  type SelectionReceipt,
} from "./mappool-write-contracts";
import { fetchBeatmaps } from "./osu-beatmaps";

export async function selectionCommand(
  actor: User,
  slug: string,
  input: unknown,
): Promise<SelectionReceipt> {
  await assertCapability(actor, "select_mappools", slug);
  if (!(await getEdition(slug))) throw new HttpError(404, "Edition not found.");
  const parsed = selectionCommandInput.safeParse(input);
  if (!parsed.success)
    throw new HttpError(400, "Enter a valid selection workbench change.");
  const c = parsed.data;
  const snapshots = new Map<number, BeatmapSnapshot>();
  if (c.action === "add") {
    const existing = await db()
      .select({
        id: mappoolCandidates.beatmapId,
        category: mappoolCandidates.category,
      })
      .from(mappoolCandidates)
      .where(eq(mappoolCandidates.editionSlug, slug));
    const known = new Set(
      existing.filter((r) => r.category === c.category).map((r) => r.id),
    );
    const ids = c.rows
      .filter((r) => !known.has(r.beatmapId))
      .map((r) => r.beatmapId);
    if (ids.length) {
      const results = await fetchBeatmaps(ids);
      for (const row of c.rows.filter((r) => !known.has(r.beatmapId))) {
        const snapshot = results.get(row.beatmapId);
        if (!snapshot || snapshot instanceof HttpError)
          throw snapshot ?? new HttpError(502, "Beatmap lookup failed.");
        if (snapshot.fingerprint !== row.fingerprint)
          throw new HttpError(
            409,
            "Official metadata changed. Submit the batch again.",
          );
        snapshots.set(row.beatmapId, snapshot);
      }
    }
  }
  return db().transaction(async (tx) => {
    // Shared edition lock serializes candidate deduplication and comment retries.
    await tx
      .select()
      .from(editionState)
      .where(eq(editionState.slug, slug))
      .for("update");
    await assertCapability(actor, "select_mappools", slug, tx);
    await assertOperationalEdition(slug, tx);
    if (
      (c.action === "add" || c.action === "assign_rounds") &&
      c.roundIds.length
    ) {
      const rounds = await tx
        .select({ id: tournamentRounds.id })
        .from(tournamentRounds)
        .where(
          and(
            eq(tournamentRounds.editionSlug, slug),
            inArray(tournamentRounds.id, c.roundIds),
          ),
        );
      if (rounds.length !== c.roundIds.length)
        throw new HttpError(400, "Choose rounds from this edition.");
    }
    if (c.action === "add") {
      const existing = await tx
        .select({
          id: mappoolCandidates.beatmapId,
          category: mappoolCandidates.category,
        })
        .from(mappoolCandidates)
        .where(eq(mappoolCandidates.editionSlug, slug));
      const known = new Set(
        existing.filter((r) => r.category === c.category).map((r) => r.id),
      );
      const pending = c.rows.filter((r) => !known.has(r.beatmapId));
      if (existing.length + pending.length > candidateLimit)
        throw new HttpError(
          409,
          "This workbench has reached its candidate limit.",
        );
      const added: number[] = [];
      for (const row of pending) {
        const snapshot = snapshots.get(row.beatmapId);
        // A previously known candidate may have moved while provider work ran.
        if (!snapshot)
          throw new HttpError(
            409,
            "Candidate category changed. Refresh the list.",
          );
        const [candidate] = await tx
          .insert(mappoolCandidates)
          .values({
            editionSlug: slug,
            beatmapId: row.beatmapId,
            category: c.category,
            metadata: snapshot.metadata,
            metadataFetchedAt: new Date(snapshot.fetchedAt),
            authorId: actor.osuId,
            authorName: actor.username,
          })
          .returning({ id: mappoolCandidates.id });
        if (c.roundIds.length)
          await tx.insert(mappoolCandidateRounds).values(
            c.roundIds.map((roundId) => ({
              candidateId: candidate.id,
              roundId,
              editionSlug: slug,
            })),
          );
        await tx.insert(mappoolEvents).values({
          editionSlug: slug,
          actorId: actor.osuId,
          action: "candidate_add",
          after: {
            candidateId: candidate.id,
            beatmapId: row.beatmapId,
            category: c.category,
            roundIds: [...c.roundIds].sort(),
          },
        });
        added.push(row.beatmapId);
      }
      return { added: added.length, skipped: c.rows.length - added.length };
    }
    const [candidate] = await tx
      .select()
      .from(mappoolCandidates)
      .where(
        and(
          eq(mappoolCandidates.id, c.candidateId),
          eq(mappoolCandidates.editionSlug, slug),
        ),
      );
    if (!candidate) {
      if (c.action === "delete") {
        const [deleted] = await tx
          .select({ id: mappoolEvents.id })
          .from(mappoolEvents)
          .where(
            and(
              eq(mappoolEvents.editionSlug, slug),
              eq(mappoolEvents.actorId, actor.osuId),
              eq(mappoolEvents.action, "candidate_delete"),
              sql`${mappoolEvents.after}->>'id' = ${c.candidateId}`,
            ),
          )
          .limit(1);
        if (deleted) return { added: 0, skipped: 1 };
      }
      throw new HttpError(404, "Candidate not found.");
    }
    if (c.action === "delete") {
      if (candidate.authorId !== actor.osuId)
        await assertCapability(actor, "manage_mappools", slug, tx);
      const [comments] = await tx
        .select({ count: sql<number>`count(*)::int` })
        .from(mappoolCandidateComments)
        .where(discussionScope(slug, candidate.beatmapId));
      if (
        candidate.category !== c.expectedCategory ||
        comments.count !== c.expectedCommentCount
      )
        throw new HttpError(
          409,
          "This candidate has changed. Refresh the list before trying again.",
        );
      await tx
        .update(mappoolCandidateComments)
        .set({ candidateId: null })
        .where(eq(mappoolCandidateComments.candidateId, candidate.id));
      await tx
        .delete(mappoolCandidates)
        .where(eq(mappoolCandidates.id, candidate.id));
      await tx.insert(mappoolEvents).values({
        editionSlug: slug,
        actorId: actor.osuId,
        action: "candidate_delete",
        before: {
          candidateId: candidate.id,
          beatmapId: candidate.beatmapId,
          category: candidate.category,
          commentCount: comments.count,
        },
        after: { id: candidate.id, deleted: true },
      });
      return { added: 0, skipped: 0 };
    }
    if (c.action === "skillsets") {
      if (candidate.skillsetVersion !== c.expectedVersion)
        throw new HttpError(
          409,
          "Skillset tags changed. Reopen the editor before trying again.",
        );
      const tags = canonicalSkillsets(c.tags);
      if (JSON.stringify(tags) === JSON.stringify(candidate.skillsetTags))
        return { added: 0, skipped: 1 };
      await tx
        .update(mappoolCandidates)
        .set({
          skillsetTags: tags,
          skillsetVersion: candidate.skillsetVersion + 1,
        })
        .where(eq(mappoolCandidates.id, candidate.id));
      await tx.insert(mappoolEvents).values({
        editionSlug: slug,
        actorId: actor.osuId,
        action: "candidate_skillsets",
        before: {
          candidateId: candidate.id,
          tags: candidate.skillsetTags,
          version: candidate.skillsetVersion,
        },
        after: {
          candidateId: candidate.id,
          tags,
          version: candidate.skillsetVersion + 1,
        },
      });
      return { added: 0, skipped: 0 };
    }
    if (c.action === "assign_rounds") {
      const links = await tx
        .select({ roundId: mappoolCandidateRounds.roundId })
        .from(mappoolCandidateRounds)
        .where(eq(mappoolCandidateRounds.candidateId, candidate.id));
      const current = links.map((l) => l.roundId).sort(),
        next = [...c.roundIds].sort();
      if (
        JSON.stringify(current) !==
        JSON.stringify([...c.expectedRoundIds].sort())
      )
        throw new HttpError(
          409,
          "Candidate rounds changed. Refresh the list before trying again.",
        );
      if (JSON.stringify(current) === JSON.stringify(next))
        return { added: 0, skipped: 1 };
      await tx
        .delete(mappoolCandidateRounds)
        .where(eq(mappoolCandidateRounds.candidateId, candidate.id));
      if (next.length)
        await tx.insert(mappoolCandidateRounds).values(
          next.map((roundId) => ({
            candidateId: candidate.id,
            roundId,
            editionSlug: slug,
          })),
        );
      await tx.insert(mappoolEvents).values({
        editionSlug: slug,
        actorId: actor.osuId,
        action: "candidate_assign_rounds",
        before: { candidateId: candidate.id, roundIds: current },
        after: { candidateId: candidate.id, roundIds: next },
      });
      return { added: 0, skipped: 0 };
    }
    if (c.action === "classify") {
      if (candidate.category === c.category) return { added: 0, skipped: 1 };
      if (candidate.category !== c.expectedCategory)
        throw new HttpError(
          409,
          "Candidate category changed. Refresh the list.",
        );
      const [duplicate] = await tx
        .select({ id: mappoolCandidates.id })
        .from(mappoolCandidates)
        .where(
          and(
            eq(mappoolCandidates.editionSlug, slug),
            eq(mappoolCandidates.category, c.category),
            eq(mappoolCandidates.beatmapId, candidate.beatmapId),
          ),
        );
      if (duplicate)
        throw new HttpError(
          409,
          "This map already exists in that Mod category.",
        );
      await tx
        .update(mappoolCandidates)
        .set({ category: c.category })
        .where(eq(mappoolCandidates.id, candidate.id));
      await tx.insert(mappoolEvents).values({
        editionSlug: slug,
        actorId: actor.osuId,
        action: "candidate_classify",
        before: { candidateId: candidate.id, category: candidate.category },
        after: { candidateId: candidate.id, category: c.category },
      });
      return { added: 0, skipped: 0 };
    }
    return mutateMapDiscussion(tx, actor, slug, candidate.beatmapId, c, {
      candidateId: candidate.id,
    });
  });
}
