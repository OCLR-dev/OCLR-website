import { db } from "@/db";
import {
  mappoolCandidates,
  mappoolEntries,
  mappoolEntrySkillsets,
  mappoolEntrySuggesters,
  mappoolEvents,
  mappools,
} from "@/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import type { z } from "zod";
import type { User } from "./auth/sessions";
import { canRead, permits, staffAccess } from "./auth/staff";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import { canonicalSkillsets, type SkillsetTag } from "./mappool-skillsets";
import type { changeMappoolWrite } from "./mappool-write-contracts";

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
type Command = Extract<
  z.infer<typeof changeMappoolWrite.request>,
  { action: "entry_skillsets_set" }
>;

export type MappoolEntrySkillsetState = {
  tags: SkillsetTag[];
  version: number;
};

export type MappoolEntrySkillsetEditorData = {
  writable: boolean;
  byEntry: Record<string, MappoolEntrySkillsetState>;
};

export function resolveMappoolEntrySkillsets({
  entries,
  saved,
  suggesters,
  candidates,
}: {
  entries: readonly { id: string; beatmapId: number; category: string }[];
  saved: readonly {
    entryId: string;
    skillsetTags: SkillsetTag[];
    skillsetVersion: number;
  }[];
  suggesters: readonly { entryId: string; candidateId: string | null }[];
  candidates: readonly {
    id: string;
    beatmapId: number;
    category: string;
    skillsetTags: SkillsetTag[];
  }[];
}): Record<string, MappoolEntrySkillsetState> {
  const savedByEntry = new Map(saved.map((row) => [row.entryId, row]));
  const candidateIdByEntry = new Map(
    suggesters
      .filter((row): row is { entryId: string; candidateId: string } =>
        Boolean(row.candidateId),
      )
      .map((row) => [row.entryId, row.candidateId]),
  );
  const candidateById = new Map(candidates.map((row) => [row.id, row]));
  const candidatesByBeatmap = new Map<
    number,
    { id: string; category: string; skillsetTags: SkillsetTag[] }[]
  >();
  for (const candidate of candidates) {
    const list = candidatesByBeatmap.get(candidate.beatmapId) ?? [];
    list.push(candidate);
    candidatesByBeatmap.set(candidate.beatmapId, list);
  }

  const byEntry: Record<string, MappoolEntrySkillsetState> = {};
  for (const entry of entries) {
    const explicit = savedByEntry.get(entry.id);
    if (explicit) {
      byEntry[entry.id] = {
        tags: canonicalSkillsets(explicit.skillsetTags),
        version: explicit.skillsetVersion,
      };
      continue;
    }

    const linkedId = candidateIdByEntry.get(entry.id);
    const linkedCandidate = linkedId ? candidateById.get(linkedId) : undefined;
    const sameBeatmap = candidatesByBeatmap.get(entry.beatmapId) ?? [];
    const fallbackCandidate =
      (linkedCandidate?.skillsetTags.length ? linkedCandidate : undefined) ??
      sameBeatmap.find(
        (c) => c.category === entry.category && c.skillsetTags.length > 0,
      ) ??
      sameBeatmap.find(
        (c) => c.category === "unassigned" && c.skillsetTags.length > 0,
      ) ??
      sameBeatmap.find((c) => c.skillsetTags.length > 0);

    byEntry[entry.id] = {
      tags: fallbackCandidate
        ? canonicalSkillsets(fallbackCandidate.skillsetTags)
        : [],
      version: 0,
    };
  }
  return byEntry;
}

/** Staff skillset tag state for official mappool entries, inheriting workbench tags until explicitly edited. */
export async function mappoolEntrySkillsetEditorData(
  actor: User,
  slug: string,
  entries: readonly { id: string; beatmapId: number; category: string }[],
): Promise<MappoolEntrySkillsetEditorData | null> {
  if (remoteMode()) return null;
  return db().transaction(
    async (tx) => {
      const grants = await staffAccess(actor, tx);
      const readable =
        canRead(grants, "select_mappools", slug) ||
        canRead(grants, "manage_mappools", slug);
      if (!readable) return null;
      const writable = permits(grants, "manage_mappools", slug);
      if (!entries.length) return { writable, byEntry: {} };

      const entryIds = entries.map(({ id }) => id);
      const beatmapIds = [
        ...new Set(entries.map(({ beatmapId }) => beatmapId)),
      ];

      const [saved, suggesters, candidates] = await Promise.all([
        tx
          .select({
            entryId: mappoolEntrySkillsets.entryId,
            skillsetTags: mappoolEntrySkillsets.skillsetTags,
            skillsetVersion: mappoolEntrySkillsets.skillsetVersion,
          })
          .from(mappoolEntrySkillsets)
          .innerJoin(
            mappoolEntries,
            eq(mappoolEntries.id, mappoolEntrySkillsets.entryId),
          )
          .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
          .where(
            and(
              eq(mappools.editionSlug, slug),
              inArray(mappoolEntrySkillsets.entryId, entryIds),
            ),
          ),
        tx
          .select({
            entryId: mappoolEntrySuggesters.entryId,
            candidateId: mappoolEntrySuggesters.candidateId,
          })
          .from(mappoolEntrySuggesters)
          .innerJoin(
            mappoolEntries,
            eq(mappoolEntries.id, mappoolEntrySuggesters.entryId),
          )
          .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
          .where(
            and(
              eq(mappools.editionSlug, slug),
              inArray(mappoolEntrySuggesters.entryId, entryIds),
            ),
          ),
        tx
          .select({
            id: mappoolCandidates.id,
            beatmapId: mappoolCandidates.beatmapId,
            category: mappoolCandidates.category,
            skillsetTags: mappoolCandidates.skillsetTags,
          })
          .from(mappoolCandidates)
          .where(
            and(
              eq(mappoolCandidates.editionSlug, slug),
              inArray(mappoolCandidates.beatmapId, beatmapIds),
            ),
          )
          .orderBy(mappoolCandidates.beatmapId, mappoolCandidates.createdAt),
      ]);

      return {
        writable,
        byEntry: resolveMappoolEntrySkillsets({
          entries,
          saved,
          suggesters,
          candidates,
        }),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

/** Called inside the existing edition, pool, version and publication guards. */
export async function setMappoolEntrySkillsets(
  tx: Transaction,
  actor: User,
  slug: string,
  command: Command,
) {
  const { entryId, poolId } = command;
  const [entry] = await tx
    .select({ beatmapId: mappoolEntries.beatmapId })
    .from(mappoolEntries)
    .where(
      and(eq(mappoolEntries.id, entryId), eq(mappoolEntries.poolId, poolId)),
    );
  if (!entry) throw new HttpError(404, "Map slot not found in this pool.");

  const [previous] = await tx
    .select({
      skillsetTags: mappoolEntrySkillsets.skillsetTags,
      skillsetVersion: mappoolEntrySkillsets.skillsetVersion,
    })
    .from(mappoolEntrySkillsets)
    .where(eq(mappoolEntrySkillsets.entryId, entryId));

  const currentVersion = previous?.skillsetVersion ?? 0;
  if (currentVersion !== command.expectedSkillsetVersion) {
    throw new HttpError(
      409,
      "Skillset tags changed. Reopen the editor before trying again.",
    );
  }

  const tags = canonicalSkillsets(command.tags);
  if (
    previous &&
    JSON.stringify(tags) ===
      JSON.stringify(canonicalSkillsets(previous.skillsetTags))
  ) {
    return;
  }

  const nextVersion = currentVersion + 1;
  await tx
    .insert(mappoolEntrySkillsets)
    .values({
      entryId,
      skillsetTags: tags,
      skillsetVersion: nextVersion,
    })
    .onConflictDoUpdate({
      target: mappoolEntrySkillsets.entryId,
      set: {
        skillsetTags: tags,
        skillsetVersion: nextVersion,
      },
    });

  await tx
    .update(mappools)
    .set({ version: command.expectedVersion + 1, updatedAt: new Date() })
    .where(eq(mappools.id, poolId));

  await tx.insert(mappoolEvents).values({
    editionSlug: slug,
    poolId,
    actorId: actor.osuId,
    action: command.action,
    before: {
      entryId,
      beatmapId: entry.beatmapId,
      tags: previous?.skillsetTags ?? null,
      version: currentVersion,
    },
    after: {
      entryId,
      beatmapId: entry.beatmapId,
      tags,
      version: nextVersion,
    },
  });
}
