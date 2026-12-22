import { seasonSettings } from "./season-settings";
import { readTournament } from "./tournament-reads";
import { playoffFormat } from "./playoff-format";
import { db, readOnlyData } from "@/db";
import {
  captains,
  draftSessions,
  editionState,
  fixtureReferees,
  fixtures,
  mappoolEntries,
  mappools,
  matchResults,
  memberships,
  refereeEvents,
  staffRoles,
  teams,
  tournamentRounds,
  tournamentStages,
  users,
} from "@/db/schema";
import {
  and,
  eq,
  getTableColumns,
  inArray,
  isNotNull,
  isNull,
  or,
  sql,
} from "drizzle-orm";
import { z } from "zod";
import type { User } from "./auth/sessions";
import {
  assertCapability,
  assertReadCapability,
  bootstrapAdminIds,
  canRead,
  hasCapability,
  isDeveloper,
  permits,
  staffAccess,
} from "./auth/staff";
import { draftBoardTiers } from "./award-tiers";
import { getEdition } from "./content";
import { remoteMode } from "./data-source";
import { editionSchema } from "./editions";
import {
  openExhibitionSides,
  exhibitionParticipants,
} from "./exhibition-sides";
import type { ExplicitReadData } from "./explicit-read-contracts";
import type { FixtureReviewContext } from "./fixture-read-contracts";
import { fixtureHasApprovedResult } from "./fixture-result-status";
import { fixtureStatusAt } from "./fixture-status";
import { assertRemoteSubject, frontendResource } from "./frontend-resource";
import { HttpError } from "./http-error";
import { draftTurnSequence } from "./live-season-columns";
import { slotLabel } from "./mappool-model";
import type { MatchBan } from "./match-model";
import { projectRefereeSelections } from "./referee-model";

type Reader = Pick<ReturnType<typeof db>, "select">;
export type { FixtureReviewContext } from "./fixture-read-contracts";

function staffFixtureStatus(
  fixture: Pick<
    FixtureWorkspace["fixtures"][number],
    | "status"
    | "scheduledAt"
    | "configuredStatus"
    | "editionSlug"
    | "homeSourceId"
    | "awaySourceId"
    | "homeTeamId"
    | "awayTeamId"
  >,
  now: number,
  approved: boolean,
  playoffs: FixtureWorkspace["playoffs"],
) {
  const pending =
    playoffFormat(fixture.editionSlug, playoffs) &&
    ((fixture.homeSourceId && !fixture.homeTeamId) ||
      (fixture.awaySourceId && !fixture.awayTeamId));
  const status = fixtureStatusAt(
    pending ? { ...fixture, scheduledAt: null } : fixture,
    now,
    approved,
  );
  return {
    status,
    ...(status !== fixture.status && {
      configuredStatus: fixture.configuredStatus ?? fixture.status,
    }),
  };
}

function staffFixture(
  {
    exhibitionSides,
    groupSeeds,
    approved,
    ...fixture
  }: typeof fixtures.$inferSelect & {
    approved: boolean;
  },
  referees: FixtureWorkspace["fixtures"][number]["referees"],
  result: typeof matchResults.$inferSelect | null,
  now: number,
  playoffs: FixtureWorkspace["playoffs"],
): FixtureWorkspace["fixtures"][number] {
  return {
    ...fixture,
    ...staffFixtureStatus(fixture, now, approved, playoffs),
    ...(exhibitionSides ? { exhibitionSides } : {}),
    ...(groupSeeds ? { groupSeeds } : {}),
    referees,
    refereeIds: referees.map((referee) => referee.osuId),
    result,
  };
}

const teamCaptain = and(
  eq(captains.editionSlug, teams.editionSlug),
  eq(captains.userId, teams.captainId),
);
const officialTeam = and(
  eq(captains.published, true),
  eq(teams.identityPublished, true),
  eq(teams.rosterPublished, true),
  isNotNull(teams.finalizedAt),
  isNull(teams.archivedAt),
);

export async function officialTeams(
  reader: Reader,
  slug: string,
  teamIds?: string[],
) {
  const rows = await reader
    .select({
      id: teams.id,
      name: teams.name,
      captainId: teams.captainId,
      avatarKey: teams.avatarKey,
    })
    .from(teams)
    .innerJoin(captains, teamCaptain)
    .where(
      and(
        eq(teams.editionSlug, slug),
        officialTeam,
        teamIds ? inArray(teams.id, teamIds) : undefined,
      ),
    )
    .orderBy(teams.name);
  const members = rows.length
    ? await reader
        .select({
          teamId: memberships.teamId,
          osuId: users.osuId,
          username: users.username,
        })
        .from(memberships)
        .innerJoin(users, eq(users.osuId, memberships.userId))
        .where(
          and(
            inArray(
              memberships.teamId,
              rows.map((t) => t.id),
            ),
            isNull(memberships.leftAt),
          ),
        )
    : [];
  return rows.map((t) => ({
    ...t,
    members: members
      .filter((m) => m.teamId === t.id)
      .map(({ osuId, username }) => ({ osuId, username })),
  }));
}
/** Private setup choices; officialTeams remains the publication/result boundary. */
export async function configurationTeams(reader: Reader, slug: string) {
  const official = await officialTeams(reader, slug);
  const rows = await reader
    .select({
      id: teams.id,
      name: teams.name,
      captainId: teams.captainId,
      avatarKey: teams.avatarKey,
    })
    .from(teams)
    .where(and(eq(teams.editionSlug, slug), isNull(teams.archivedAt)))
    .orderBy(teams.name);
  return rows.map((t) => ({
    ...t,
    members: official.find((o) => o.id === t.id)?.members ?? [],
    unpublished: !official.some((o) => o.id === t.id),
  }));
}
export async function configuredEdition(slug: string) {
  const edition = await getEdition(slug);
  if (!edition) throw new HttpError(404, "Edition not found.");
  return edition;
}
export async function eligibleReferees(reader: Reader, slug: string) {
  // Existing policy permits Referee and Admin substitutes, including bootstrapped administrators.
  return reader
    .select({ osuId: users.osuId, username: users.username })
    .from(users)
    .leftJoin(
      staffRoles,
      and(
        eq(staffRoles.userId, users.osuId),
        isNull(staffRoles.revokedAt),
        inArray(staffRoles.role, ["referee", "admin"]),
        or(isNull(staffRoles.editionSlug), eq(staffRoles.editionSlug, slug)),
      ),
    )
    .where(
      or(isNotNull(staffRoles.id), inArray(users.osuId, bootstrapAdminIds())),
    )
    .groupBy(users.osuId, users.username)
    .orderBy(users.username);
}

async function databaseStaffFixtures(
  actor: User,
  slug: string,
): Promise<FixtureWorkspace> {
  const access = await staffAccess(actor);
  const canManage = permits(access, "manage_fixtures", slug);
  const viewAll = canRead(access, "manage_fixtures", slug);
  if (!viewAll && !canRead(access, "record_results", slug))
    throw new HttpError(403, "Fixture access is required.");
  const edition = await configuredEdition(slug);
  return db().transaction(
    async (tx) => {
      const assigned = await tx
        .select({ fixtureId: fixtureReferees.fixtureId })
        .from(fixtureReferees)
        .where(eq(fixtureReferees.userId, actor.osuId));
      const rows = await tx
        .select({
          ...getTableColumns(fixtures),
          approved: fixtureHasApprovedResult,
        })
        .from(fixtures)
        .where(
          and(
            eq(fixtures.editionSlug, slug),
            viewAll
              ? undefined
              : inArray(
                  fixtures.id,
                  assigned.map((a) => a.fixtureId),
                ),
          ),
        )
        .orderBy(fixtures.scheduledAt, fixtures.position);
      const rounds = await tx
        .select({ round: tournamentRounds, stage: tournamentStages.kind })
        .from(tournamentRounds)
        .innerJoin(
          tournamentStages,
          eq(tournamentStages.id, tournamentRounds.stageId),
        )
        .where(
          and(
            eq(tournamentRounds.editionSlug, slug),
            viewAll
              ? undefined
              : inArray(
                  tournamentRounds.id,
                  rows.map((f) => f.roundId),
                ),
          ),
        )
        .orderBy(tournamentStages.kind, tournamentRounds.position);
      const assignments = rows.length
        ? await tx
            .select()
            .from(fixtureReferees)
            .where(
              inArray(
                fixtureReferees.fixtureId,
                rows.map((f) => f.id),
              ),
            )
        : [];
      const pools = viewAll
        ? await tx
            .select({
              id: mappools.id,
              name: mappools.name,
              roundId: mappools.roundId,
            })
            .from(mappools)
            .where(eq(mappools.editionSlug, slug))
            .orderBy(mappools.name)
        : [];
      const results = rows.length
        ? await tx
            .select()
            .from(matchResults)
            .where(
              inArray(
                matchResults.fixtureId,
                rows.map((f) => f.id),
              ),
            )
        : [];
      const stageRows = await tx
        .select()
        .from(tournamentStages)
        .where(
          and(
            eq(tournamentStages.editionSlug, slug),
            viewAll
              ? undefined
              : inArray(
                  tournamentStages.id,
                  rounds.map((r) => r.round.stageId),
                ),
          ),
        );
      const visibleTeams = new Set(
        rows.flatMap((f) => [f.homeTeamId, f.awayTeamId]),
      );
      const stages = viewAll
        ? stageRows
        : stageRows.map((s) => ({
            ...s,
            groupConfiguration: s.groupConfiguration
              ? {
                  ...s.groupConfiguration,
                  groups: s.groupConfiguration.groups
                    .map((g) => ({
                      ...g,
                      teamIds: g.teamIds.filter((id) => visibleTeams.has(id)),
                    }))
                    .filter((g) => g.teamIds.length),
                }
              : null,
          }));
      const refereeNames = assignments.length
        ? await tx
            .select({ osuId: users.osuId, username: users.username })
            .from(users)
            .where(
              inArray(
                users.osuId,
                assignments.map((a) => a.userId),
              ),
            )
        : [];
      const now = Date.now();
      return {
        eligibleReferees: viewAll ? await eligibleReferees(tx, slug) : [],
        stages,
        canManage,
        canViewAll: viewAll,
        timeZone: edition.timeZone,
        playoffs: edition.seasonSettings?.playoffs,
        playoffWeeks: edition.seasonSettings?.playoffWeeks,
        fixtures: rows.map((f) =>
          staffFixture(
            f,
            assignments
              .filter((a) => a.fixtureId === f.id)
              .map((a) => ({
                osuId: a.userId,
                username:
                  refereeNames.find((u) => u.osuId === a.userId)?.username ??
                  String(a.userId),
              })),
            results.find((r) => r.fixtureId === f.id) ?? null,
            now,
            edition.seasonSettings?.playoffs,
          ),
        ),
        rounds,
        teams: viewAll
          ? await configurationTeams(tx, slug)
          : (await officialTeams(tx, slug))
              .map((t) => ({ ...t, unpublished: false }))
              .filter((t) =>
                rows.some(
                  (f) => f.homeTeamId === t.id || f.awayTeamId === t.id,
                ),
              ),
        pools,
      };
    },
    { isolationLevel: "repeatable read" },
  );
}
export async function staffFixtures(
  actor: User,
  slug: string,
): Promise<FixtureWorkspace> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    const data = await frontendResource<FixtureWorkspace>("staffFixtures", {
      slug,
    });
    const now = Date.now();
    return {
      ...data,
      fixtures: data.fixtures.map((f) => ({
        ...f,
        ...staffFixtureStatus(
          f,
          now,
          f.result?.state === "approved" || f.result?.publishedRevision != null,
          data.playoffs,
        ),
      })),
    };
  }
  return databaseStaffFixtures(actor, slug);
}

export type FixtureWorkspace = ExplicitReadData<"staffFixtures">;

export type StaffGroupStage = Pick<
  FixtureWorkspace["stages"][number],
  "id" | "version" | "groupConfiguration" | "groupsPublishedAt"
>;
type StaffGroupWorkspace = {
  stages: StaffGroupStage[];
  rounds: Pick<
    FixtureWorkspace["rounds"][number]["round"],
    "stageId" | "id" | "name"
  >[];
  teams: Pick<
    FixtureWorkspace["teams"][number],
    "id" | "name" | "unpublished"
  >[];
  timeZone: string;
  canManage: boolean;
};

function selectGroupWorkspace(data: FixtureWorkspace): StaffGroupWorkspace {
  return {
    stages: data.stages
      .filter((stage) => stage.kind === "group")
      .map(({ id, version, groupConfiguration, groupsPublishedAt }) => ({
        id,
        version,
        groupConfiguration,
        groupsPublishedAt,
      })),
    rounds: data.rounds
      .filter(({ stage }) => stage === "group")
      .map(({ round: { id, name, stageId } }) => ({ id, name, stageId })),
    teams: data.teams.map(({ id, name, unpublished }) => ({
      id,
      name,
      unpublished,
    })),
    timeZone: data.timeZone,
    canManage: data.canManage,
  };
}

export async function staffGroupWorkspace(
  actor: User,
  slug: string,
): Promise<StaffGroupWorkspace> {
  if (remoteMode())
    return selectGroupWorkspace(await staffFixtures(actor, slug));
  const access = await staffAccess(actor);
  if (!canRead(access, "manage_fixtures", slug))
    return selectGroupWorkspace(await databaseStaffFixtures(actor, slug));
  if (!process.env.DATABASE_URL) throw new HttpError(404, "Edition not found.");
  const stageScope = and(
    eq(tournamentStages.editionSlug, slug),
    eq(tournamentStages.kind, "group"),
  );
  return db().transaction(
    async (tx) => {
      const [edition] = await tx
        .select({ timeZone: sql`${editionState.configuration}->'timeZone'` })
        .from(editionState)
        .where(
          and(
            eq(editionState.slug, slug),
            isNotNull(editionState.configuration),
          ),
        );
      if (!edition) throw new HttpError(404, "Edition not found.");
      const stages = await tx
        .select({
          id: tournamentStages.id,
          version: tournamentStages.version,
          groupConfiguration: tournamentStages.groupConfiguration,
          groupsPublishedAt: tournamentStages.groupsPublishedAt,
        })
        .from(tournamentStages)
        .where(stageScope);
      const rounds = await tx
        .select({
          id: tournamentRounds.id,
          name: tournamentRounds.name,
          stageId: tournamentRounds.stageId,
        })
        .from(tournamentRounds)
        .innerJoin(
          tournamentStages,
          eq(tournamentStages.id, tournamentRounds.stageId),
        )
        .where(and(stageScope, eq(tournamentRounds.editionSlug, slug)))
        .orderBy(tournamentRounds.position);
      const teamRows = await tx
        .select({
          id: teams.id,
          name: teams.name,
          unpublished: sql<boolean>`NOT coalesce(${officialTeam}, false)`,
        })
        .from(teams)
        .leftJoin(captains, teamCaptain)
        .where(and(eq(teams.editionSlug, slug), isNull(teams.archivedAt)))
        .orderBy(teams.name);
      return {
        stages,
        rounds,
        teams: teamRows,
        timeZone: editionSchema.shape.timeZone.parse(edition.timeZone),
        canManage: permits(access, "manage_fixtures", slug),
      };
    },
    { isolationLevel: "repeatable read" },
  );
}

async function readMatchPreview<T>(
  actor: User,
  slug: string,
  id: string,
  afterProvider: boolean,
  read: (
    reader: Reader,
    access: {
      canManage: boolean;
      canViewAll: boolean;
      playoffs?: FixtureWorkspace["playoffs"];
    },
  ) => Promise<T>,
) {
  const lookup = async () => {
    const access = await staffAccess(actor);
    if (!permits(access, "record_results", slug))
      throw new HttpError(
        403,
        afterProvider
          ? "Fixture access is required."
          : "You do not have permission for this operation.",
      );
    const canManage = permits(access, "manage_fixtures", slug);
    const validId = z.guid().safeParse(id).success;
    if (!canManage) {
      const [assignment] = validId
        ? await db()
            .select({ fixtureId: fixtureReferees.fixtureId })
            .from(fixtureReferees)
            .where(
              and(
                eq(fixtureReferees.fixtureId, id),
                eq(fixtureReferees.userId, actor.osuId),
              ),
            )
        : [];
      if (!assignment)
        throw new HttpError(403, "You are not assigned to this fixture.");
    }
    const edition = await configuredEdition(slug);
    if (!validId) throw new HttpError(404, "Fixture not found.");
    return read(db(), {
      playoffs: edition.seasonSettings?.playoffs,
      canManage,
      canViewAll: canRead(access, "manage_fixtures", slug),
    });
  };
  return process.env.DATABASE_URL && !remoteMode()
    ? readOnlyData(lookup)
    : lookup();
}

export function fixtureStatusForMatchPreview(
  actor: User,
  slug: string,
  id: string,
) {
  return readMatchPreview(actor, slug, id, false, async (reader) => {
    const [fixture] = await reader
      .select({ status: fixtures.status })
      .from(fixtures)
      .where(and(eq(fixtures.id, id), eq(fixtures.editionSlug, slug)));
    if (!fixture) throw new HttpError(404, "Fixture not found.");
    return fixture.status;
  });
}

async function matchPreviewTeamChoices(
  reader: Reader,
  actor: User,
  slug: string,
  { canManage, canViewAll }: { canManage: boolean; canViewAll: boolean },
) {
  if (canManage) return officialTeams(reader, slug);
  if (canViewAll) return configurationTeams(reader, slug);
  // A Referee's choices include the sides of their assigned fixtures in this edition.
  const assignedSides = await reader
    .select({ home: fixtures.homeTeamId, away: fixtures.awayTeamId })
    .from(fixtureReferees)
    .innerJoin(fixtures, eq(fixtures.id, fixtureReferees.fixtureId))
    .where(
      and(
        eq(fixtureReferees.userId, actor.osuId),
        eq(fixtures.editionSlug, slug),
      ),
    );
  const teamIds = [
    ...new Set(
      assignedSides
        .flatMap(({ home, away }) => [home, away])
        .filter((id) => id !== null),
    ),
  ];
  return (await officialTeams(reader, slug, teamIds)).map((team) => ({
    ...team,
    unpublished: false,
  }));
}

export function fixtureForMatchPreview(actor: User, slug: string, id: string) {
  return readMatchPreview(actor, slug, id, true, async (reader, access) => {
    const [row] = await reader
      .select({
        fixture: fixtures,
        approved: fixtureHasApprovedResult,
        result: matchResults,
      })
      .from(fixtures)
      .leftJoin(matchResults, eq(matchResults.fixtureId, fixtures.id))
      .where(and(eq(fixtures.id, id), eq(fixtures.editionSlug, slug)));
    if (!row) throw new HttpError(403, "You are not assigned to this fixture.");
    const referees = await reader
      .select({ osuId: fixtureReferees.userId, username: users.username })
      .from(fixtureReferees)
      .innerJoin(users, eq(users.osuId, fixtureReferees.userId))
      .where(eq(fixtureReferees.fixtureId, id));
    return {
      fixture: staffFixture(
        { ...row.fixture, approved: row.approved },
        referees,
        row.result,
        Date.now(),
        access.playoffs,
      ),
      teams: await matchPreviewTeamChoices(reader, actor, slug, access),
    };
  });
}

/** Private typed contract used by the MP importer. No browser-provided identity is accepted. */
async function databaseFixtureForReview(
  actor: User,
  slug: string,
  id: string,
  reader?: Reader,
  readOnly = false,
): Promise<FixtureReviewContext> {
  if (readOnly)
    await assertReadCapability(actor, "record_results", slug, reader);
  else await assertCapability(actor, "record_results", slug, reader);
  if (!z.uuid().safeParse(id).success)
    throw new HttpError(404, "Fixture not found.");
  const admin = await hasCapability(actor, "manage_fixtures", slug, reader);
  const developer = readOnly && isDeveloper(await staffAccess(actor, reader));
  const read = async (tx: Reader) => {
    const tournament = await readTournament(slug, tx);
    if (!tournament) throw new HttpError(404, "Edition not found.");
    const [fixture] = await tx
      .select({
        ...getTableColumns(fixtures),
        approved: fixtureHasApprovedResult,
      })
      .from(fixtures)
      .where(and(eq(fixtures.id, id), eq(fixtures.editionSlug, slug)));
    if (!fixture) throw new HttpError(404, "Fixture not found.");
    const [assignment] = await tx
      .select()
      .from(fixtureReferees)
      .where(
        and(
          eq(fixtureReferees.fixtureId, id),
          eq(fixtureReferees.userId, actor.osuId),
        ),
      );
    if (!admin && !developer && !assignment)
      throw new HttpError(403, "You are not assigned to this fixture.");
    const [round] = await tx
      .select({
        ...getTableColumns(tournamentRounds),
        stage: tournamentStages.kind,
      })
      .from(tournamentRounds)
      .innerJoin(
        tournamentStages,
        eq(tournamentStages.id, tournamentRounds.stageId),
      )
      .where(eq(tournamentRounds.id, fixture.roundId));
    const {
      exhibitionSides,
      groupSeeds: _groupSeeds,
      approved,
      ...fixtureRecord
    } = fixture;
    void _groupSeeds;
    const sides = openExhibitionSides(
      { ...fixtureRecord, exhibitionSides },
      round?.stage,
    );
    const official = sides
      ? exhibitionParticipants(sides).map((side) => ({
          ...side,
          captainId: null,
          members: [] as { osuId: number; username: string }[],
        }))
      : await officialTeams(tx, slug);
    const home = official.find(
      (t) => t.id === (sides?.redId ?? fixture.homeTeamId),
    );
    const away = official.find(
      (t) => t.id === (sides?.blueId ?? fixture.awayTeamId),
    );
    if (!home || !away)
      throw new HttpError(
        409,
        "Both teams must have finalized published identities and rosters before reporting.",
      );
    const [pool] = fixture.mappoolId
      ? await tx
          .select({
            id: mappools.id,
            name: mappools.name,
            version: mappools.version,
            fmMode: editionState.fmMode,
            fmRestrictions: editionState.fmRestrictions,
          })
          .from(mappools)
          .innerJoin(editionState, eq(editionState.slug, mappools.editionSlug))
          .where(eq(mappools.id, fixture.mappoolId))
      : [];
    const maps = pool
      ? (
          await tx
            .select({
              beatmapId: mappoolEntries.beatmapId,
              category: mappoolEntries.category,
              position: mappoolEntries.position,
              metadata: mappoolEntries.metadata,
            })
            .from(mappoolEntries)
            .where(eq(mappoolEntries.poolId, pool.id))
        ).map(({ beatmapId, category, position, metadata }) => {
          const title =
            metadata?.artist && metadata?.title
              ? `${metadata.artist} — ${metadata.title}`
              : metadata?.title || undefined;
          const difficulty = metadata?.difficulty || undefined;
          return {
            beatmapId,
            category,
            position,
            ...(title ? { title } : {}),
            ...(difficulty ? { difficulty } : {}),
          };
        })
      : [];
    const exEvents = await tx
      .select({ id: refereeEvents.id, payload: refereeEvents.payload })
      .from(refereeEvents)
      .where(eq(refereeEvents.fixtureId, id))
      .orderBy(refereeEvents.ordinal);
    const selections = projectRefereeSelections(exEvents);
    const exDeclarations = selections
      .filter((selection) => selection.kind !== "ban" && !selection.voided)
      .map(({ id, beatmapId, exMode }) => ({
        id,
        beatmapId,
        exMode: Boolean(exMode),
      }));
    // An absent Tier map requires manual review. An empty map flags missing evidence.
    let exLineupTiers: Record<string, number> | undefined;
    if (
      seasonSettings(tournament.edition).exTiers &&
      round?.stage !== "exhibition" &&
      exDeclarations.some((declaration) => declaration.exMode)
    ) {
      const [draft] = await tx
        .select({
          board: draftSessions.publicSnapshot,
          turnSequence: draftTurnSequence,
        })
        .from(draftSessions)
        .where(eq(draftSessions.editionSlug, slug));
      exLineupTiers = {};
      if (draft?.board && draft.board.state !== "aborted") {
        const tiers = draftBoardTiers(draft.board, draft.turnSequence);
        for (const { osuId } of [...home.members, ...away.members]) {
          const tier = tiers.get(osuId);
          if (tier !== undefined) exLineupTiers[osuId] = tier;
        }
      }
    }
    const refereeBans: MatchBan[] = [];
    const seenBanBeatmaps = new Set<number>();
    for (const selection of selections) {
      if (selection.kind !== "ban" || selection.voided) continue;
      if (selection.teamId !== home.id && selection.teamId !== away.id)
        continue;
      if (selection.category.toUpperCase() === "TB") continue;
      if (seenBanBeatmaps.has(selection.beatmapId)) continue;
      seenBanBeatmaps.add(selection.beatmapId);
      const poolEntry =
        maps.find(
          (m) =>
            m.beatmapId === selection.beatmapId &&
            m.category.toUpperCase() === selection.category.toUpperCase(),
        ) ?? maps.find((m) => m.beatmapId === selection.beatmapId);
      refereeBans.push({
        teamId: selection.teamId,
        beatmapId: selection.beatmapId,
        category: poolEntry?.category ?? selection.category,
        ...(poolEntry
          ? { slot: slotLabel(poolEntry.category, poolEntry.position) }
          : {}),
        order: refereeBans.length + 1,
      });
    }
    const [result] = await tx
      .select()
      .from(matchResults)
      .where(eq(matchResults.fixtureId, id));
    return {
      exDeclarations,
      ...(exLineupTiers && { exLineupTiers }),
      ...(refereeBans.length ? { refereeBans } : {}),
      fixture: {
        ...fixtureRecord,
        status: fixtureStatusAt(fixtureRecord, Date.now(), approved),
        homeTeamId: home.id,
        awayTeamId: away.id,
        ...(sides
          ? { exhibitionSides: sides, openExhibition: true as const }
          : {}),
      },
      round,
      teams: [home, away] as const,
      pool: pool
        ? {
            id: pool.id,
            version: pool.version,
            name: pool.name,
            fmMode: pool.fmMode,
            fmRestrictions: pool.fmRestrictions,
            entries: maps,
          }
        : null,
      result: result ?? null,
      canApprove: admin,
      canRecord:
        admin ||
        (Boolean(assignment) &&
          (await hasCapability(actor, "record_results", slug, tx))),
      canViewAll: admin || developer,
    };
  };
  return reader
    ? read(reader)
    : db().transaction(read, { isolationLevel: "repeatable read" });
}
export async function fixtureForReview(
  actor: User,
  slug: string,
  id: string,
  reader?: Reader,
  readOnly = false,
): Promise<FixtureReviewContext> {
  if (remoteMode()) {
    await assertRemoteSubject(actor.osuId);
    return frontendResource<FixtureReviewContext>("fixtureForReview", {
      slug,
      id,
    });
  }
  return databaseFixtureForReview(actor, slug, id, reader, readOnly);
}
