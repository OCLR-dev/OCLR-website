import { alias } from "drizzle-orm/pg-core";
import { archiveReadIdentity, readArchiveSummary } from "./archive-relations";
import {
  archivePlayColumns,
  archivePlayFromColumns,
} from "./archive-play-columns";
import { supportsArchiveStatistics } from "./archive-statistics-model";
import { STATISTICS_SCORE_POLICY } from "./statistics-score";
import {
  and,
  desc,
  eq,
  inArray,
  or,
  gte,
  getTableColumns,
  sql,
} from "drizzle-orm";
import type { Reader } from "./archive-relation-storage";
import {
  archiveReadVersions,
  historicalStatistics,
  historicalStatisticsSources,
  archiveReadPlays,
} from "@/db/schema";
import {
  ARCHIVE_PROJECTOR_VERSION,
  archiveContentHash,
} from "./archive-read-model";
import { remoteMode } from "./data-source";

/** Anonymous score facts guarded by publication and the matching source manifest. */
export async function relationalPublicPlays(
  slug: string,
  reader: Reader,
  filters: {
    fixtureId?: string;
    osuId?: number;
    teamId?: string;
    stage?: string;
    beatmapId?: number;
  } = {},
) {
  const version = await currentPublicStatisticsVersion(slug, reader);
  if (!version) return undefined;
  const result = await reader
    .select(archivePlayColumns)
    .from(archiveReadPlays)
    .where(
      and(
        eq(archiveReadPlays.generationId, version.id),
        filters.fixtureId
          ? eq(archiveReadPlays.fixtureId, filters.fixtureId)
          : undefined,
        filters.osuId === undefined
          ? undefined
          : eq(archiveReadPlays.osuId, filters.osuId),
        filters.teamId
          ? eq(archiveReadPlays.teamId, filters.teamId)
          : undefined,
        filters.stage ? eq(archiveReadPlays.stage, filters.stage) : undefined,
        filters.beatmapId === undefined
          ? undefined
          : eq(archiveReadPlays.beatmapId, filters.beatmapId),
      ),
    )
    .orderBy(archiveReadPlays.position);
  try {
    return result.map(archivePlayFromColumns);
  } catch {
    return undefined;
  }
}

/** A missing sidecar row disables the shortcut; it never hides a source. */
export async function statisticsManifestHash(reader: Reader, slug: string) {
  const sources = await reader
    .select({
      mpId: historicalStatistics.mpId,
      sourceHash: historicalStatisticsSources.sourceHash,
    })
    .from(historicalStatistics)
    .leftJoin(
      historicalStatisticsSources,
      and(
        eq(
          historicalStatisticsSources.editionSlug,
          historicalStatistics.editionSlug,
        ),
        eq(historicalStatisticsSources.mpId, historicalStatistics.mpId),
      ),
    )
    .where(eq(historicalStatistics.editionSlug, slug))
    .orderBy(historicalStatistics.mpId);
  return sources.some((s) => s.sourceHash === null)
    ? null
    : archiveContentHash(sources);
}
export async function currentPublicStatisticsVersion(
  slug: string,
  reader: Reader,
) {
  if (remoteMode() || process.env.OCLR_ARCHIVE_READ_MODEL === "jsonb")
    return undefined;
  const state = await archiveReadIdentity(reader, slug);
  if (state?.published !== true || !supportsArchiveStatistics(slug))
    return undefined;
  const {
    header: _header,
    publicStatistics: _summary,
    ...fields
  } = getTableColumns(archiveReadVersions);
  void _header;
  void _summary;
  const [version] = await reader
    .select({
      ...fields,
      actualPlayCount: sql<number>`(SELECT count(*)::integer FROM ${archiveReadPlays} WHERE ${archiveReadPlays.generationId}=${archiveReadVersions.id})`,
    })
    .from(archiveReadVersions)
    .where(
      and(
        eq(archiveReadVersions.editionSlug, slug),
        eq(
          archiveReadVersions.configurationVersion,
          state.configurationVersion,
        ),
        eq(archiveReadVersions.archiveHash, state.archiveHash),
        eq(archiveReadVersions.projectorVersion, ARCHIVE_PROJECTOR_VERSION),
      ),
    )
    .orderBy(desc(archiveReadVersions.createdAt), desc(archiveReadVersions.id))
    .limit(1);
  if (
    !version ||
    !version.publicSummaryDocumentId ||
    version.publicPlayCount !== version.actualPlayCount ||
    !version.statisticsManifestHash ||
    version.statisticsScorePolicy !== STATISTICS_SCORE_POLICY ||
    version.ezScoreMultiplier !== state.ezScoreMultiplier ||
    version.statisticsManifestHash !==
      (await statisticsManifestHash(reader, slug))
  )
    return undefined;
  return version;
}

/** Already validated summary and facts: no MP source JSONB is read on this path. */
export async function relationalPublicStatistics(slug: string, reader: Reader) {
  const version = await currentPublicStatisticsVersion(slug, reader);
  if (!version?.publicSummaryDocumentId) return undefined;
  const summary = await readArchiveSummary(
    reader,
    slug,
    version.publicSummaryDocumentId,
    version.id,
  );
  if (!summary) return undefined;
  const facts = await reader
    .select(archivePlayColumns)
    .from(archiveReadPlays)
    .where(eq(archiveReadPlays.generationId, version.id))
    .orderBy(archiveReadPlays.position);
  try {
    return { summary, plays: facts.map(archivePlayFromColumns) };
  } catch {
    return undefined;
  }
}

/** Keep entire games, including opponents and bench games for the player's teams. */
export async function relationalPlayerArchivePlays(
  slug: string,
  reader: Reader,
  osuId: number,
  rosterTeams: string[],
  minimumScore: number,
) {
  const version = await currentPublicStatisticsVersion(slug, reader);
  if (!version) return undefined;
  const scope = alias(archiveReadPlays, "player_game_scope"),
    own = alias(archiveReadPlays, "player_team_scope");
  const observedTeams = reader
    .select({ teamId: own.teamId })
    .from(own)
    .where(
      and(
        eq(own.generationId, version.id),
        eq(own.osuId, osuId),
        gte(own.rawScore, minimumScore),
      ),
    );
  const games = reader
    .select({ gameId: scope.gameId })
    .from(scope)
    .where(
      and(
        eq(scope.generationId, version.id),
        or(
          eq(scope.osuId, osuId),
          inArray(scope.teamId, rosterTeams),
          inArray(scope.teamId, observedTeams),
        ),
      ),
    );
  const facts = await reader
    .select(archivePlayColumns)
    .from(archiveReadPlays)
    .where(
      and(
        eq(archiveReadPlays.generationId, version.id),
        inArray(archiveReadPlays.gameId, games),
      ),
    )
    .orderBy(archiveReadPlays.position);
  try {
    return facts.map(archivePlayFromColumns);
  } catch {
    return undefined;
  }
}
