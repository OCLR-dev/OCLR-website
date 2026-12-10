import { db } from "@/db";
import { historicalStatistics } from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import { readHistoricalStatistics } from "./archive-relations";
import { supportsArchiveStatistics } from "./archive-statistics-model";
import { HttpError } from "./http-error";
import { matchSourceProvenanceSchema, matchSourceSchema } from "./match-model";
import {
  normalizeStatisticsReview,
  parseStatisticsSnapshot,
  statisticsSnapshotSchema,
} from "./statistics-snapshot";
import { readTournament } from "./tournament-reads";

type Reader = Pick<ReturnType<typeof db>, "select">;

export async function readStatisticsEdition(
  slug: string,
  reader: Reader = db(),
  publicOnly = false,
) {
  const t = await readTournament(slug, reader, publicOnly);
  if (!supportsArchiveStatistics(slug) || !t?.edition.archive)
    throw new HttpError(404, "Historical statistics are unavailable.");
  return {
    archive: t.edition.archive,
    ezScoreMultiplier: t.edition.ezScoreMultiplier ?? 1,
  };
}
export async function readStatisticsSources(
  slug: string,
  reader: Reader = db(),
  fixtureId?: string,
) {
  const rows = await readHistoricalStatistics(slug, reader, fixtureId);
  return rows.map((r) => ({
    ...r,
    draft: parseStatisticsSnapshot(r.draft),
    published: r.published ? parseStatisticsSnapshot(r.published) : null,
  }));
}

const statisticsReviewSummarySchema = z.object({
  ...statisticsSnapshotSchema.shape,
  source: z.object({
    fetchedAt: matchSourceSchema.shape.fetchedAt,
    fingerprint: matchSourceSchema.shape.fingerprint,
    provenance: matchSourceProvenanceSchema
      .pick({ kind: true, title: true, coveredMpIds: true })
      .nullable(),
  }),
  legacyGameIds: z.array(statisticsSnapshotSchema.shape.included.element),
});

function statisticsReviewSummary(column: AnyPgColumn) {
  return sql`CASE WHEN ${column} IS NOT NULL THEN
    (${column} - 'source') || jsonb_build_object(
      'source', jsonb_build_object(
        'fetchedAt', ${column}#>'{source,fetchedAt}',
        'fingerprint', ${column}#>'{source,fingerprint}',
        'provenance', CASE WHEN ${column}->'source' ? 'provenance' THEN
          jsonb_build_object(
            'kind', ${column}#>'{source,provenance,kind}',
            'title', ${column}#>'{source,provenance,title}',
            'coveredMpIds', ${column}#>'{source,provenance,coveredMpIds}'
          ) END
      ),
      'legacyGameIds', CASE WHEN ${column} ? 'excludedGames' THEN '[]'::jsonb
        ELSE jsonb_path_query_array(${column}, '$.source.games[*].id') END
    ) END`;
}

function parseReviewSummary(input: unknown) {
  const { legacyGameIds, ...snapshot } =
    statisticsReviewSummarySchema.parse(input);
  return normalizeStatisticsReview(snapshot, () => legacyGameIds);
}

/** Read review differences and source labels without transferring matches or scores. */
export async function readStatisticsReviewSummaries(slug: string) {
  const rows = await db()
    .select({
      mpId: historicalStatistics.mpId,
      fixtureId: historicalStatistics.fixtureId,
      version: historicalStatistics.version,
      publishedAt: historicalStatistics.publishedAt,
      draft: statisticsReviewSummary(historicalStatistics.draft),
      published: statisticsReviewSummary(historicalStatistics.published),
    })
    .from(historicalStatistics)
    .where(eq(historicalStatistics.editionSlug, slug));
  return rows.map((row) => ({
    ...row,
    draft: parseReviewSummary(row.draft),
    published:
      row.published === null ? null : parseReviewSummary(row.published),
  }));
}
