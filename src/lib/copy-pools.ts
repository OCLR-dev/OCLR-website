import { eq } from "drizzle-orm";
import type { db } from "@/db";
import { mappoolEvents, mappools } from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import {
  normalizePlannedSlotCounts,
  type PlannedSlotCounts,
} from "./mappool-model";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
export type PoolTemplate = {
  name: string;
  referenceSr: number | null;
  plannedSlotCounts: PlannedSlotCounts;
};

/** Keep source IDs inside this transaction. Only the three planning fields enter the preview. */
export async function readPoolTemplates(tx: Tx, actor: User, source: string) {
  await assertCapability(actor, "manage_mappools", source, tx);
  const rows = await tx
    .select({
      roundId: mappools.roundId,
      name: mappools.name,
      referenceSr: mappools.referenceSr,
      plannedSlotCounts: mappools.plannedSlotCounts,
    })
    .from(mappools)
    .where(eq(mappools.editionSlug, source))
    .orderBy(mappools.roundId, mappools.name);
  const templates = new Map<string, PoolTemplate[]>();
  for (const { roundId, name, referenceSr, plannedSlotCounts } of rows) {
    const pools = templates.get(roundId) ?? [];
    pools.push({
      name,
      referenceSr,
      plannedSlotCounts: normalizePlannedSlotCounts(plannedSlotCounts),
    });
    templates.set(roundId, pools);
  }
  return templates;
}

/** Called with the newly inserted round and the server's rechecked copy preview. */
export async function savePoolTemplates(
  tx: Tx,
  actor: User,
  slug: string,
  roundId: string,
  templates: PoolTemplate[],
) {
  if (!templates.length) return;
  await assertCapability(actor, "manage_mappools", slug, tx);
  await assertOperationalEdition(slug, tx);
  const pools = await tx
    .insert(mappools)
    .values(
      templates.map(({ name, referenceSr, plannedSlotCounts }) => ({
        editionSlug: slug,
        roundId,
        name,
        referenceSr,
        plannedSlotCounts,
      })),
    )
    .returning();
  await tx.insert(mappoolEvents).values(
    pools.map((pool) => ({
      editionSlug: slug,
      poolId: pool.id,
      actorId: actor.osuId,
      action: "pool_create",
      after: pool,
    })),
  );
}
