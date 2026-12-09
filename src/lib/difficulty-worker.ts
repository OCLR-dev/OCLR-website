import { db, getPool } from "@/db";
import {
  beatmapDifficultySnapshots,
  editionState,
  mappoolCandidates,
  mappoolEntries,
  mappools,
  mappoolSlotBackups,
} from "@/db/schema";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { remoteMode } from "./data-source";
import { previewConfigurations } from "./difficulty-display";
import { difficultySnapshotSchema } from "./difficulty-snapshot";
import { HttpError } from "./http-error";
import {
  candidateDifficultyConfigurations,
  type CandidateCategory,
} from "./mappool-workbench-model";
import type {
  DifficultyConfiguration,
  DifficultySnapshot,
  MappoolCategory,
} from "./mappool-model";
import {
  fetchBeatmap,
  prepareDifficultySnapshot,
  withBeatmapAttributes,
} from "./osu-beatmaps";
import { inReadChannel } from "./read-channel";

const batchSize = 12;
const day = 24 * 60 * 60 * 1000;
const freshFor = 7 * day;

function isFresh(value: { fetchedAt: string } | undefined, now: number) {
  return value && Date.parse(value.fetchedAt) > now - freshFor;
}

type DifficultyTarget = {
  beatmapId: number;
  configurations: readonly DifficultyConfiguration[];
  previous?: DifficultySnapshot;
  candidate?: { id: string; category: CandidateCategory };
  backup?: { id: string; category: MappoolCategory };
};

async function pendingDifficulties(
  database: Pick<ReturnType<typeof db>, "select" | "execute">,
) {
  const published = sql`${editionState.configuration}->>'published' = 'true'`;
  const entries = await database
    .select({
      beatmapId: mappoolEntries.beatmapId,
      category: mappoolEntries.category,
      metadata: mappoolEntries.metadata,
    })
    .from(mappoolEntries)
    .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
    .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
    .where(and(published, isNotNull(mappools.publishedAt)))
    .orderBy(desc(mappools.publishedAt), mappoolEntries.id);
  // The saved archive is the authority even during relational backfill. Extract
  // only slot and BID in SQL instead of transferring or decoding whole archives.
  const archived = await database.execute<{
    beatmapId: unknown;
    slot: string | null;
  }>(sql`
    SELECT map.value->'beatmapId' AS "beatmapId", map.value->>'slot' AS slot
    FROM ${editionState}
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(${editionState.configuration} #> '{archive,pools}') = 'array'
        THEN ${editionState.configuration} #> '{archive,pools}' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS pool(value, position)
    CROSS JOIN LATERAL jsonb_array_elements(
      CASE WHEN jsonb_typeof(pool.value->'maps') = 'array'
        THEN pool.value->'maps' ELSE '[]'::jsonb END
    ) WITH ORDINALITY AS map(value, position)
    WHERE ${published}
    ORDER BY ${editionState.configurationUpdatedAt} DESC, ${editionState.slug}, pool.position, map.position
  `);
  const candidates = await database
    .select({
      id: mappoolCandidates.id,
      beatmapId: mappoolCandidates.beatmapId,
      category: mappoolCandidates.category,
      comboCached: sql<boolean>`${mappoolCandidates.metadata} ? 'maxCombo'`,
      metadataFetchedAt: mappoolCandidates.metadataFetchedAt,
      snapshot: sql<unknown>`${mappoolCandidates.metadata}->'difficultySnapshot'`,
      retryAt: sql<
        string | null
      >`${mappoolCandidates.metadata}->>'difficultyRetryAt'`,
    })
    .from(mappoolCandidates)
    .innerJoin(
      editionState,
      eq(editionState.slug, mappoolCandidates.editionSlug),
    )
    .where(sql`${editionState.configuration}->>'status' <> 'completed'`)
    .orderBy(desc(mappoolCandidates.createdAt), mappoolCandidates.id);
  const backups = await database
    .select({
      id: mappoolSlotBackups.id,
      beatmapId: mappoolSlotBackups.beatmapId,
      category: mappoolSlotBackups.category,
      metadataFetchedAt: mappoolSlotBackups.metadataFetchedAt,
      snapshot: sql<unknown>`${mappoolSlotBackups.metadata}->'difficultySnapshot'`,
      retryAt: sql<
        string | null
      >`${mappoolSlotBackups.metadata}->>'difficultyRetryAt'`,
    })
    .from(mappoolSlotBackups)
    .innerJoin(
      editionState,
      eq(editionState.slug, mappoolSlotBackups.editionSlug),
    )
    .where(sql`${editionState.configuration}->>'status' <> 'completed'`)
    .orderBy(desc(mappoolSlotBackups.createdAt), mappoolSlotBackups.id);
  const targets = new Map<number, Set<DifficultyConfiguration>>();
  function add(beatmapId: unknown, configurations: DifficultyConfiguration[]) {
    if (
      typeof beatmapId !== "number" ||
      !Number.isSafeInteger(beatmapId) ||
      beatmapId <= 0
    )
      return;
    const requested =
      targets.get(beatmapId) ?? new Set<DifficultyConfiguration>();
    for (const configuration of configurations) requested.add(configuration);
    targets.set(beatmapId, requested);
  }
  for (const entry of entries)
    add(
      entry.beatmapId,
      previewConfigurations(
        entry.category,
        entry.metadata.attributes?.configuration,
      ),
    );
  for (const map of archived.rows)
    add(
      map.beatmapId,
      previewConfigurations(map.slot?.replace(/\d+$/, "") ?? ""),
    );
  const rows = targets.size
    ? await database
        .select()
        .from(beatmapDifficultySnapshots)
        .where(
          sql`${beatmapDifficultySnapshots.beatmapId} = ANY(${sql.param([...targets.keys()])}::bigint[])`,
        )
    : [];
  const saved = new Map(rows.map((row) => [row.beatmapId, row]));
  const now = Date.now();
  let deferred = 0;
  const pending: DifficultyTarget[] = [];
  for (const [beatmapId, configurations] of targets) {
    const row = saved.get(beatmapId);
    const parsed = difficultySnapshotSchema.safeParse(row?.snapshot);
    const previous =
      parsed.data?.beatmapId === beatmapId ? parsed.data : undefined;
    if (
      previous &&
      isFresh(previous, now) &&
      [...configurations].every((mod) => isFresh(previous.variants[mod], now))
    )
      continue;
    if (row?.retryAt && row.retryAt.getTime() > now) deferred++;
    else
      pending.push({
        beatmapId,
        configurations: [...configurations],
        previous,
      });
  }
  // Store candidate calculations on private rows. Published snapshots must not
  // gain variants solely because staff considered a map for a private pool.
  for (const candidate of candidates) {
    const { id, category, beatmapId, retryAt } = candidate;
    const configurations = candidateDifficultyConfigurations(category);
    const parsed = difficultySnapshotSchema.safeParse(candidate.snapshot);
    const previous =
      parsed.data?.beatmapId === beatmapId ? parsed.data : undefined;
    const fresh = configurations.length
      ? isFresh(previous, now)
      : candidate.metadataFetchedAt.getTime() > now - freshFor;
    if (
      candidate.comboCached &&
      fresh &&
      configurations.every((mod) => isFresh(previous?.variants[mod], now))
    )
      continue;
    if (retryAt && Date.parse(retryAt) > now) deferred++;
    else
      pending.push({
        beatmapId,
        configurations,
        previous,
        candidate: { id, category },
      });
  }
  let trackedBackups = 0;
  for (const backup of backups) {
    const { id, category, beatmapId, retryAt } = backup;
    const configurations = candidateDifficultyConfigurations(category);
    if (!configurations.length) continue;
    trackedBackups++;
    const parsed = difficultySnapshotSchema.safeParse(backup.snapshot);
    const previous =
      parsed.data?.beatmapId === beatmapId ? parsed.data : undefined;
    if (
      isFresh(previous, now) &&
      configurations.every((mod) => isFresh(previous?.variants[mod], now))
    )
      continue;
    if (retryAt && Date.parse(retryAt) > now) deferred++;
    else
      pending.push({
        beatmapId,
        configurations,
        previous,
        backup: { id, category },
      });
  }
  return {
    pending,
    tracked: targets.size + candidates.length + trackedBackups,
    deferred,
  };
}

/** Independent worker entry point. Public reads never call this function. */
export async function refreshBeatmapDifficulties(apply = false) {
  if (remoteMode() || inReadChannel())
    throw new HttpError(
      403,
      "Difficulty synchronization requires an operator database.",
    );
  if (!apply) {
    const { pending, tracked, deferred } = await pendingDifficulties(db());
    return {
      status: "preview",
      pending: pending.length,
      tracked,
      deferred,
      saved: 0,
      failed: 0,
    };
  }
  // Use a dedicated connection so a process exit releases the session lock.
  // Each map commits independently, without a transaction spanning HTTP calls.
  const client = await getPool().connect();
  client.on("error", () => {
    console.error("Difficulty synchronization lost its database connection.");
  });
  try {
    const lock = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(1329810514, 851) AS locked",
    );
    if (!lock.rows[0].locked) return { status: "busy", saved: 0, failed: 0 };
    const database = drizzle(client);
    const { pending, tracked, deferred } = await pendingDifficulties(database);
    let saved = 0;
    let failed = 0;
    let partial = 0;
    for (const {
      beatmapId,
      configurations,
      previous,
      candidate,
      backup,
    } of pending.slice(0, batchSize)) {
      const retry = { at: null as Date | null, limited: false };
      function defer(error: unknown) {
        const status = error instanceof HttpError ? error.status : undefined;
        if (status === 503) throw error;
        const next = Date.now() + (status === 404 ? day : 15 * 60 * 1000);
        if (!retry.at || next < retry.at.getTime()) retry.at = new Date(next);
        retry.limited = status === 429;
      }
      let base;
      let snapshot;
      try {
        base = await fetchBeatmap(beatmapId);
        snapshot = await prepareDifficultySnapshot(base, []);
      } catch (error) {
        defer(error);
      }
      if (base && snapshot) {
        // Reuse variants only if the provider confirmed the same map revision.
        if (
          previous?.checksum &&
          previous.checksum === snapshot.checksum &&
          previous.ruleset === snapshot.ruleset
        )
          snapshot.variants = { ...previous.variants };
        for (const configuration of configurations) {
          if (retry.limited) break;
          if (isFresh(snapshot.variants[configuration], Date.now())) continue;
          try {
            snapshot.variants[configuration] = (
              await withBeatmapAttributes(base, configuration)
            ).metadata.attributes!;
          } catch (error) {
            defer(error);
          }
        }
        snapshot = difficultySnapshotSchema.parse(snapshot);
      }
      if (candidate) {
        const retryAt = retry.at?.toISOString() ?? null;
        await database
          .update(mappoolCandidates)
          .set(
            snapshot && base
              ? {
                  metadata: sql`${JSON.stringify({
                    ...base.metadata,
                    maxCombo: base.metadata.maxCombo ?? null,
                    difficultySnapshot: snapshot,
                    difficultyRetryAt: retryAt,
                  })}::jsonb`,
                  metadataFetchedAt: new Date(base.fetchedAt),
                }
              : {
                  metadata: sql`${mappoolCandidates.metadata} || ${JSON.stringify({ difficultyRetryAt: retryAt })}::jsonb`,
                },
          )
          .where(
            and(
              eq(mappoolCandidates.id, candidate.id),
              eq(mappoolCandidates.category, candidate.category),
            ),
          );
      } else if (backup) {
        const retryAt = retry.at?.toISOString() ?? null;
        const singleMod =
          backup.category === "HD" ||
          backup.category === "HR" ||
          backup.category === "DT"
            ? backup.category
            : null;
        const matchingAttributes =
          singleMod && snapshot ? snapshot.variants[singleMod] : undefined;
        await database
          .update(mappoolSlotBackups)
          .set(
            snapshot && base
              ? {
                  metadata: sql`${JSON.stringify({
                    ...base.metadata,
                    maxCombo: base.metadata.maxCombo ?? null,
                    ...(matchingAttributes
                      ? { attributes: matchingAttributes }
                      : {}),
                    difficultySnapshot: snapshot,
                    difficultyRetryAt: retryAt,
                  })}::jsonb`,
                  metadataFetchedAt: new Date(base.fetchedAt),
                }
              : {
                  metadata: sql`${mappoolSlotBackups.metadata} || ${JSON.stringify({ difficultyRetryAt: retryAt })}::jsonb`,
                },
          )
          .where(
            and(
              eq(mappoolSlotBackups.id, backup.id),
              eq(mappoolSlotBackups.category, backup.category),
            ),
          );
      } else {
        const update = { retryAt: retry.at, ...(snapshot ? { snapshot } : {}) };
        await database
          .insert(beatmapDifficultySnapshots)
          .values({ beatmapId, ...update })
          .onConflictDoUpdate({
            target: beatmapDifficultySnapshots.beatmapId,
            set: update,
          });
      }
      if (retry.at) {
        failed++;
        if (snapshot) partial++;
      } else saved++;
      if (retry.limited) break;
    }
    return {
      status: pending.length ? "processed" : deferred ? "deferred" : "current",
      pending: pending.length - saved - failed,
      tracked,
      deferred: deferred + failed,
      saved,
      failed,
      partial,
    };
  } finally {
    client.release(true);
  }
}
