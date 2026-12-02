import { and, desc, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { dominanceSnapshots } from "@/db/schema";
import { archiveContentHash } from "./archive-read-model";
import { leaderboardSource } from "./player-leaderboard-cache";
import { rankingSnapshotSources } from "./ranking-snapshot-cache";
import { dominanceSnapshot } from "./player-dominance-snapshot";

// Bump when dominance/relationship/pp selection rules or the saved shape change.
export const DOMINANCE_PROJECTOR = 1;
type Reader = Pick<
  ReturnType<typeof db>,
  "select" | "selectDistinct" | "execute"
>;

/** Reuse the rankings' publication/source manifest. Extra inputs cover directory
 * acceptance, current names and pp tie-breaks. Only hashes leave PostgreSQL;
 * neither MP JSONB nor complete provider/BP payloads enter the web process. */
export async function dominanceSource(reader: Reader): Promise<string | null> {
  const performance = await leaderboardSource(reader);
  if (!performance.sourceHash) return null;
  const rankings = await rankingSnapshotSources(reader, performance.sourceHash);
  const {
    rows: [row],
  } = await reader.execute<{ hash: string }>(sql`
    WITH live_sources AS (
      SELECT DISTINCT imp.id, imp.fingerprint
      FROM edition_state e
      JOIN fixtures f ON f.edition_slug = e.slug AND f.published_at IS NOT NULL
      JOIN match_results mr ON mr.fixture_id = f.id AND mr.published_at IS NOT NULL
      JOIN result_revisions rev ON rev.fixture_id = f.id AND rev.revision = mr.published_revision
        AND rev.approved_at IS NOT NULL AND rev.approved_by IS NOT NULL
      JOIN match_imports imp ON imp.id = rev.import_id AND imp.fixture_id = f.id
      WHERE e.configuration->>'published' = 'true'
        AND jsonb_typeof(e.configuration->'archive') IS DISTINCT FROM 'object'
    )
    SELECT encode(sha256(convert_to(jsonb_build_array(
      (SELECT jsonb_agg(jsonb_build_array(osu_id, username) ORDER BY osu_id) FROM users),
      (SELECT jsonb_agg(jsonb_build_array(edition_slug, user_id, status) ORDER BY edition_slug, user_id) FROM registrations),
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.team_id, c.user_id) FROM team_coaches c),
      (SELECT jsonb_agg(to_jsonb(c) ORDER BY c.edition_slug, c.user_id) FROM captains c),
      (SELECT string_agg(md5(to_jsonb(n)::text), '' ORDER BY md5(to_jsonb(n)::text))
       FROM player_names n WHERE n.source = 'osu_current' AND n.published),
      (SELECT string_agg(md5(jsonb_build_array(osu_id, profile, error_status)::text), '' ORDER BY osu_id)
       FROM user_profile_cache WHERE mode = 'osu'),
      (SELECT string_agg(md5(jsonb_build_array(osu_id, scores, derived_pp)::text), '' ORDER BY osu_id)
       FROM player_best_score_cache),
      (SELECT jsonb_agg(to_jsonb(s) ORDER BY s.id) FROM live_sources s),
      (SELECT string_agg(md5(jsonb_build_array(g.import_id, g.external_game_id, g.data)::text), ''
                         ORDER BY g.import_id, g.external_game_id)
       FROM match_games g JOIN live_sources s ON s.id = g.import_id),
      (SELECT string_agg(md5(jsonb_build_array(c.edition_slug, c.external_game_id, c.fixture_id)::text), ''
                         ORDER BY c.edition_slug, c.external_game_id)
       FROM result_game_claims c JOIN edition_state e ON e.slug = c.edition_slug
       WHERE e.configuration->>'published' = 'true'
         AND jsonb_typeof(e.configuration->'archive') IS DISTINCT FROM 'object')
    )::text, 'UTF8')), 'hex') AS hash
  `);
  return archiveContentHash([DOMINANCE_PROJECTOR, rankings.career, row.hash]);
}

export async function matchingDominanceSnapshot(
  reader: Reader,
  sourceHash: string,
  scope: string,
) {
  const [snapshot] = await reader
    .select({
      result: dominanceSnapshots.result,
      calculatedAt: dominanceSnapshots.calculatedAt,
    })
    .from(dominanceSnapshots)
    .where(
      and(
        eq(dominanceSnapshots.sourceHash, sourceHash),
        eq(dominanceSnapshots.scope, scope),
      ),
    )
    .orderBy(desc(dominanceSnapshots.calculatedAt), desc(dominanceSnapshots.id))
    .limit(1);
  return snapshot;
}

/** Newest usable graph for this scope, regardless of source freshness. Empty or
 * malformed newer versions must not hide an older populated snapshot. */
export async function latestPopulatedDominanceSnapshot(
  reader: Reader,
  scope: string,
) {
  for (let offset = 0; ; offset++) {
    const [saved] = await reader
      .select({ result: dominanceSnapshots.result })
      .from(dominanceSnapshots)
      .where(
        and(
          eq(dominanceSnapshots.scope, scope),
          sql`${dominanceSnapshots.result}->'nodes'->0 IS NOT NULL`,
        ),
      )
      .orderBy(
        desc(dominanceSnapshots.calculatedAt),
        desc(dominanceSnapshots.id),
      )
      .limit(1)
      .offset(offset);
    if (!saved) return null;
    const parsed = dominanceSnapshot.safeParse(saved.result);
    if (parsed.success && parsed.data.nodes.length) return parsed.data;
  }
}

/** Check presence without transferring saved graphs to a worker. */
export async function dominanceSnapshotScopes(
  reader: Reader,
  sourceHash: string,
) {
  const rows = await reader
    .selectDistinct({ scope: dominanceSnapshots.scope })
    .from(dominanceSnapshots)
    .where(eq(dominanceSnapshots.sourceHash, sourceHash));
  return new Set(rows.map((row) => row.scope));
}
