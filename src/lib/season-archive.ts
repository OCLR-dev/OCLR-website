import { and, eq, isNotNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db, readOnlyData } from "@/db";
import {
  editionState,
  editionRevisions,
  fixtures,
  matchResults,
  registrations,
  scheduleRequests,
  users,
  mappools,
  mappoolEntries,
  draftSessions,
} from "@/db/schema";
import { archiveContentHash } from "./archive-read-model";
import { publicSeasonPerformance } from "./public-season-performance";
import { publicAwards } from "./award-reads";
import { draftBoardTiers } from "./award-tiers";
import { releasedDraftData } from "./draft-reads";
import { publicCompetition } from "./public-competition";
import { publishedTeams } from "./team-reads";
import { readTournament } from "./tournament-reads";

export class ArchiveStop extends Error {}

/**
 * Each digest covers the ordered, released rows of one section. Preserve the
 * native relational keys as the archive keys. Never serialize private evidence
 * (including raw MP payloads, registration answers or unpublished rosters).
 */
export async function seasonArchivePreview(slug: string, revision: number) {
  return readOnlyData(async () => {
    const reader = db();
    const source = await readTournament(slug, reader, true);
    if (!source || source.edition.archive || source.revision !== revision)
      throw new ArchiveStop(
        "Expected a published operational season at the specified revision.",
      );
    const [state] = await reader
      .select({
        matchesRevision: sql<boolean>`${editionState.configuration} = ${editionRevisions.configuration}`,
        setup: editionState.setupVersion,
        fmMode: editionState.fmMode,
        restrictions: editionState.fmRestrictions,
        draftRelease: draftSessions.publishedRevision,
        hasDraft: sql<boolean>`${draftSessions.publicSnapshot} IS NOT NULL`,
      })
      .from(editionState)
      .innerJoin(
        editionRevisions,
        and(
          eq(editionRevisions.editionSlug, editionState.slug),
          eq(editionRevisions.version, editionState.configurationVersion),
        ),
      )
      .leftJoin(draftSessions, eq(draftSessions.editionSlug, editionState.slug))
      .where(eq(editionState.slug, slug));
    if (!state?.matchesRevision)
      throw new ArchiveStop("Saved configuration and revision do not match.");
    const issues: string[] = [];
    if (source.edition.status !== "completed")
      issues.push("Season is not complete.");

    // An edition update expires open schedule requests. Refuse inconsistent
    // completed seasons rather than changing that evidence during a transition.
    const [openRequest] = await reader
      .select({ id: scheduleRequests.id })
      .from(scheduleRequests)
      .where(
        and(
          eq(scheduleRequests.editionSlug, slug),
          sql`${scheduleRequests.status} IN ('waiting', 'pending')`,
        ),
      )
      .limit(1);
    if (openRequest) issues.push("A scheduling request still needs review.");

    const people = await reader
      .select({ osuId: registrations.userId })
      .from(registrations)
      .innerJoin(users, eq(users.osuId, registrations.userId))
      .where(
        and(
          eq(registrations.editionSlug, slug),
          eq(registrations.status, "accepted"),
        ),
      )
      .orderBy(registrations.userId);
    const ids = new Set(people.map((p) => p.osuId));
    const teams = (await publishedTeams(slug))
      .map(({ id, name, captainId, members, coaches, avatarKey }) => ({
        id,
        name,
        captainId,
        avatarKey,
        members: members?.map((p) => p.osuId).sort((a, b) => a - b) ?? null,
        coaches: coaches.map((c) => c.osuId).sort((a, b) => a - b),
      }))
      .sort((a, b) => a.id.localeCompare(b.id));
    const teamIds = new Set(teams.map((t) => t.id));
    for (const t of teams) {
      if (![t.captainId, ...(t.members ?? [])].every((id) => ids.has(id)))
        issues.push(`Team ${t.id} has a player without a public registration.`);
    }
    const draft = await releasedDraftData(slug, true);
    if (state.hasDraft && !draft)
      issues.push("The published draft has unresolved team identities.");
    if (draft && draft.snapshot.state !== "finalized")
      issues.push("The published draft is not final.");
    const tiers = draft
      ? draftBoardTiers(draft.snapshot, draft.turnSequence)
      : new Map<number, number>();
    const picks = (draft?.snapshot.picks ?? []).map(
      ({ id, turnIndex, team, player }) => ({
        id,
        turnIndex,
        teamId: team.id,
        osuId: player.osuId,
        tier: tiers.get(player.osuId) ?? null,
      }),
    );
    for (const p of picks)
      if (!ids.has(p.osuId) || !teamIds.has(p.teamId) || p.tier === null)
        issues.push(
          `Draft pick ${p.id} has no public player, team or verified Tier.`,
        );

    const pools = await reader
      .select({
        id: mappools.id,
        version: mappools.version,
        name: mappools.name,
        roundId: mappools.roundId,
        published: mappools.publishedAt,
      })
      .from(mappools)
      .where(
        and(eq(mappools.editionSlug, slug), isNotNull(mappools.publishedAt)),
      )
      .orderBy(mappools.id);
    const maps = await reader
      .select({
        poolId: mappoolEntries.poolId,
        id: mappoolEntries.id,
        category: mappoolEntries.category,
        position: mappoolEntries.position,
        beatmapId: mappoolEntries.beatmapId,
      })
      .from(mappoolEntries)
      .innerJoin(mappools, eq(mappools.id, mappoolEntries.poolId))
      .where(
        and(eq(mappools.editionSlug, slug), isNotNull(mappools.publishedAt)),
      )
      .orderBy(
        mappoolEntries.poolId,
        mappoolEntries.category,
        mappoolEntries.position,
      );
    const competition = await publicCompetition(slug, reader);
    if (!competition) throw new ArchiveStop("Public competition unavailable.");
    const schedule = competition.fixtures.toSorted((a, b) =>
      a.id.localeCompare(b.id),
    );
    const byId = new Map(schedule.map((f) => [f.id, f]));
    const pointers = await reader
      .select({
        id: fixtures.id,
        version: fixtures.version,
        assignmentRevision: fixtures.assignmentRevision,
        streamRevision: fixtures.streamRevision,
        home: fixtures.homeSourceId,
        away: fixtures.awaySourceId,
        pool: fixtures.mappoolId,
        published: matchResults.publishedRevision,
        pending: sql<boolean>`${matchResults.state} = 'submitted'`,
      })
      .from(fixtures)
      .leftJoin(matchResults, eq(fixtures.id, matchResults.fixtureId))
      .where(
        and(eq(fixtures.editionSlug, slug), isNotNull(fixtures.publishedAt)),
      )
      .orderBy(fixtures.id);
    for (const p of pointers) {
      const f = byId.get(p.id);
      if (!f) {
        issues.push(`Fixture ${p.id} is missing from the public schedule.`);
        continue;
      }
      if (p.pending) issues.push(`Fixture ${p.id} has a pending review.`);
      if (f.status === "cancelled" && p.published === null) continue;
      if (!f.result || f.result.revision !== p.published || !f.confirmed)
        issues.push(`Fixture ${p.id} has no matching approved public result.`);
      if (p.home !== f.home.sourceId || p.away !== f.away.sourceId)
        issues.push(`Fixture ${p.id} has a missing advancement source.`);
      if (p.pool !== (f.pool?.id ?? null))
        issues.push(`Fixture ${p.id} has no matching published mappool.`);
    }
    const performance = await publicSeasonPerformance(slug, reader);
    const games = (performance?.games ?? [])
      .flatMap(({ rating, fixture, gameId }) => {
        if (rating) return [rating];
        if (fixture.result?.mpId)
          issues.push(
            `Fixture ${fixture.id} has an unresolved public game ${gameId}.`,
          );
        return [];
      })
      .sort((a, b) => a.gameId - b.gameId);
    const seen = new Set<number>();
    for (const game of games) {
      const f = byId.get(game.fixtureId);
      if (
        game.problem ||
        !f?.result ||
        f.result.revision !== game.revision ||
        !f.result.games.some(
          (g) => g.gameId === game.gameId && g.beatmapId === game.beatmapId,
        ) ||
        seen.has(game.gameId) ||
        game.scores.some((s) => !ids.has(s.userId) || !teamIds.has(s.teamId))
      )
        issues.push(
          `Fixture ${game.fixtureId} has an unresolved score or MP game ${game.gameId}.`,
        );
      seen.add(game.gameId);
    }
    for (const f of schedule) {
      if (
        f.stage !== "exhibition" &&
        f.result?.mpId &&
        f.result.games.some((g) => !seen.has(g.gameId))
      )
        issues.push(`Fixture ${f.id} has incomplete game coverage.`);
    }
    if (!schedule.length) issues.push("No published schedule to archive.");
    const awards = (await publicAwards(slug)) ?? [];
    for (const a of awards)
      if (a.stale) issues.push(`Award week ${a.week} is stale.`);
    const sections = {
      configuration: [
        {
          revision,
          ...state,
          configurationHash: archiveContentHash(source.edition),
        },
      ],
      players: people.map((p) => ({ ...p, tier: tiers.get(p.osuId) ?? null })),
      teams,
      picks,
      pools,
      maps,
      groups: competition.groups,
      // Account names and assignment visibility follow global identity and
      // revocation policy even after sealing. Bind the stored assignment revisions.
      fixtures: schedule.map(
        ({ referees, commentators, streamer, streamerUrl, ...f }) => {
          void referees;
          void commentators;
          void streamer;
          void streamerUrl;
          return f;
        },
      ),
      versions: pointers,
      advancements: schedule.flatMap((f) =>
        [f.home, f.away].flatMap((s, i) =>
          s.sourceId
            ? [{ to: f.id, side: i, from: s.sourceId, outcome: s.outcome }]
            : [],
        ),
      ),
      results: schedule.flatMap((f) =>
        f.result
          ? [{ id: f.id, revision: f.result.revision, mpId: f.result.mpId }]
          : [],
      ),
      games,
      scores: games.flatMap((g) =>
        g.scores.map((s) => ({ game: g.gameId, ...s })),
      ),
      awards,
    };
    const manifest = Object.fromEntries(
      Object.entries(sections).map(([key, rows]) => [
        key,
        { count: rows.length, digest: archiveContentHash(rows) },
      ]),
    );
    const digest = archiveContentHash({ format: 1, slug, revision, manifest });
    return {
      slug,
      revision,
      digest,
      manifest,
      links: {
        players: sections.players.map(({ osuId, tier }) => ({ osuId, tier })),
        teams: teams.map(({ id, captainId, members }) => ({
          id,
          captainId,
          members,
        })),
        picks,
        pools,
        maps,
        fixtures: schedule.map(({ id, roundId, pool, scheduledAt }) => ({
          id,
          roundId,
          poolId: pool?.id ?? null,
          scheduledAt,
        })),
        advancements: sections.advancements,
        results: sections.results,
        games: games
          .filter(
            (g) =>
              !g.problem &&
              byId.get(g.fixtureId)?.result?.revision === g.revision,
          )
          .map(
            ({ fixtureId, gameId, revision, reviewedPoolId, beatmapId }) => ({
              fixtureId,
              gameId,
              revision,
              reviewedPoolId,
              beatmapId,
            }),
          ),
      },
      issues,
      ready: issues.length === 0,
    };
  });
}
export type SeasonArchiveReport = Awaited<
  ReturnType<typeof seasonArchivePreview>
>;

const digestSchema = z.string().regex(/^[0-9a-f]{64}$/);
const reviewedManifest = z.object({
  slug: z.string(),
  revision: z.number().int().nonnegative(),
  digest: digestSchema,
  manifest: z.record(
    z.string().regex(/^[a-z]+$/),
    z.object({ count: z.number().int().nonnegative(), digest: digestSchema }),
  ),
});

/** Compare only the integrity-checked manifest. Never echo arbitrary file contents. */
export function seasonArchiveDifferences(
  current: SeasonArchiveReport,
  previous: unknown,
) {
  const parsed = reviewedManifest.safeParse(previous);
  if (!parsed.success || parsed.data.slug !== current.slug)
    throw new ArchiveStop("Choose a saved preview for this season.");
  const { slug, revision, digest, manifest } = parsed.data;
  if (archiveContentHash({ format: 1, slug, revision, manifest }) !== digest)
    throw new ArchiveStop(
      "The saved preview manifest does not match its digest.",
    );
  const keys = new Set([
    ...Object.keys(current.manifest),
    ...Object.keys(manifest),
  ]);
  return [...keys].sort().flatMap((section) => {
    const before = manifest[section];
    const after = current.manifest[section];
    return before?.digest === after?.digest && before?.count === after?.count
      ? []
      : [{ section, before: before ?? null, after: after ?? null }];
  });
}
