import { resultAuditEvents } from "@/db/schema";
import type { db } from "@/db";
import { and, eq, inArray, sql } from "drizzle-orm";
import { supplementalMatchScoreSchema } from "./match-model";

// Only the transaction that produced this result version can supply its draft.
// A submission consumes the draft by advancing the version without copying it.
export async function readScoreDraft(
  tx: Pick<ReturnType<typeof db>, "select">,
  fixtureId: string,
  state: {
    version: number;
    latestImportId: string | null;
    state: string;
    publishedRevision: number | null;
  } | null,
) {
  if (
    !state?.latestImportId ||
    state.state !== "draft" ||
    state.publishedRevision !== null
  )
    return [];
  const [event] = await tx
    .select({
      scores: sql<unknown>`${resultAuditEvents.detail}->'draftScores'`,
    })
    .from(resultAuditEvents)
    .where(
      and(
        eq(resultAuditEvents.fixtureId, fixtureId),
        inArray(resultAuditEvents.action, [
          "result_add_draft_score",
          "result_remove_draft_score",
          "source_imported",
        ]),
        sql`${resultAuditEvents.detail} #>> '{after,version}' = ${String(state.version)}`,
        sql`${resultAuditEvents.detail} #>> '{after,latestImportId}' = ${state.latestImportId}`,
      ),
    )
    .limit(1);
  return supplementalMatchScoreSchema
    .array()
    .max(3000)
    .parse(event?.scores ?? []);
}
