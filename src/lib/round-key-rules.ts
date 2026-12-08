import { isDeepStrictEqual } from "node:util";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import {
  editionState,
  mappoolEvents,
  refereeKeyRulesTemplates,
  refereeRoundKeyRules,
  tournamentRounds,
} from "@/db/schema";
import { assertOperationalEdition } from "./archive-guard";
import type { User } from "./auth/sessions";
import { assertCapability, assertUserWriteChannel } from "./auth/staff";
import {
  organizerKeyRulesTemplateWrite,
  roundKeyRulesWrite,
  type RoundKeyRulesReceipt,
} from "./fixture-write-contracts";
import { HttpError } from "./http-error";
import type {
  RefereeKeyRuleItem,
  RefereeKeyRulesTemplate,
} from "./referee-key-rules-model";

export type { RoundKeyRules } from "./staff-workspace-read-contracts";

type Transaction = Parameters<
  Parameters<ReturnType<typeof db>["transaction"]>[0]
>[0];

async function lockEditionForKeyRules(tx: Transaction, slug: string) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(17301)`);
  await tx
    .select({ slug: editionState.slug })
    .from(editionState)
    .where(eq(editionState.slug, slug))
    .for("update");
}

/** Caller holds the referee advisory lock, then the edition lock. */
export async function persistRoundKeyRules(
  tx: Transaction,
  actor: User,
  slug: string,
  roundId: string,
  expectedRevision: number,
  items: RefereeKeyRuleItem[],
): Promise<RoundKeyRulesReceipt> {
  await assertCapability(actor, "manage_fixtures", slug, tx);
  await assertOperationalEdition(slug, tx);
  const [round] = await tx
    .select({ id: tournamentRounds.id })
    .from(tournamentRounds)
    .where(
      and(
        eq(tournamentRounds.id, roundId),
        eq(tournamentRounds.editionSlug, slug),
      ),
    )
    .for("update");
  if (!round) throw new HttpError(404, "Round not found.");
  const [before] = await tx
    .select()
    .from(refereeRoundKeyRules)
    .where(eq(refereeRoundKeyRules.roundId, roundId));
  if ((before?.revision ?? 0) !== expectedRevision)
    throw new HttpError(
      409,
      "The round key rules changed. Refresh before saving.",
    );
  if (before && isDeepStrictEqual(before.items, items))
    return { revision: before.revision, items: before.items };
  const revision = expectedRevision + 1;
  await tx
    .insert(refereeRoundKeyRules)
    .values({
      roundId,
      editionSlug: slug,
      revision,
      items,
      updatedBy: actor.osuId,
    })
    .onConflictDoUpdate({
      target: refereeRoundKeyRules.roundId,
      set: {
        revision,
        items,
        updatedBy: actor.osuId,
        updatedAt: new Date(),
      },
    });
  await tx.insert(mappoolEvents).values({
    editionSlug: slug,
    actorId: actor.osuId,
    action: "round_key_rules",
    before: before ?? null,
    after: { roundId, revision, items },
  });
  return { revision, items };
}

export async function saveRoundKeyRules(
  actor: User,
  slug: string,
  roundId: string,
  input: unknown,
): Promise<RoundKeyRulesReceipt> {
  await assertCapability(actor, "manage_fixtures", slug);
  const command = roundKeyRulesWrite.request.safeParse(input);
  if (!command.success || !z.uuid().safeParse(roundId).success)
    throw new HttpError(
      400,
      "Review the key rule titles, descriptions and order.",
    );
  return db().transaction(async (tx) => {
    await lockEditionForKeyRules(tx, slug);
    return persistRoundKeyRules(
      tx,
      actor,
      slug,
      roundId,
      command.data.expectedRevision,
      command.data.items,
    );
  });
}

export async function saveOrganizerKeyRulesTemplate(
  actor: User,
  slug: string,
  input: unknown,
): Promise<RefereeKeyRulesTemplate> {
  assertUserWriteChannel();
  await assertCapability(actor, "manage_fixtures", slug);
  const command = organizerKeyRulesTemplateWrite.request.safeParse(input);
  if (!command.success)
    throw new HttpError(
      400,
      "Confirm the organizer template update and review the rule items.",
    );
  const { expectedRevision, items } = command.data;
  return db().transaction(async (tx) => {
    await lockEditionForKeyRules(tx, slug);
    await assertCapability(actor, "manage_fixtures", slug, tx);
    await assertOperationalEdition(slug, tx);
    const [before] = await tx
      .select({
        revision: refereeKeyRulesTemplates.revision,
        items: refereeKeyRulesTemplates.items,
      })
      .from(refereeKeyRulesTemplates)
      .where(eq(refereeKeyRulesTemplates.editionSlug, slug));
    if ((before?.revision ?? 0) !== expectedRevision)
      throw new HttpError(
        409,
        "The organizer template changed. Refresh before saving.",
      );
    if (before && isDeepStrictEqual(before.items, items)) return before;

    const saved = { revision: expectedRevision + 1, items };
    await tx
      .insert(refereeKeyRulesTemplates)
      .values({ editionSlug: slug, ...saved })
      .onConflictDoUpdate({
        target: refereeKeyRulesTemplates.editionSlug,
        set: saved,
      });
    await tx.insert(mappoolEvents).values({
      editionSlug: slug,
      actorId: actor.osuId,
      action: "key_rules_template",
      before: before ?? null,
      after: saved,
    });
    return saved;
  });
}
