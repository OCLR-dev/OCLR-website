import { inPlayoffDraw, playoffFormat } from "./playoff-format";
import { db } from "@/db";
import {
  captains,
  fixtureRecordings,
  fixtures,
  mappoolEntries,
  mappools,
  matchImports,
  matchGames,
  matchResults,
  resultRevisions,
  refereeEvents,
  teams,
  tournamentRounds,
  tournamentStages,
} from "@/db/schema";
import { and, asc, eq, isNotNull, isNull, lte, or, sql } from "drizzle-orm";
import type { RatingReader } from "./approved-rating-games";
import {
  groupConfigurationSchema,
  standingsRulesSchema,
  type StandingsRules,
} from "./competition-model";
import { publishedFixtureSettings } from "./content";
import { remoteMode } from "./data-source";
import { fixtureHasApprovedResult } from "./fixture-result-status";
import { fixtureStatusAt } from "./fixture-status";
import { frontendResource } from "./frontend-resource";
import { publicStreamerChannel } from "./streamer-channels";
import {
  matchGameSchema,
  matchSourceSchema,
  reviewedResultSchema,
  type ReviewedResult,
} from "./match-model";
import { approvedRatingGames } from "./approved-rating-games";
import { ratingIdentities } from "./rating-data";
import { matchRatingSnapshotV4 } from "./match-rating-v4";
import {
  reviewedMatchDetails,
  uniqueBeatmap,
  withStatisticsScores,
  type MatchDetails,
} from "./match-details-model";
import { calculateStandings } from "./standings";
import { readTournament } from "./tournament-reads";
import { openExhibitionSides } from "./exhibition-sides";
import { publicMatchReferences } from "./public-url-aliases";
import { publicFixtureStaff } from "./public-staff";
import {
  projectRefereeSelections,
  refereePicksMatchGames,
  type RefereeOrders,
} from "./referee-model";
import { publishedMpEvidence, withSupplementSlots } from "./result-mp-evidence";
import { z } from "zod";
import type {
  PublicTeam,
  PublicSlot,
  PublicMatchResult,
  PublicFixture,
} from "./competition-read-contracts";
export type {
  PublicTeam,
  PublicSlot,
  PublicMatchResult,
  PublicFixture,
} from "./competition-read-contracts";
import type { ExplicitReadData } from "./explicit-read-contracts";
type PublicCompetition = ExplicitReadData<"publicCompetition">;
type PublicFixtureRead = ExplicitReadData<"publicFixture">;
async function publishedRefereeEvidence(
  tx: RatingReader,
  revisions: {
    fixtureId: string;
    submittedAt: Date;
    proposal: ReviewedResult;
  }[],
) {
  const exAttempts = new Set<string>();
  const orders = new Map<string, RefereeOrders>();
  if (!revisions.length) return { exAttempts, orders };
  const events = await tx
    .select({
      id: refereeEvents.id,
      fixtureId: refereeEvents.fixtureId,
      payload: refereeEvents.payload,
    })
    .from(refereeEvents)
    .where(
      and(
        sql`${refereeEvents.payload}->>'type' in ('ex_declared', 'attempt_replayed', 'order_set', 'selection_recorded', 'selection_voided', 'selection_restored')`,
        or(
          ...revisions.map(({ fixtureId, submittedAt, proposal }) =>
            and(
              eq(refereeEvents.fixtureId, fixtureId),
              proposal.referee
                ? lte(refereeEvents.ordinal, proposal.referee.revision)
                : lte(refereeEvents.createdAt, submittedAt),
            ),
          ),
        ),
      ),
    )
    .orderBy(refereeEvents.ordinal);
  for (const { id, fixtureId, payload } of events) {
    if (payload.type === "order_set") {
      orders.set(fixtureId, {
        firstBanTeamId: payload.firstBanTeamId,
        firstPickTeamId: payload.firstPickTeamId,
      });
    }
    if (payload.type === "attempt_replayed" && exAttempts.has(payload.pickId))
      exAttempts.add(id);
    if (payload.type === "ex_declared") {
      if (payload.enabled) exAttempts.add(payload.pickId);
      else exAttempts.delete(payload.pickId);
    }
  }
  const eventsByFixture = Map.groupBy(events, (event) => event.fixtureId);
  for (const { fixtureId, proposal } of revisions) {
    if (proposal.referee) continue;
    // An MP result lacks a referee revision. Match its reviewed games to the
    // active picks saved before submission, without relying on an unbound order.
    orders.delete(fixtureId);
    const picks = projectRefereeSelections(
      eventsByFixture.get(fixtureId) ?? [],
    ).filter((selection) => !selection.voided && selection.kind !== "ban");
    const first = picks[0];
    if (first?.kind === "pick" && refereePicksMatchGames(picks, proposal.games))
      orders.set(fixtureId, {
        firstPickTeamId: first.teamId,
        firstBanTeamId: null,
      });
  }
  return { exAttempts, orders };
}

async function databasePublicCompetition(
  slug: string,
  reader?: RatingReader,
): Promise<PublicCompetition> {
  const edition = reader
    ? (await readTournament(slug, reader, true))?.edition
    : await publishedFixtureSettings(slug);
  if (!edition) return null;
  const { streamerRooms } = edition;
  const playoffs = edition.seasonSettings?.playoffs;
  if (!process.env.DATABASE_URL)
    return {
      fixtures: [] as PublicFixture[],
      groups: [] as PublicGroup[],
      databaseAuthority: false,
    };
  const projectCompetition = async (tx: RatingReader) => {
    const [configured] = await tx
      .select({ id: fixtures.id })
      .from(fixtures)
      .where(eq(fixtures.editionSlug, slug))
      .limit(1);
    const identities = await tx
      .select({ id: teams.id, name: teams.name, avatarKey: teams.avatarKey })
      .from(teams)
      .innerJoin(
        captains,
        and(
          eq(captains.editionSlug, teams.editionSlug),
          eq(captains.userId, teams.captainId),
          eq(captains.published, true),
        ),
      )
      .where(
        and(
          eq(teams.editionSlug, slug),
          eq(teams.identityPublished, true),
          eq(teams.rosterPublished, true),
          isNotNull(teams.finalizedAt),
          isNull(teams.archivedAt),
        ),
      );
    // Publication and approval predicates are enforced in SQL, before any public projection.
    const mp = publishedMpEvidence(tx);
    const rows = await tx
      .select({
        fixture: fixtures,
        hasApprovedResult: fixtureHasApprovedResult,
        round: tournamentRounds,
        stage: tournamentStages.kind,
        proposal: resultRevisions.proposal,
        approvedAt: resultRevisions.approvedAt,
        submittedAt: resultRevisions.createdAt,
        revision: resultRevisions.revision,
        resultPublishedAt: matchResults.publishedAt,
        mpId: mp.roomId,
        vodUrl: fixtureRecordings.vodUrl,
        publicPoolId: mappools.id,
        publicPoolName: mappools.name,
      })
      .from(fixtures)
      .innerJoin(tournamentRounds, eq(tournamentRounds.id, fixtures.roundId))
      .innerJoin(
        tournamentStages,
        eq(tournamentStages.id, tournamentRounds.stageId),
      )
      .leftJoin(
        mappools,
        and(
          eq(mappools.id, fixtures.mappoolId),
          eq(mappools.roundId, fixtures.roundId),
          eq(mappools.editionSlug, slug),
          isNotNull(mappools.publishedAt),
        ),
      )
      .leftJoin(fixtureRecordings, eq(fixtureRecordings.fixtureId, fixtures.id))
      .leftJoin(
        matchResults,
        and(
          eq(matchResults.fixtureId, fixtures.id),
          isNotNull(matchResults.publishedAt),
          isNotNull(matchResults.publishedRevision),
        ),
      )
      .leftJoin(
        resultRevisions,
        and(
          eq(resultRevisions.fixtureId, fixtures.id),
          eq(resultRevisions.revision, matchResults.publishedRevision),
          isNotNull(resultRevisions.approvedAt),
          isNotNull(resultRevisions.approvedBy),
        ),
      )
      .leftJoin(
        matchImports,
        and(
          eq(matchImports.id, mp.importId),
          eq(matchImports.fixtureId, fixtures.id),
        ),
      )
      .where(
        and(eq(fixtures.editionSlug, slug), isNotNull(fixtures.publishedAt)),
      )
      .orderBy(
        asc(tournamentStages.kind),
        asc(tournamentRounds.position),
        asc(fixtures.position),
      );
    const now = Date.now();
    const proposals = new Map(
      rows.map((row) => {
        const parsed = reviewedResultSchema.safeParse(row.proposal);
        return [row.fixture.id, parsed.success ? parsed.data : null] as const;
      }),
    );
    const { exAttempts, orders } = await publishedRefereeEvidence(
      tx,
      rows.flatMap(({ fixture, submittedAt, mpId }) => {
        const proposal = proposals.get(fixture.id);
        return proposal && submittedAt && (proposal.referee || mpId !== null)
          ? [{ fixtureId: fixture.id, submittedAt, proposal }]
          : [];
      }),
    );
    const { refereesByFixture, streamerByFixture, commentatorsByFixture } =
      await publicFixtureStaff(tx, slug);
    const cache = new Map<string, PublicFixture | null>();
    const visiting = new Set<string>();
    function project(id: string): PublicFixture | null {
      if (cache.has(id)) return cache.get(id)!;
      if (visiting.has(id)) return null;
      const row = rows.find((r) => r.fixture.id === id);
      if (
        !row ||
        (row.stage === "knockout" &&
          !inPlayoffDraw(slug, row.fixture.label, playoffs))
      )
        return null;
      visiting.add(id);
      const f = row.fixture;
      const sides = openExhibitionSides(f, row.stage);
      const homeId = sides?.redId ?? f.homeTeamId;
      const awayId = sides?.blueId ?? f.awayTeamId;
      const slot = (side: "home" | "away"): PublicSlot => {
        const sourceId = side === "home" ? f.homeSourceId : f.awaySourceId;
        const outcome =
          side === "home" ? f.homeSourceOutcome : f.awaySourceOutcome;
        const teamId = side === "home" ? homeId : awayId;
        if (sides)
          return {
            team: {
              id: teamId!,
              name: side === "home" ? sides.redName : sides.blueName,
              avatarKey: null,
              exhibition: true,
            },
            label: side === "home" ? sides.redName : sides.blueName,
            sourceId: null,
            outcome: null,
          };
        if (!sourceId) {
          const team = identities.find((t) => t.id === teamId) ?? null;
          const seed = f.groupSeeds?.[side];
          return {
            team,
            label:
              team?.name ??
              (seed ? `${seed.groupName} · #${seed.rank}` : "To be announced"),
            sourceId: null,
            outcome: null,
          };
        }
        const parent = project(sourceId);
        const winner = parent?.result?.winnerTeamId;
        const resolvedId =
          winner && outcome === "loser"
            ? [parent!.home.team?.id, parent!.away.team?.id].find(
                (t) => t && t !== winner,
              )
            : winner;
        const team = identities.find((t) => t.id === resolvedId) ?? null;
        return {
          team,
          label:
            team?.name ??
            (parent
              ? `${outcome === "loser" ? "Loser" : "Winner"} of ${parent.label}`
              : "To be announced"),
          sourceId: parent?.id ?? null,
          outcome: parent ? outcome : null,
        };
      };
      const home = slot("home");
      const away = slot("away");
      // A direct unpublished team withholds its fixture; progression slots never reveal stored future assignments.
      if (
        (!f.homeSourceId && f.homeTeamId !== null && !home.team) ||
        (!f.awaySourceId && f.awayTeamId !== null && !away.team)
      ) {
        visiting.delete(id);
        cache.set(id, null);
        return null;
      }
      const confirmed = Boolean(
        home.team &&
        away.team &&
        home.team.id !== away.team.id &&
        home.team.id === homeId &&
        away.team.id === awayId,
      );
      const p = proposals.get(id);
      const aligned =
        p &&
        (p.rulesSnapshot !== null || row.stage === "exhibition") &&
        p.roundId === f.roundId &&
        p.teamIds[0] === homeId &&
        p.teamIds[1] === awayId;
      const order = orders.get(id);
      const firstPickTeamId =
        order?.firstPickTeamId ?? proposals.get(id)?.firstPickTeamId;
      const firstBanTeamId = order?.firstBanTeamId;
      const result: PublicMatchResult | null =
        confirmed &&
        f.status !== "cancelled" &&
        aligned &&
        row.approvedAt &&
        row.resultPublishedAt &&
        (p!.referee || row.mpId !== null) &&
        row.revision
          ? {
              revision: row.revision,
              homeWins: p!.series.homeWins,
              awayWins: p!.series.awayWins,
              tiedMaps: p!.series.tiedMaps,
              winnerTeamId: p!.series.winnerTeamId,
              draw: p!.series.draw,
              games: p!.games.map((g) => ({
                ...(g.exMode && { exMode: true }),
                gameId: g.gameId,
                beatmapId: g.beatmapId,
                beatmap: g.beatmap,
                mods: g.mods,
                scoringType: g.scoringType,
                homeScore: g.homeScore,
                awayScore: g.awayScore,
                winnerTeamId: g.winnerTeamId,
                tied: g.tied,
              })),
              mpId: row.mpId,
              ...(row.vodUrl ? { vodUrl: row.vodUrl } : {}),
              mpUrl: row.mpId
                ? `https://osu.ppy.sh/community/matches/${row.mpId}`
                : null,
              ...(firstPickTeamId && [homeId, awayId].includes(firstPickTeamId)
                ? { firstPickTeamId }
                : {}),
              ...(firstBanTeamId && [homeId, awayId].includes(firstBanTeamId)
                ? { firstBanTeamId }
                : {}),
              ...(p!.referee
                ? {
                    refereeGames: p!.referee.games.map(
                      ({ attemptId, beatmapId, category, winnerTeamId }) => ({
                        ...(exAttempts.has(attemptId) && { exMode: true }),
                        beatmapId,
                        category,
                        winnerTeamId,
                      }),
                    ),
                  }
                : {}),
              ...(p!.bans?.length
                ? {
                    bans: p!.bans.map(
                      ({ teamId, beatmapId, category, slot, order }) => ({
                        teamId,
                        beatmapId,
                        category,
                        ...(slot ? { slot } : {}),
                        ...(order !== undefined ? { order } : {}),
                      }),
                    ),
                  }
                : {}),
              publicNote: p!.publicNote,
              updatedAt: row.resultPublishedAt.toISOString(),
            }
          : null;
      // A stale team lineage hides its scheduled time and timing-derived status.
      const scheduledAt =
        confirmed || f.homeTeamId === null || f.awayTeamId === null
          ? (f.scheduledAt?.toISOString() ?? null)
          : null;
      const referees = refereesByFixture.get(id)?.map(({ name }) => name);
      const commentators = commentatorsByFixture
        .get(id)
        ?.map(({ name }) => name);
      const streamer = streamerByFixture.get(id);
      const streamerUrl = streamer
        ? publicStreamerChannel(slug, streamer.osuId, streamerRooms)
        : undefined;
      const pendingPlayoff =
        !confirmed &&
        row.stage === "knockout" &&
        !!playoffFormat(slug, playoffs);
      const projected: PublicFixture = {
        pool:
          row.publicPoolId && row.publicPoolName
            ? { id: row.publicPoolId, name: row.publicPoolName }
            : null,
        id,
        label: f.label,
        publishedAt: f.publishedAt!.toISOString(),
        roundId: row.round.id,
        roundName: row.round.name,
        roundPosition: row.round.position,
        stageId: row.round.stageId,
        stage: row.stage,
        position: f.position,
        home,
        away,
        confirmed,
        scheduledAt,
        timeZone: f.timeZone,
        status: fixtureStatusAt(
          {
            status: f.status,
            scheduledAt: pendingPlayoff ? null : scheduledAt,
          },
          now,
          row.hasApprovedResult,
        ),
        result,
        ...(referees?.length ? { referees } : {}),
        ...(commentators?.length ? { commentators } : {}),
        ...(streamer ? { streamer: streamer.name } : {}),
        ...(streamerUrl ? { streamerUrl } : {}),
        updatedAt: (row.resultPublishedAt ?? f.updatedAt).toISOString(),
      };
      visiting.delete(id);
      cache.set(id, projected);
      return projected;
    }
    const published = rows
      .map((r) => project(r.fixture.id))
      .filter((f): f is PublicFixture => f !== null);
    const stages = await tx
      .select()
      .from(tournamentStages)
      .where(
        and(
          eq(tournamentStages.editionSlug, slug),
          eq(tournamentStages.kind, "group"),
          isNotNull(tournamentStages.groupsPublishedAt),
        ),
      );
    const groups: PublicGroup[] = [];
    for (const stage of stages) {
      const config = groupConfigurationSchema.safeParse(
        stage.groupConfiguration,
      );
      if (!config.success) continue;
      for (const group of config.data.groups) {
        const members = group.teamIds.map((id) =>
          identities.find((t) => t.id === id),
        );
        if (members.some((t) => !t)) continue;
        const matches = published.filter(
          (f) =>
            f.stageId === stage.id &&
            f.home.team &&
            f.away.team &&
            group.teamIds.includes(f.home.team.id) &&
            group.teamIds.includes(f.away.team.id),
        );
        const rules = new Map<string, StandingsRules | null>();
        for (const f of matches) {
          const parsed = standingsRulesSchema.safeParse(
            rows.find((r) => r.fixture.id === f.id)?.round.standingsRules,
          );
          rules.set(f.roundId, parsed.success ? parsed.data : null);
        }
        groups.push({
          key: group.key,
          name: group.name,
          version: config.data.version,
          ...calculateStandings(members as PublicTeam[], matches, rules),
        });
      }
    }
    return {
      ...(playoffs && { playoffs }),
      fixtures: published,
      groups,
      databaseAuthority: Boolean(configured),
    };
  };
  return reader
    ? projectCompetition(reader)
    : db().transaction(projectCompetition, {
        isolationLevel: "repeatable read",
      });
}
export async function publicCompetition(
  slug: string,
  reader?: RatingReader,
): Promise<PublicCompetition> {
  if (remoteMode()) {
    const data = await frontendResource<PublicCompetition>(
      "publicCompetition",
      { slug },
    );
    if (!data) return null;
    const now = Date.now();
    return {
      ...data,
      fixtures: data.fixtures
        .filter(
          (f) =>
            f.stage !== "knockout" ||
            inPlayoffDraw(slug, f.label, data.playoffs),
        )
        .map((f) => ({
          ...f,
          status:
            playoffFormat(slug, data.playoffs) &&
            !f.confirmed &&
            f.stage === "knockout"
              ? f.status
              : fixtureStatusAt(f, now, Boolean(f.result)),
        })),
    };
  }
  return databasePublicCompetition(slug, reader);
}

export type PublicGroup = {
  key: string;
  name: string;
  version: string;
} & ReturnType<typeof calculateStandings>;
async function databasePublicFixture(
  slug: string,
  reference: string,
  {
    allowAlias = false,
    prepared,
  }: {
    allowAlias?: boolean;
    prepared?: {
      tx: RatingReader;
      competition: PublicCompetition;
      ratedGames: Awaited<ReturnType<typeof approvedRatingGames>>;
    };
  } = {},
): Promise<PublicFixtureRead> {
  if (!process.env.DATABASE_URL) return null;
  const load = async (tx: RatingReader) => {
    const publicFixtures =
      (prepared ? prepared.competition : await publicCompetition(slug, tx))
        ?.fixtures ?? [];
    const id = allowAlias
      ? publicMatchReferences(publicFixtures).resolve(reference)
      : reference;
    const fixture = publicFixtures.find((f) => f.id === id);
    if (!fixture) return null;
    const { id: fixtureId } = fixture;
    const result = { ...fixture, details: null as MatchDetails | null };
    if (!fixture.result?.mpId) return result;
    const [row] = await tx
      .select({
        proposal: resultRevisions.proposal,
        source: matchImports.source,
        fingerprint: matchImports.fingerprint,
        importId: matchImports.id,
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
          eq(resultRevisions.revision, fixture.result.revision),
          isNotNull(resultRevisions.approvedAt),
          isNotNull(resultRevisions.approvedBy),
        ),
      );
    const proposal = reviewedResultSchema.safeParse(row?.proposal);
    const source = matchSourceSchema.safeParse(row?.source);
    if (
      !proposal.success ||
      !source.success ||
      (!proposal.data.referee &&
        proposal.data.sourceFingerprint !== row.fingerprint) ||
      source.data.match.id !== fixture.result.mpId ||
      (proposal.data.scoreSupplement &&
        proposal.data.scoreSupplement.sourceFingerprint !== row.fingerprint) ||
      source.data.fingerprint !== row.fingerprint
    )
      return result;
    const rawMp = Boolean(proposal.data.referee);
    let games = source.data.games;
    if (!rawMp) {
      const rows = await tx
        .select()
        .from(matchGames)
        .where(eq(matchGames.importId, row.importId));
      const parsed = rows.map((r) => matchGameSchema.safeParse(r.data));
      if (
        parsed.some((g) => !g.success) ||
        proposal.data.games.some(
          (g) => !rows.some((r) => r.externalGameId === g.gameId),
        )
      )
        return result;
      games = parsed.flatMap((g) => (g.success ? [g.data] : []));
    }
    const openExhibition = Boolean(fixture.home.team?.exhibition);
    let identities: Map<number, string>;
    if (openExhibition) {
      const names = new Map(
        source.data.players?.map((p) => [p.osuId, p.username]),
      );
      const scores = rawMp
        ? games.flatMap((game) => game.scores)
        : proposal.data.games.flatMap((game) => game.attribution ?? []);
      identities = new Map(
        scores.flatMap(({ osuId }) =>
          osuId === null
            ? []
            : [[osuId, names.get(osuId) ?? String(osuId)] as const],
        ),
      );
    } else {
      identities = await ratingIdentities(slug, tx, proposal.data.teamIds);
    }
    const pool = fixture.pool;
    const publicPool =
      pool && proposal.data.poolSnapshot?.poolId === pool.id
        ? {
            ...pool,
            entries: await tx
              .select({
                id: mappoolEntries.id,
                beatmapId: mappoolEntries.beatmapId,
                category: mappoolEntries.category,
                position: mappoolEntries.position,
              })
              .from(mappoolEntries)
              .where(eq(mappoolEntries.poolId, pool.id)),
          }
        : undefined;
    const played = reviewedMatchDetails(
      await withSupplementSlots(
        tx,
        fixtureId,
        fixture.result.revision,
        proposal.data,
      ),
      games,
      fixture.result.mpId,
      fixture.result.revision,
      identities,
      publicPool,
      openExhibition && rawMp,
    );
    played.sources[0].complete = source.data.complete;
    if (rawMp) {
      // A repeated beatmap alone cannot identify which MP game was the scored attempt.
      const outcomes = fixture.result.refereeGames ?? [];
      for (const outcome of outcomes) {
        if (outcome.exMode && uniqueBeatmap(outcomes, outcome.beatmapId)) {
          const game = uniqueBeatmap(played.games, outcome.beatmapId);
          if (game) game.exMode = true;
        }
      }
      return { ...fixture, details: played };
    }
    const ezScoreMultiplier = proposal.data.rulesSnapshot
      ? ((await readTournament(slug, tx, true))?.edition.ezScoreMultiplier ?? 1)
      : 1;
    const details = withStatisticsScores(played, ezScoreMultiplier);
    const ratedGames = (
      prepared?.ratedGames ?? (await approvedRatingGames(slug, tx))
    ).filter(
      (g) =>
        g.fixtureId === fixtureId && g.revision === fixture.result!.revision,
    );
    if (
      fixture.stage !== "exhibition" &&
      !ratedGames.some((g) => g.scores.some((s) => !identities.has(s.userId)))
    )
      details.rating = matchRatingSnapshotV4(ratedGames, identities);
    return { ...fixture, details };
  };
  if (prepared) return load(prepared.tx);
  return db().transaction(load, {
    isolationLevel: "repeatable read",
    accessMode: "read only",
  });
}

/** Internal page helper; reuse the public projection and its publication checks. */
export async function publicMappoolMatchDetails(
  slug: string,
  omitId: string,
  beatmapIds: ReadonlySet<number>,
  poolBeatmaps: ReadonlyMap<string, readonly number[]>,
): Promise<MatchDetails[]> {
  const eligible = (competition: PublicCompetition) =>
    competition?.fixtures.filter(
      (f) =>
        f.id !== omitId &&
        f.result &&
        f.status !== "cancelled" &&
        f.stage !== "exhibition",
    ) ?? [];
  // Both pools are compared in full when published; played maps only fill a
  // missing pool. At least half of the smaller pool must overlap.
  const inScope = (fixture: PublicFixture, details: MatchDetails) => {
    const published = fixture.pool
      ? poolBeatmaps.get(fixture.pool.id)
      : undefined;
    const candidate = new Set(published ?? []);
    if (!candidate.size)
      for (const game of details.games)
        if (game.beatmapId !== null) candidate.add(game.beatmapId);
    if (!candidate.size) return false;
    let shared = 0;
    for (const beatmapId of candidate) if (beatmapIds.has(beatmapId)) shared++;
    return shared * 2 >= Math.min(candidate.size, beatmapIds.size);
  };
  if (!remoteMode()) {
    if (!process.env.DATABASE_URL) return [];
    return db().transaction(
      async (tx) => {
        const competition = await publicCompetition(slug, tx);
        if (!competition)
          throw new Error("Public mappool comparison unavailable.");
        const ratedGames = await approvedRatingGames(slug, tx);
        const details: MatchDetails[] = [];
        for (const fixture of eligible(competition)) {
          const record = await databasePublicFixture(slug, fixture.id, {
            prepared: { tx, competition, ratedGames },
          });
          if (record?.details && inScope(fixture, record.details))
            details.push(record.details);
        }
        return details;
      },
      { isolationLevel: "repeatable read", accessMode: "read only" },
    );
  }
  const competition = await publicCompetition(slug);
  if (!competition) throw new Error("Public mappool comparison unavailable.");
  const fixtures = eligible(competition);
  const details: MatchDetails[] = [];
  let next = 0;
  let failed = false;
  let failure: unknown;
  await Promise.all(
    Array.from({ length: Math.min(2, fixtures.length) }, async () => {
      while (!failed && next < fixtures.length) {
        try {
          const fixture = fixtures[next++];
          const record = await publicFixture(slug, fixture.id);
          if (record?.details && inScope(fixture, record.details))
            details.push(record.details);
        } catch (error) {
          failed = true;
          failure = error;
        }
      }
    }),
  );
  if (failed) throw failure;
  return details;
}

export async function publicFixture(
  slug: string,
  id: string,
): Promise<PublicFixtureRead> {
  if (remoteMode()) {
    const f = await frontendResource<PublicFixtureRead>("publicFixture", {
      slug,
      id,
    });
    return (
      f && { ...f, status: fixtureStatusAt(f, Date.now(), Boolean(f.result)) }
    );
  }
  return databasePublicFixture(slug, id);
}

/** Public page routes accept aliases while saved read resources use stored IDs. */
export async function publicFixtureForPage(slug: string, reference: string) {
  if (z.uuid().safeParse(reference).success)
    return publicFixture(slug, reference);
  if (!remoteMode()) {
    return databasePublicFixture(slug, reference, { allowAlias: true });
  }
  const competition = await publicCompetition(slug);
  const id = publicMatchReferences(competition?.fixtures ?? []).resolve(
    reference,
  );
  return id ? publicFixture(slug, id) : null;
}
