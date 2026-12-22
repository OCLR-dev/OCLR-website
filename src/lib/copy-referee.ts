import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { and, eq, inArray } from "drizzle-orm";
import type { db } from "@/db";
import {
  mappoolEntries,
  mappoolEvents,
  mappools,
  refereeBindingDrafts,
  refereeRoundPolicies,
} from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability } from "./auth/staff";
import { HttpError } from "./http-error";
import { rebindRefereePolicy, type BoundRefereeDraft } from "./referee-binding";
import type { RefereeMap, RefereePolicy } from "./referee-model";

export type { BoundRefereeDraft } from "./referee-binding";
type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
const digest = (value: unknown) =>
  createHash("sha256").update(JSON.stringify(value)).digest("hex");

export async function readBoundDrafts(tx: Tx, actor: User, source: string) {
  await assertCapability(actor, "manage_fixtures", source, tx);
  const pending = await tx
    .select()
    .from(refereeBindingDrafts)
    .where(eq(refereeBindingDrafts.editionSlug, source));
  const drafts = new Map(pending.map((row) => [row.roundId, row.draft]));
  const policies = await tx
    .select()
    .from(refereeRoundPolicies)
    .where(eq(refereeRoundPolicies.editionSlug, source));
  const ids = new Set(
    policies.flatMap(({ policy }) =>
      policy.steps.flatMap((step) => step.entryIds),
    ),
  );
  if (!ids.size) return drafts;
  const slots = await tx
    .select({
      roundId: mappools.roundId,
      pool: mappools.name,
      id: mappoolEntries.id,
      category: mappoolEntries.category,
      position: mappoolEntries.position,
    })
    .from(mappoolEntries)
    .innerJoin(mappools, eq(mappoolEntries.poolId, mappools.id))
    .where(
      and(
        eq(mappools.editionSlug, source),
        inArray(mappoolEntries.id, [...ids]),
      ),
    );
  const byId = new Map(slots.map((slot) => [slot.id, slot]));
  for (const { roundId, policy, revision } of policies) {
    const bindings: BoundRefereeDraft["bindings"] = [];
    const steps = policy.steps.map(({ entryIds, ...rest }, step) => {
      for (const id of entryIds) {
        const slot = byId.get(id);
        const known = slot?.roundId === roundId ? slot : undefined;
        bindings.push({
          step,
          pool: known?.pool ?? null,
          category: known?.category ?? null,
          position: known?.position ?? null,
        });
      }
      return { ...rest, entryIds: [] };
    });
    if (bindings.length)
      drafts.set(roundId, {
        digest: digest([revision, policy]),
        policy: { ...policy, steps },
        bindings,
      });
  }
  return drafts;
}

export async function saveBoundDraft(
  tx: Tx,
  actor: User,
  slug: string,
  roundId: string,
  draft: BoundRefereeDraft,
) {
  await assertCapability(actor, "manage_fixtures", slug, tx);
  await assertOperationalEdition(slug, tx);
  await tx
    .insert(refereeBindingDrafts)
    .values({ editionSlug: slug, roundId, draft });
  await tx.insert(mappoolEvents).values({
    editionSlug: slug,
    actorId: actor.osuId,
    action: "round_referee_draft",
    after: { roundId, draft },
  });
}

/** Confirmation covers the exact set of target slots shown to the round manager. */
export function pendingConfirmation(
  draft: BoundRefereeDraft,
  round: { id: string; version: number },
  pools: { id: string; version: number; roundId: string }[],
  entries: (RefereeMap & { poolId: string })[],
) {
  const targets = pools
    .filter((p) => p.roundId === round.id)
    .map((p) => [p.id, p.version] as const)
    .sort(([a], [b]) => a.localeCompare(b));
  const poolIds = new Set(targets.map(([id]) => id));
  const maps = entries
    .filter((e) => poolIds.has(e.poolId))
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((e) => [e.id, e.beatmapId, e.category, e.position, e.poolId]);
  return {
    ...draft,
    digest: digest([draft, round.id, round.version, targets, maps]),
  };
}

/** Caller holds the edition and round locks. A later validation failure rolls this deletion back. */
export async function confirmBoundDraft(
  tx: Tx,
  slug: string,
  round: { id: string; version: number },
  pools: { id: string; version: number; roundId: string }[],
  entries: (RefereeMap & { poolId: string })[],
  policy: RefereePolicy,
  expectedDraft?: string,
) {
  const where = and(
    eq(refereeBindingDrafts.roundId, round.id),
    eq(refereeBindingDrafts.editionSlug, slug),
  );
  const [pending] = await tx.select().from(refereeBindingDrafts).where(where);
  if (!pending && !expectedDraft) return;
  if (
    !pending ||
    !expectedDraft ||
    pendingConfirmation(pending.draft, round, pools, entries).digest !==
      expectedDraft
  )
    throw new HttpError(
      409,
      "The copied policy or map slots changed. Refresh before confirming.",
    );
  const rebound = rebindRefereePolicy(
    pending.draft,
    entries,
    policy.steps.flatMap((s) => s.entryIds),
  );
  if (!rebound || !isDeepStrictEqual(rebound, policy))
    throw new HttpError(
      400,
      "Choose a compatible map slot for each copied restriction.",
    );
  await tx.delete(refereeBindingDrafts).where(where);
}
