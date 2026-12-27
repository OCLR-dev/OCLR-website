import { matchImports, resultAuditEvents, resultRevisions } from "@/db/schema";
import { and, desc, eq, isNotNull, lte, sql } from "drizzle-orm";
import type { ReviewedResult } from "./match-model";
import type { RatingReader } from "./approved-rating-games";

/** Resolve evidence for this published revision without following later imports. */
export function publishedMpEvidence(tx: RatingReader) {
  const submission = tx
    .select({
      id: sql<string>`${resultAuditEvents.detail} #>> '{after,latestImportId}'`,
    })
    .from(resultAuditEvents)
    .where(
      and(
        eq(resultAuditEvents.fixtureId, resultRevisions.fixtureId),
        eq(resultAuditEvents.action, "result_submit_referee"),
        sql`${resultAuditEvents.detail}->>'revision' = ${resultRevisions.revision}::text`,
      ),
    )
    .limit(1);
  // Stopping automatic scoring keeps the bound room and its saved games.
  const binding = tx
    .select({
      id: sql<number>`(${resultAuditEvents.detail}->>'matchId')::bigint`,
    })
    .from(resultAuditEvents)
    .where(
      and(
        eq(resultAuditEvents.fixtureId, resultRevisions.fixtureId),
        eq(resultAuditEvents.action, "referee_mp_bound"),
        lte(resultAuditEvents.createdAt, resultRevisions.createdAt),
      ),
    )
    .orderBy(desc(resultAuditEvents.createdAt), desc(resultAuditEvents.id))
    .limit(1);
  const room = sql`case when ${resultRevisions.proposal} ? 'referee' then (${binding}) end`;
  const snapshot = tx
    .select({ id: matchImports.id })
    .from(matchImports)
    .where(
      and(
        eq(matchImports.fixtureId, resultRevisions.fixtureId),
        eq(matchImports.externalMatchId, room),
        lte(matchImports.createdAt, resultRevisions.createdAt),
      ),
    )
    .orderBy(desc(matchImports.createdAt), desc(matchImports.id))
    .limit(1);
  return {
    importId: sql`coalesce(${resultRevisions.importId},
      (${resultRevisions.proposal} #>> '{scoreSupplement,sourceImportId}')::uuid, case when ${resultRevisions.proposal} ? 'referee'
      then coalesce((${submission})::uuid, (${snapshot})) end)`,
    roomId: sql<
      number | null
    >`coalesce(${matchImports.externalMatchId}, ${room})`.mapWith(Number),
  };
}

export async function approvedResultMpSource(
  tx: RatingReader,
  fixtureId: string,
  revision: number,
) {
  const [source] = await tx
    .select({
      id: matchImports.id,
      source: matchImports.source,
      fingerprint: matchImports.fingerprint,
    })
    .from(resultRevisions)
    .innerJoin(
      matchImports,
      and(
        eq(matchImports.id, publishedMpEvidence(tx).importId),
        eq(matchImports.fixtureId, resultRevisions.fixtureId),
      ),
    )
    .where(
      and(
        eq(resultRevisions.fixtureId, fixtureId),
        eq(resultRevisions.revision, revision),
        isNotNull(resultRevisions.approvedAt),
        isNotNull(resultRevisions.approvedBy),
      ),
    );
  return source;
}

// Slot annotations are scoped to the published revision. Keep both the
// approved proposal and the imported MP evidence intact.
export async function withSupplementSlots(
  tx: RatingReader,
  fixtureId: string,
  revision: number,
  proposal: ReviewedResult,
): Promise<ReviewedResult> {
  const supplement = proposal.scoreSupplement;
  if (!supplement?.scores.some((s) => s.slot === null)) return proposal;
  const rows = await tx
    .select({ detail: resultAuditEvents.detail })
    .from(resultAuditEvents)
    .where(
      and(
        eq(resultAuditEvents.fixtureId, fixtureId),
        eq(resultAuditEvents.action, "result_fill_supplement_slot"),
        sql`${resultAuditEvents.detail}->>'revision' = ${String(revision)}`,
      ),
    );
  if (!rows.length) return proposal;
  const scores = supplement.scores.map((score) => {
    if (score.slot !== null) return score;
    const slot = rows.find(
      ({ detail }) =>
        detail.gameId === score.gameId && detail.osuId === score.osuId,
    )?.detail.slot;
    return typeof slot === "number" &&
      Number.isInteger(slot) &&
      slot >= 0 &&
      slot < 16
      ? { ...score, slot }
      : score;
  });
  return { ...proposal, scoreSupplement: { ...supplement, scores } };
}
