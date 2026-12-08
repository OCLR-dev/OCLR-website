import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import {
  editionState,
  mappoolCandidates,
  mappoolEntries,
  mappoolEvents,
  mappoolSlotBackups as slotBackups,
} from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability, assertReadCapability } from "./auth/staff";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import { resolveMappoolSlotTarget } from "./mappool-discussion";
import {
  parseBackupBeatmapId,
  slotDiscussionKey,
  type BeatmapMetadata,
  type MappoolCategory,
} from "./mappool-model";
import { slotBackupCommandInput } from "./mappool-write-contracts";
import { fetchBeatmaps } from "./osu-beatmaps";

export const slotBackupLimit = 50;

export type MappoolSlotBackup = {
  id: string;
  beatmapId: number;
  metadata: BeatmapMetadata;
  metadataFetchedAt: Date;
  addedById: number;
  addedByName: string;
  createdAt: Date;
};

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];
type Reader = Pick<Transaction, "select">;

function slotBackupScope(
  slug: string,
  poolId: string,
  category: MappoolCategory,
  position: number,
) {
  return and(
    eq(slotBackups.editionSlug, slug),
    eq(slotBackups.poolId, poolId),
    eq(slotBackups.category, category),
    eq(slotBackups.position, position),
  );
}

/** Caller holds the edition lock and has checked the target's editability. */
export async function promoteMappoolSlotBackup(
  tx: Transaction,
  actor: User,
  slug: string,
  promotion: Pick<
    typeof slotBackups.$inferSelect,
    "id" | "poolId" | "category" | "position" | "beatmapId"
  >,
  previous?: Pick<
    typeof mappoolEntries.$inferSelect,
    "beatmapId" | "metadata" | "metadataFetchedAt"
  >,
) {
  const { id, poolId, category, position, beatmapId } = promotion;
  const [promoted] = await tx
    .delete(slotBackups)
    .where(
      and(
        slotBackupScope(slug, poolId, category, position),
        eq(slotBackups.id, id),
        eq(slotBackups.beatmapId, beatmapId),
      ),
    )
    .returning({ id: slotBackups.id });
  if (!promoted)
    throw new HttpError(
      409,
      "The slot backup changed. Refresh before promoting it.",
    );

  const former = previous?.beatmapId === beatmapId ? undefined : previous;
  if (former)
    await tx
      .insert(slotBackups)
      .values({
        editionSlug: slug,
        poolId,
        category,
        position,
        beatmapId: former.beatmapId,
        metadata: former.metadata,
        metadataFetchedAt: former.metadataFetchedAt,
        addedById: actor.osuId,
        addedByName: actor.username,
      })
      .onConflictDoNothing({
        target: [
          slotBackups.poolId,
          slotBackups.category,
          slotBackups.position,
          slotBackups.beatmapId,
        ],
      });

  await tx.insert(mappoolEvents).values({
    editionSlug: slug,
    poolId,
    actorId: actor.osuId,
    action: "slot_backup_promote",
    before: { category, position, backupId: id, beatmapId },
    after: {
      category,
      position,
      officialBeatmapId: beatmapId,
      backupBeatmapId: former?.beatmapId ?? null,
    },
  });
}

function readSlotBackups(
  reader: Reader,
  slug: string,
  poolId: string,
  category: MappoolCategory,
  position: number,
): Promise<MappoolSlotBackup[]> {
  return reader
    .select({
      id: slotBackups.id,
      beatmapId: slotBackups.beatmapId,
      metadata: slotBackups.metadata,
      metadataFetchedAt: slotBackups.metadataFetchedAt,
      addedById: slotBackups.addedById,
      addedByName: slotBackups.addedByName,
      createdAt: slotBackups.createdAt,
    })
    .from(slotBackups)
    .where(slotBackupScope(slug, poolId, category, position))
    .orderBy(desc(slotBackups.createdAt), desc(slotBackups.id));
}

function assertEditableSlotTarget(target: {
  lockedAt: Date | null;
  selectionLockedAt: Date | null;
}) {
  if (target.lockedAt) {
    throw new HttpError(
      409,
      "A pool used by an approved fixture is immutable; create a new pool instead.",
    );
  }
  if (target.selectionLockedAt) {
    throw new HttpError(
      409,
      "Map selection is locked. Create a new pool to change maps.",
    );
  }
}

export async function mappoolSlotBackupBeatmapIds(
  slug: string,
  poolIds: string[],
): Promise<Record<string, number[]>> {
  if (!poolIds.length) return {};
  const rows = await db()
    .select({
      poolId: slotBackups.poolId,
      category: slotBackups.category,
      position: slotBackups.position,
      beatmapId: slotBackups.beatmapId,
    })
    .from(slotBackups)
    .where(
      and(
        eq(slotBackups.editionSlug, slug),
        inArray(slotBackups.poolId, poolIds),
      ),
    )
    .orderBy(desc(slotBackups.createdAt), desc(slotBackups.id));
  const result: Record<string, number[]> = {};
  for (const row of rows) {
    const key = slotDiscussionKey(row.poolId, row.category, row.position);
    const list = result[key] ?? [];
    list.push(row.beatmapId);
    result[key] = list;
  }
  return result;
}

export async function mappoolSlotBackups(
  actor: User,
  slug: string,
  poolId: string,
  category: string,
  position: number | string,
): Promise<MappoolSlotBackup[]> {
  if (remoteMode()) throw new HttpError(404, "Map slot not found.");
  return db().transaction(
    async (tx) => {
      await assertReadCapability(actor, "select_mappools", slug, tx);
      const target = await resolveMappoolSlotTarget(
        tx,
        slug,
        poolId,
        category,
        position,
      );
      return readSlotBackups(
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

async function resolveBackupMetadata(
  slug: string,
  poolId: string,
  beatmapIds: number[],
): Promise<Map<number, { metadata: BeatmapMetadata; fetchedAt: Date }>> {
  const resolved = new Map<
    number,
    { metadata: BeatmapMetadata; fetchedAt: Date }
  >();
  if (!beatmapIds.length) return resolved;

  const entryRows = await db()
    .select({
      beatmapId: mappoolEntries.beatmapId,
      metadata: mappoolEntries.metadata,
      metadataFetchedAt: mappoolEntries.metadataFetchedAt,
    })
    .from(mappoolEntries)
    .where(
      and(
        eq(mappoolEntries.poolId, poolId),
        inArray(mappoolEntries.beatmapId, beatmapIds),
      ),
    );
  for (const row of entryRows) {
    if (!resolved.has(row.beatmapId)) {
      resolved.set(row.beatmapId, {
        metadata: row.metadata,
        fetchedAt: row.metadataFetchedAt,
      });
    }
  }

  let missing = beatmapIds.filter((id) => !resolved.has(id));
  if (missing.length) {
    const candidateRows = await db()
      .select({
        beatmapId: mappoolCandidates.beatmapId,
        metadata: mappoolCandidates.metadata,
        metadataFetchedAt: mappoolCandidates.metadataFetchedAt,
      })
      .from(mappoolCandidates)
      .where(
        and(
          eq(mappoolCandidates.editionSlug, slug),
          inArray(mappoolCandidates.beatmapId, missing),
        ),
      );
    for (const row of candidateRows) {
      if (!resolved.has(row.beatmapId)) {
        resolved.set(row.beatmapId, {
          metadata: row.metadata,
          fetchedAt: row.metadataFetchedAt,
        });
      }
    }
  }

  missing = beatmapIds.filter((id) => !resolved.has(id));
  if (missing.length) {
    const existingBackupRows = await db()
      .select({
        beatmapId: slotBackups.beatmapId,
        metadata: slotBackups.metadata,
        metadataFetchedAt: slotBackups.metadataFetchedAt,
      })
      .from(slotBackups)
      .where(
        and(
          eq(slotBackups.editionSlug, slug),
          inArray(slotBackups.beatmapId, missing),
        ),
      );
    for (const row of existingBackupRows) {
      if (!resolved.has(row.beatmapId)) {
        resolved.set(row.beatmapId, {
          metadata: row.metadata,
          fetchedAt: row.metadataFetchedAt,
        });
      }
    }
  }

  missing = beatmapIds.filter((id) => !resolved.has(id));
  if (missing.length) {
    const snapshots = await fetchBeatmaps(missing);
    for (const id of missing) {
      const value = snapshots.get(id);
      if (!value)
        throw new HttpError(502, "osu! returned unavailable metadata.");
      if (value instanceof HttpError) throw value;
      resolved.set(id, {
        metadata: value.metadata,
        fetchedAt: new Date(value.fetchedAt),
      });
    }
  }

  return resolved;
}

export async function changeMappoolSlotBackups(
  actor: User,
  slug: string,
  poolId: string,
  category: string,
  position: number | string,
  input: unknown,
): Promise<{ added: number; skipped: number; backups: MappoolSlotBackup[] }> {
  await assertCapability(actor, "manage_mappools", slug);
  const parsed = slotBackupCommandInput.safeParse(input);
  if (!parsed.success)
    throw new HttpError(400, "Enter a valid slot backup change.");
  const command = parsed.data;

  const requestedBeatmapIds: number[] = [];
  let metadataMap = new Map<
    number,
    { metadata: BeatmapMetadata; fetchedAt: Date }
  >();

  if (command.action === "add" || command.action === "add_batch") {
    const rawInputs =
      command.action === "add" ? [command.beatmap] : command.beatmaps;
    const seen = new Set<number>();
    for (const raw of rawInputs) {
      const id = parseBackupBeatmapId(raw);
      if (!id) {
        throw new HttpError(
          400,
          "Enter an osu! beatmap ID or canonical difficulty URL.",
        );
      }
      if (!seen.has(id)) {
        seen.add(id);
        requestedBeatmapIds.push(id);
      }
    }
    const target = await resolveMappoolSlotTarget(
      db(),
      slug,
      poolId,
      category,
      position,
    );
    assertEditableSlotTarget(target);

    const currentRows = await db()
      .select({ beatmapId: slotBackups.beatmapId })
      .from(slotBackups)
      .where(
        slotBackupScope(
          slug,
          target.poolId,
          target.category,
          target.position,
        ),
      );
    const existingIds = new Set(currentRows.map((row) => row.beatmapId));
    const toFetch = requestedBeatmapIds.filter((id) => !existingIds.has(id));
    if (!toFetch.length) {
      throw new HttpError(
        409,
        "This beatmap is already in the backup list for this slot.",
      );
    }
    metadataMap = await resolveBackupMetadata(slug, target.poolId, toFetch);
  }

  try {
    return await db().transaction(async (tx) => {
      await tx
        .select({ slug: editionState.slug })
        .from(editionState)
        .where(eq(editionState.slug, slug))
        .for("update");
      await assertCapability(actor, "manage_mappools", slug, tx);
      await assertOperationalEdition(slug, tx);
      const target = await resolveMappoolSlotTarget(
        tx,
        slug,
        poolId,
        category,
        position,
      );
      assertEditableSlotTarget(target);

      const scope = slotBackupScope(
        slug,
        target.poolId,
        target.category,
        target.position,
      );

      if (command.action === "remove") {
        const [removed] = await tx
          .delete(slotBackups)
          .where(and(scope, eq(slotBackups.id, command.backupId)))
          .returning({
            id: slotBackups.id,
            beatmapId: slotBackups.beatmapId,
          });
        if (!removed) throw new HttpError(404, "Slot backup not found.");
        await tx.insert(mappoolEvents).values({
          editionSlug: slug,
          poolId: target.poolId,
          actorId: actor.osuId,
          action: "slot_backup_remove",
          before: {
            poolId: target.poolId,
            category: target.category,
            position: target.position,
            backupId: removed.id,
            beatmapId: removed.beatmapId,
          },
          after: {
            poolId: target.poolId,
            category: target.category,
            position: target.position,
            backupId: removed.id,
            deleted: true,
          },
        });
        const backups = await readSlotBackups(
          tx,
          slug,
          target.poolId,
          target.category,
          target.position,
        );
        return { added: 0, skipped: 0, backups };
      }

      const existingRows = await tx
        .select({ beatmapId: slotBackups.beatmapId })
        .from(slotBackups)
        .where(scope);
      const existingIds = new Set(existingRows.map((row) => row.beatmapId));
      const toInsert = requestedBeatmapIds.filter((id) => !existingIds.has(id));
      const skipped = requestedBeatmapIds.length - toInsert.length;

      if (!toInsert.length) {
        throw new HttpError(
          409,
          "This beatmap is already in the backup list for this slot.",
        );
      }
      if (existingRows.length + toInsert.length > slotBackupLimit) {
        throw new HttpError(
          409,
          "This map slot has reached its backup limit.",
        );
      }

      const inserted = await tx
        .insert(slotBackups)
        .values(
          toInsert.map((beatmapId) => {
            const snapshot = metadataMap.get(beatmapId);
            if (!snapshot) {
              throw new HttpError(
                409,
                "Backup metadata changed. Please try again.",
              );
            }
            return {
              editionSlug: slug,
              poolId: target.poolId,
              category: target.category,
              position: target.position,
              beatmapId,
              metadata: snapshot.metadata,
              metadataFetchedAt: snapshot.fetchedAt,
              addedById: actor.osuId,
              addedByName: actor.username,
            };
          }),
        )
        .returning({ id: slotBackups.id, beatmapId: slotBackups.beatmapId });

      await tx.insert(mappoolEvents).values({
        editionSlug: slug,
        poolId: target.poolId,
        actorId: actor.osuId,
        action: "slot_backup_add",
        after: {
          poolId: target.poolId,
          category: target.category,
          position: target.position,
          backups: inserted,
        },
      });

      const backups = await readSlotBackups(
        tx,
        slug,
        target.poolId,
        target.category,
        target.position,
      );
      return { added: inserted.length, skipped, backups };
    });
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined;
    if ((cause as { code?: string })?.code === "23505") {
      throw new HttpError(
        409,
        "This beatmap is already in the backup list for this slot.",
      );
    }
    throw error;
  }
}
