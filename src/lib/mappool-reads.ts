import { db } from "@/db";
import { pendingConfirmation } from "./copy-referee";
import {
  editionState,
  mappoolBeatmapCache,
  mappoolEntries,
  mappoolEntrySuggesters,
  mappoolReplays,
  mappoolShowcaseAccess,
  mappoolShowcaseRecordings,
  mappools,
  refereeBindingDrafts,
  refereeKeyRulesTemplates,
  refereeRoundKeyRules,
  refereeRoundPolicies,
  tournamentRounds,
  tournamentStages,
  users,
} from "@/db/schema";
import { and, eq, getTableColumns, inArray, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { User } from "./auth/sessions";
import { assertReadCapability, hasCapability } from "./auth/staff";
import type { HistoricalMapSource } from "./competition-detail-read-contracts";
import { getEdition, getPublicEdition } from "./content";
import { remoteMode } from "./data-source";
import { previewConfigurations } from "./difficulty-display";
import { assertRemoteSubject, frontendResource } from "./frontend-resource";
import { HttpError } from "./http-error";
import {
  compareMappoolSlots,
  normalizePlannedSlotCounts,
} from "./mappool-model";
import { publicMappoolReferences } from "./public-url-aliases";
import {
  loadSavedDifficulties,
  selectSavedDifficulty,
} from "./saved-difficulty";
import { eligibleBroadcastStaff } from "./streaming-staff";
import { showcaseParticipantIds } from "./streaming-showcase-access";
import {
  createDefaultRefereeKeyRulesTemplate,
  refereeKeyRuleItemsSchema,
} from "./referee-key-rules-model";
import type {
  RoundKeyRules,
  RoundRefereeRule,
} from "./staff-workspace-read-contracts";

/** Older saved-read backends omit this additive field. Current DB rows retain null. */
function historicalSourceRead<
  T extends {
    source: HistoricalMapSource | null;
    downloadMirror: string | null;
  },
>(
  entry: T,
): Omit<T, "source" | "downloadMirror"> & {
  source?: HistoricalMapSource | null;
  downloadMirror?: string | null;
} {
  return entry;
}

const roundFields = {
  id: tournamentRounds.id,
  name: tournamentRounds.name,
  stage: tournamentStages.kind,
  position: tournamentRounds.position,
  version: tournamentRounds.version,
};
const poolFields = {
  id: mappools.id,
  name: mappools.name,
  referenceSr: mappools.referenceSr,
  plannedSlotCounts: mappools.plannedSlotCounts,
  roundId: mappools.roundId,
  fmMode: editionState.fmMode,
  fmRestrictions: editionState.fmRestrictions,
  version: mappools.version,
  publishedAt: mappools.publishedAt,
  lockedAt: mappools.lockedAt,
  selectionLockedAt: mappools.selectionLockedAt,
  showcaseAt: mappools.showcaseAt,
  showcaseVodUrl: mappoolShowcaseRecordings.vodUrl,
  mappackUrl: mappools.mappackUrl,
  updatedAt: mappools.updatedAt,
};
async function databaseMappoolWorkspace(
  actor: User,
  slug: string,
  includePlaybackAvailability: boolean,
): Promise<MappoolWorkspace> {
  await assertReadCapability(actor, "view_replays", slug);
  if (!(await getEdition(slug))) throw new HttpError(404, "Edition not found.");
  return db().transaction(
    async (tx) => {
      const rounds = await tx
        .select(roundFields)
        .from(tournamentRounds)
        .innerJoin(
          tournamentStages,
          eq(tournamentStages.id, tournamentRounds.stageId),
        )
        .where(eq(tournamentRounds.editionSlug, slug))
        .orderBy(tournamentStages.kind, tournamentRounds.position);
      const pools = await tx
        .select(poolFields)
        .from(mappools)
        .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
        .leftJoin(
          mappoolShowcaseRecordings,
          eq(mappoolShowcaseRecordings.poolId, mappools.id),
        )
        .where(eq(mappools.editionSlug, slug))
        .orderBy(mappools.name);
      const canConfigureShowcase = await hasCapability(
        actor,
        "configure_tournament",
        slug,
        tx,
      );
      const canManageCache = await hasCapability(
        actor,
        "manage_mappools",
        slug,
        tx,
      );
      const streamers = canConfigureShowcase
        ? await eligibleBroadcastStaff(tx, slug, "streamer")
        : [];
      const participants = await showcaseParticipantIds(
        tx,
        slug,
        streamers.map((user) => user.osuId),
      );
      const grants =
        canConfigureShowcase && pools.length
          ? await tx
              .select({
                poolId: mappoolShowcaseAccess.poolId,
                osuId: users.osuId,
                username: users.username,
              })
              .from(mappoolShowcaseAccess)
              .innerJoin(
                mappools,
                and(
                  eq(mappools.id, mappoolShowcaseAccess.poolId),
                  eq(mappools.version, mappoolShowcaseAccess.approvedVersion),
                  eq(
                    mappools.selectionLockedAt,
                    mappoolShowcaseAccess.approvedLockAt,
                  ),
                ),
              )
              .innerJoin(users, eq(users.osuId, mappoolShowcaseAccess.userId))
              .where(eq(mappools.editionSlug, slug))
              .orderBy(users.username, users.osuId)
          : [];
      const entries = pools.length
        ? await tx
            .select({
              ...getTableColumns(mappoolEntries),
              // Qualify the outer id so it cannot resolve to the replay row's id.
              replayCount: sql<number>`(
                select count(*)::int from ${mappoolReplays}
                where ${mappoolReplays.entryId} = ${mappoolEntries}.${sql.identifier(mappoolEntries.id.name)}
              )`,
              ...((canManageCache || includePlaybackAvailability) && {
                beatmapCached: sql<boolean>`exists (
                  select 1 from ${mappoolBeatmapCache}
                  where ${mappoolBeatmapCache.entryId} = ${mappoolEntries}.${sql.identifier(mappoolEntries.id.name)}
                )`,
              }),
            })
            .from(mappoolEntries)
            .where(
              inArray(
                mappoolEntries.poolId,
                pools.map((p) => p.id),
              ),
            )
        : [];
      const refereeRules = await tx
        .select({
          roundId: tournamentRounds.id,
          version: tournamentRounds.version,
          draft: refereeBindingDrafts.draft,
          policy: refereeRoundPolicies.policy,
          revision: refereeRoundPolicies.revision,
          rules: tournamentRounds.scoringRules,
        })
        .from(tournamentRounds)
        .leftJoin(
          refereeBindingDrafts,
          eq(refereeBindingDrafts.roundId, tournamentRounds.id),
        )
        .leftJoin(
          refereeRoundPolicies,
          eq(refereeRoundPolicies.roundId, tournamentRounds.id),
        )
        .where(eq(tournamentRounds.editionSlug, slug));
      const keyRulesRows = await tx
        .select({
          roundId: tournamentRounds.id,
          revision: refereeRoundKeyRules.revision,
          items: refereeRoundKeyRules.items,
        })
        .from(tournamentRounds)
        .leftJoin(
          refereeRoundKeyRules,
          eq(refereeRoundKeyRules.roundId, tournamentRounds.id),
        )
        .where(eq(tournamentRounds.editionSlug, slug));
      const canManageKeyRules = await hasCapability(
        actor,
        "manage_fixtures",
        slug,
        tx,
      );
      const [storedKeyRulesTemplate] = canManageKeyRules
        ? await tx
            .select({
              revision: refereeKeyRulesTemplates.revision,
              items: refereeKeyRulesTemplates.items,
            })
            .from(refereeKeyRulesTemplates)
            .where(eq(refereeKeyRulesTemplates.editionSlug, slug))
        : [];
      return {
        rounds,
        ...(canManageKeyRules && {
          keyRulesTemplate: storedKeyRulesTemplate ?? {
            revision: 0,
            items: createDefaultRefereeKeyRulesTemplate(),
          },
        }),
        pools: pools.map((pool) => ({
          ...pool,
          plannedSlotCounts: normalizePlannedSlotCounts(pool.plannedSlotCounts),
          ...(canConfigureShowcase
            ? {
                showcaseGrants: grants
                  .filter(({ poolId }) => poolId === pool.id)
                  .map(({ osuId, username }) => ({
                    osuId,
                    username,
                    allowReplays: true,
                  })),
              }
            : {}),
        })),
        ...(canConfigureShowcase
          ? {
              showcaseStreamers: streamers.filter(
                (user) => !participants.has(user.osuId),
              ),
            }
          : {}),
        entries: entries.map(historicalSourceRead),
        ...({
          refereeRules: refereeRules.map(
            ({ roundId, policy, revision, rules, draft, version }) => ({
              roundId,
              ...(canManageKeyRules &&
                draft &&
                !policy && {
                  pending: pendingConfirmation(
                    draft,
                    { id: roundId, version },
                    pools,
                    entries,
                  ),
                }),
              policy,
              revision: revision ?? 0,
              series: rules?.series ?? null,
            }),
          ),
          keyRules: keyRulesRows.map(({ roundId, revision, items }) => {
            const parsed = refereeKeyRuleItemsSchema.safeParse(items);
            return {
              roundId,
              revision: revision ?? 0,
              items: parsed.success ? parsed.data : [],
            };
          }),
        } as {
          refereeRules?: RoundRefereeRule[];
          keyRules?: RoundKeyRules[];
        }),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}
export async function mappoolWorkspace(
  actor: User,
  slug: string,
  { includePlaybackAvailability = false } = {},
): Promise<MappoolWorkspace> {
  const remote = remoteMode();
  if (remote) await assertRemoteSubject(actor.osuId);
  const workspace = remote
    ? await frontendResource<MappoolWorkspace>("mappoolWorkspace", { slug })
    : await databaseMappoolWorkspace(actor, slug, includePlaybackAvailability);
  return {
    ...workspace,
    entries: workspace.entries.toSorted(compareMappoolSlots),
  };
}

export type MappoolWorkspace =
  import("./explicit-read-contracts").ExplicitReadData<"mappoolWorkspace">;

type PublicMappools =
  import("./explicit-read-contracts").ExplicitReadData<"publicMappools">;
const publicPoolIdentity = {
  id: mappools.id,
  name: mappools.name,
  roundName: tournamentRounds.name,
  stage: tournamentStages.kind,
};

export async function publicMappoolPageReferences(slug: string) {
  if (remoteMode()) {
    return publicMappoolReferences(
      await frontendResource<PublicMappools>("publicMappools", { slug }),
    );
  }
  if (!process.env.DATABASE_URL || !(await getPublicEdition(slug))) {
    return publicMappoolReferences([]);
  }
  const pools = await db()
    .select(publicPoolIdentity)
    .from(mappools)
    .innerJoin(tournamentRounds, eq(tournamentRounds.id, mappools.roundId))
    .innerJoin(
      tournamentStages,
      eq(tournamentStages.id, tournamentRounds.stageId),
    )
    .where(and(eq(mappools.editionSlug, slug), isNotNull(mappools.publishedAt)));
  return publicMappoolReferences(pools);
}

async function databasePublicMappools(
  slug: string,
  poolId?: string,
): Promise<PublicMappools> {
  if (!(await getPublicEdition(slug)) || !process.env.DATABASE_URL) return [];
  if (poolId && !z.uuid().safeParse(poolId).success) return [];
  return db().transaction(
    async (tx) => {
      const pools = await tx
        .select({
          ...publicPoolIdentity,
          roundId: mappools.roundId,
          fmMode: editionState.fmMode,
          fmRestrictions: editionState.fmRestrictions,
          showcaseVodUrl: mappoolShowcaseRecordings.vodUrl,
          mappackUrl: mappools.mappackUrl,
          publishedAt: mappools.publishedAt,
          updatedAt: mappools.updatedAt,
          roundPosition: tournamentRounds.position,
          playersPerTeam: sql<number | null>`(${tournamentRounds.scoringRules}->>'playersPerTeam')::int`,
        })
        .from(mappools)
        .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
        .leftJoin(
          mappoolShowcaseRecordings,
          eq(mappoolShowcaseRecordings.poolId, mappools.id),
        )
        .innerJoin(tournamentRounds, eq(tournamentRounds.id, mappools.roundId))
        .innerJoin(
          tournamentStages,
          eq(tournamentStages.id, tournamentRounds.stageId),
        )
        .where(
          and(
            eq(mappools.editionSlug, slug),
            isNotNull(mappools.publishedAt),
            poolId ? eq(mappools.id, poolId) : undefined,
          ),
        )
        .orderBy(
          tournamentStages.kind,
          tournamentRounds.position,
          mappools.name,
        );
      const entries = pools.length
        ? await tx
            .select({
              id: mappoolEntries.id,
              poolId: mappoolEntries.poolId,
              category: mappoolEntries.category,
              position: mappoolEntries.position,
              beatmapId: mappoolEntries.beatmapId,
              downloadMirror: mappoolEntries.downloadMirror,
              metadata: mappoolEntries.metadata,
              source: mappoolEntries.source,
              suggester: mappoolEntrySuggesters.username,
            })
            .from(mappoolEntries)
            .leftJoin(
              mappoolEntrySuggesters,
              eq(mappoolEntrySuggesters.entryId, mappoolEntries.id),
            )
            .where(
              inArray(
                mappoolEntries.poolId,
                pools.map((p) => p.id),
              ),
            )
        : [];
      return pools.map(({ showcaseVodUrl, mappackUrl, ...p }) => ({
        ...p,
        ...(showcaseVodUrl ? { showcaseVodUrl } : {}),
        ...(mappackUrl ? { mappackUrl } : {}),
        entries: entries
          .filter((e) => e.poolId === p.id)
          .map(historicalSourceRead),
      }));
    },
    { isolationLevel: "repeatable read" },
  );
}
/** Published beatmaps keyed by pool; repeated entries collapse to one id. */
export async function publicMappoolBeatmapsByPool(
  slug: string,
): Promise<Map<string, number[]>> {
  const pools = remoteMode()
    ? await frontendResource<PublicMappools>("publicMappools", { slug })
    : await databasePublicMappools(slug);
  return new Map(
    pools.map((pool) => [
      pool.id,
      [...new Set(pool.entries.map((entry) => entry.beatmapId))],
    ]),
  );
}

export async function publicMappools(
  slug: string,
  poolId?: string,
): Promise<PublicMappools> {
  const remote = remoteMode();
  const pools = remote
    ? await frontendResource<PublicMappools>("publicMappools", { slug, poolId })
    : await databasePublicMappools(slug, poolId);
  const saved = await loadSavedDifficulties(
    pools.flatMap((pool) => pool.entries.map((entry) => entry.beatmapId)),
  );
  return pools.map((pool) => ({
    ...pool,
    entries: pool.entries.toSorted(compareMappoolSlots).map((entry) => {
      if (remote && entry.metadata.difficultySnapshot) return entry;
      const snapshot = selectSavedDifficulty(
        saved,
        entry.beatmapId,
        previewConfigurations(
          entry.category,
          entry.metadata.attributes?.configuration,
        ),
        entry.metadata.difficultySnapshot,
        entry.metadata.checksum,
        entry.metadata.mode,
      );
      return snapshot
        ? {
            ...entry,
            metadata: { ...entry.metadata, difficultySnapshot: snapshot },
          }
        : entry;
    }),
  }));
}
