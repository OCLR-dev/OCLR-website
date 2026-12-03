import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  mappoolCandidateComments,
  mappoolCandidateRounds,
  mappoolCandidates,
  tournamentRounds,
  tournamentStages,
} from "@/db/schema";
import type { User } from "./auth/sessions";
import { assertReadCapability } from "./auth/staff";
import { getEdition } from "./content";
import { remoteMode } from "./data-source";
import type { ExplicitReadData } from "./explicit-read-contracts";
import { assertRemoteSubject, frontendResource } from "./frontend-resource";
import { HttpError } from "./http-error";
import { readMapDiscussion } from "./mappool-discussion";
import type { BeatmapMetadata } from "./mappool-model";
import {
  candidateDifficultyConfigurations,
  candidateLimit,
} from "./mappool-workbench-model";
import {
  loadSavedDifficulties,
  selectSavedDifficulty,
} from "./saved-difficulty";

async function databaseSelectionWorkspace(
  actor: User,
  slug: string,
): Promise<SelectionWorkspace> {
  await assertReadCapability(actor, "select_mappools", slug);
  const edition = await getEdition(slug);
  if (!edition) throw new HttpError(404, "Edition not found.");
  return db().transaction(
    async (tx) => {
      const candidates = await tx
        .select({
          id: mappoolCandidates.id,
          beatmapId: mappoolCandidates.beatmapId,
          category: mappoolCandidates.category,
          skillsetTags: mappoolCandidates.skillsetTags,
          skillsetVersion: mappoolCandidates.skillsetVersion,
          metadata: sql<BeatmapMetadata>`${mappoolCandidates.metadata} - 'difficultyRetryAt'`,
          metadataFetchedAt: mappoolCandidates.metadataFetchedAt,
          authorId: mappoolCandidates.authorId,
          authorName: mappoolCandidates.authorName,
          createdAt: mappoolCandidates.createdAt,
          commentCount: sql<number>`count(${mappoolCandidateComments.id})::int`,
        })
        .from(mappoolCandidates)
        .leftJoin(
          mappoolCandidateComments,
          and(
            eq(
              mappoolCandidateComments.editionSlug,
              mappoolCandidates.editionSlug,
            ),
            eq(mappoolCandidateComments.beatmapId, mappoolCandidates.beatmapId),
          ),
        )
        .where(eq(mappoolCandidates.editionSlug, slug))
        .groupBy(mappoolCandidates.id)
        .orderBy(mappoolCandidates.createdAt, mappoolCandidates.id)
        .limit(candidateLimit);
      const rounds = await tx
        .select({
          id: tournamentRounds.id,
          name: tournamentRounds.name,
          stage: tournamentStages.kind,
          position: tournamentRounds.position,
        })
        .from(tournamentRounds)
        .innerJoin(
          tournamentStages,
          eq(tournamentStages.id, tournamentRounds.stageId),
        )
        .where(eq(tournamentRounds.editionSlug, slug))
        .orderBy(
          tournamentStages.kind,
          tournamentRounds.position,
          tournamentRounds.id,
        );
      const links = await tx
        .select({
          candidateId: mappoolCandidateRounds.candidateId,
          roundId: mappoolCandidateRounds.roundId,
        })
        .from(mappoolCandidateRounds)
        .where(eq(mappoolCandidateRounds.editionSlug, slug));
      const byCandidate = new Map<string, string[]>();
      for (const link of links) {
        const ids = byCandidate.get(link.candidateId) ?? [];
        ids.push(link.roundId);
        byCandidate.set(link.candidateId, ids);
      }
      const beatmapIds = [
        ...new Set(
          candidates.filter((c) => c.commentCount > 0).map((c) => c.beatmapId),
        ),
      ];
      const commentsByBeatmap = new Map<
        number,
        NonNullable<SelectionWorkspace["candidates"][number]["recentComments"]>
      >();
      if (beatmapIds.length > 0) {
        const commentRows = await tx
          .select({
            id: mappoolCandidateComments.id,
            beatmapId: mappoolCandidateComments.beatmapId,
            authorId: mappoolCandidateComments.authorId,
            authorName: mappoolCandidateComments.authorName,
            body: mappoolCandidateComments.body,
            createdAt: mappoolCandidateComments.createdAt,
          })
          .from(mappoolCandidateComments)
          .where(
            and(
              eq(mappoolCandidateComments.editionSlug, slug),
              inArray(mappoolCandidateComments.beatmapId, beatmapIds),
            ),
          )
          .orderBy(
            desc(mappoolCandidateComments.createdAt),
            desc(mappoolCandidateComments.id),
          );
        for (const row of commentRows) {
          const list = commentsByBeatmap.get(row.beatmapId) ?? [];
          if (list.length < 2) {
            list.push({
              id: row.id,
              authorId: row.authorId,
              authorName: row.authorName,
              body: row.body,
              createdAt: row.createdAt,
            });
            commentsByBeatmap.set(row.beatmapId, list);
          }
        }
      }
      return {
        candidates: candidates.map((c) => ({
          ...c,
          roundIds: (byCandidate.get(c.id) ?? []).sort(),
          recentComments: commentsByBeatmap.get(c.beatmapId) ?? [],
        })),
        rounds,
        asOf: new Date(),
        archived: Boolean(edition.archive),
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function selectionWorkspace(
  actor: User,
  slug: string,
): Promise<SelectionWorkspace> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    return frontendResource("selectionWorkspace", { slug });
  }
  const workspace = await databaseSelectionWorkspace(actor, slug);
  const saved = await loadSavedDifficulties(
    workspace.candidates
      .filter(
        (candidate) =>
          !candidate.metadata.difficultySnapshot &&
          candidateDifficultyConfigurations(candidate.category).length > 0,
      )
      .map((candidate) => candidate.beatmapId),
  );
  return {
    ...workspace,
    candidates: workspace.candidates.map((candidate) => {
      const { beatmapId, category, metadata } = candidate;
      const configurations = candidateDifficultyConfigurations(category);
      if (metadata.difficultySnapshot || !configurations.length)
        return candidate;
      const snapshot = selectSavedDifficulty(
        saved,
        beatmapId,
        configurations,
        undefined,
        metadata.checksum,
        metadata.mode,
      );
      return snapshot
        ? {
            ...candidate,
            metadata: { ...metadata, difficultySnapshot: snapshot },
          }
        : candidate;
    }),
  };
}
export type SelectionWorkspace = ExplicitReadData<"selectionWorkspace">;
export type CandidateComments = ExplicitReadData<"candidateComments">;
async function databaseCandidateComments(
  actor: User,
  slug: string,
  id: string,
): Promise<CandidateComments> {
  await assertReadCapability(actor, "select_mappools", slug);
  if (!z.uuid().safeParse(id).success)
    throw new HttpError(400, "Invalid candidate.");
  return db().transaction(
    async (tx) => {
      const [candidate] = await tx
        .select({ beatmapId: mappoolCandidates.beatmapId })
        .from(mappoolCandidates)
        .where(
          and(
            eq(mappoolCandidates.id, id),
            eq(mappoolCandidates.editionSlug, slug),
          ),
        );
      if (!candidate) throw new HttpError(404, "Candidate not found.");
      return readMapDiscussion(tx, slug, candidate.beatmapId);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}
export async function candidateComments(
  actor: User,
  slug: string,
  id: string,
): Promise<CandidateComments> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    return frontendResource("candidateComments", { slug, id });
  }
  return databaseCandidateComments(actor, slug, id);
}
