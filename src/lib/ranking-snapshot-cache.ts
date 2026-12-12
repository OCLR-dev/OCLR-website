import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { rankingSnapshots } from "@/db/schema";
import archiveBeatmaps from "@/data/archive-beatmaps.json";
import { archiveContentHash } from "./archive-read-model";
import { FITTED_DIFFICULTY_POLICY } from "./fitted-difficulty";

type Reader = Pick<ReturnType<typeof db>, "execute" | "select">;
export type RankingKind = typeof rankingSnapshots.$inferSelect.kind;
type RankingSources = Record<RankingKind, string>;

// Bump the corresponding version when a projection or its stored shape changes.
const teamPolicy = 7;
const careerPolicy = 1;
const beatmapPolicy = {
  version: 2,
  fittedDifficulty: FITTED_DIFFICULTY_POLICY,
  artwork: archiveContentHash(archiveBeatmaps.maps),
};

/** Fingerprint live inputs in PostgreSQL. Historical inputs and shared score
 * policies are already covered by the performance source hash. */
export async function rankingSnapshotSources(
  reader: Reader,
  performanceHash: string,
): Promise<RankingSources> {
  const {
    rows: [live],
  } = await reader.execute<RankingSources>(sql`
    WITH editions AS (
      SELECT slug FROM edition_state
      WHERE configuration->>'published' = 'true'
        AND jsonb_typeof(configuration->'archive') IS DISTINCT FROM 'object'
    ), public_teams AS (
      SELECT t.id, t.name, t.avatar_key, t.captain_id, t.edition_slug FROM teams t JOIN editions e ON e.slug = t.edition_slug
      JOIN captains c ON c.edition_slug = t.edition_slug AND c.user_id = t.captain_id
      WHERE t.identity_published AND t.roster_published AND c.published
        AND t.finalized_at IS NOT NULL AND t.archived_at IS NULL
    ), public_fixtures AS (
      SELECT f.id, f.home_team_id, f.away_team_id, f.home_source_id, f.away_source_id,
             f.home_source_outcome, f.away_source_outcome, f.scheduled_at, f.status, f.exhibition_sides,
             s.kind, r.id AS round_id, r.name, r.position AS round_position, f.position,
             rev.revision, rev.proposal, imp.external_match_id
      FROM fixtures f JOIN editions e ON e.slug = f.edition_slug
      JOIN tournament_rounds r ON r.id = f.round_id
      JOIN tournament_stages s ON s.id = r.stage_id
      LEFT JOIN match_results mr ON mr.fixture_id = f.id AND mr.published_at IS NOT NULL
      LEFT JOIN result_revisions rev ON rev.fixture_id = f.id AND rev.revision = mr.published_revision
        AND rev.approved_at IS NOT NULL AND rev.approved_by IS NOT NULL
      LEFT JOIN match_imports imp ON imp.id = rev.import_id AND imp.fixture_id = f.id
      WHERE f.published_at IS NOT NULL
    ), public_pools AS (
      SELECT p.id, p.edition_slug, p.name, r.name AS round_name, r.position, s.kind,
             m.id AS entry_id, m.beatmap_id, m.category, m.position AS slot_position,
             m.metadata->'setId' AS set_id, m.metadata->'title' AS title,
              m.metadata->'artist' AS artist,
             m.metadata->'difficulty' AS difficulty, m.metadata->'stars' AS stars
      FROM mappools p JOIN editions e ON e.slug = p.edition_slug
      JOIN tournament_rounds r ON r.id = p.round_id
      JOIN tournament_stages s ON s.id = r.stage_id
      JOIN mappool_entries m ON m.pool_id = p.id
      WHERE p.published_at IS NOT NULL
    )
    SELECT encode(sha256(convert_to(jsonb_build_array(
      (SELECT jsonb_agg(t.id ORDER BY t.id) FROM public_teams t),
      (SELECT jsonb_agg(jsonb_build_array(m.team_id, m.user_id) ORDER BY m.team_id, m.user_id)
       FROM memberships m JOIN public_teams t ON t.id = m.team_id WHERE m.left_at IS NULL),
      (SELECT jsonb_agg(to_jsonb(f) ORDER BY f.id) FROM public_fixtures f)
    )::text, 'UTF8')), 'hex') AS career,
    encode(sha256(convert_to(jsonb_build_array(
      (SELECT jsonb_agg(jsonb_build_array(to_jsonb(t), u.username) ORDER BY t.id)
       FROM public_teams t JOIN users u ON u.osu_id = t.captain_id),
      (SELECT jsonb_agg(jsonb_build_array(m.team_id, m.user_id, u.username, m.left_at)
         ORDER BY m.team_id, m.user_id, m.left_at)
       FROM memberships m JOIN public_teams t ON t.id = m.team_id JOIN users u ON u.osu_id = m.user_id),
      (SELECT jsonb_agg(jsonb_build_array(d.id, d.published_revision, d.version = d.published_revision,
         d.public_snapshot->'picks', d.public_snapshot->'rosters',
         (SELECT jsonb_agg(slot.team_id ORDER BY slot.position) FROM draft_turn_slots slot WHERE slot.session_id = d.id))
         ORDER BY d.id) FROM draft_sessions d JOIN editions e ON e.slug = d.edition_slug WHERE d.public_snapshot IS NOT NULL),
      (SELECT jsonb_agg(t.id ORDER BY t.id) FROM teams t JOIN editions e ON e.slug = t.edition_slug
       JOIN captains c ON c.edition_slug = t.edition_slug AND c.user_id = t.captain_id
       WHERE t.identity_published AND c.published AND t.archived_at IS NULL),
      (SELECT jsonb_agg(jsonb_build_array(r.edition_slug, r.user_id) ORDER BY r.edition_slug, r.user_id)
       FROM registrations r JOIN editions e ON e.slug = r.edition_slug WHERE r.status = 'accepted'),
      (SELECT jsonb_agg(jsonb_build_array(c.fixture_id, c.external_game_id) ORDER BY c.fixture_id, c.external_game_id)
       FROM result_game_claims c JOIN public_fixtures f ON f.id = c.fixture_id WHERE f.revision IS NOT NULL)
    )::text, 'UTF8')), 'hex') AS team,
    encode(sha256(convert_to(coalesce(
      (SELECT jsonb_agg(to_jsonb(p) ORDER BY p.id, p.entry_id) FROM public_pools p), '[]'
    )::text, 'UTF8')), 'hex') AS beatmap
  `);
  return {
    team: archiveContentHash([
      teamPolicy,
      performanceHash,
      live.career,
      live.team,
    ]),
    career: archiveContentHash([careerPolicy, performanceHash, live.career]),
    beatmap: archiveContentHash([beatmapPolicy, performanceHash, live.beatmap]),
  };
}

export async function matchingRankingSnapshot(
  reader: Reader,
  kind: RankingKind,
  sourceHash: string,
) {
  const [snapshot] = await reader
    .select({
      result: rankingSnapshots.result,
      calculatedAt: rankingSnapshots.calculatedAt,
    })
    .from(rankingSnapshots)
    .where(
      and(
        eq(rankingSnapshots.kind, kind),
        eq(rankingSnapshots.sourceHash, sourceHash),
      ),
    )
    .orderBy(desc(rankingSnapshots.calculatedAt), desc(rankingSnapshots.id))
    .limit(1);
  return snapshot;
}

export async function hasRankingSnapshot(
  reader: Reader,
  kind: RankingKind,
  sourceHash: string,
) {
  const [snapshot] = await reader
    .select({ id: rankingSnapshots.id })
    .from(rankingSnapshots)
    .where(
      and(
        eq(rankingSnapshots.kind, kind),
        eq(rankingSnapshots.sourceHash, sourceHash),
      ),
    )
    .limit(1);
  return Boolean(snapshot);
}
