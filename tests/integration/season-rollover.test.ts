import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import { afterAll, expect, it, vi } from "vitest";
import { closeDb, db } from "../../src/db";
import {
  awardSettings,
  discordResultSettings,
  pickemSettings,
  refereeKeyRulesTemplates,
  refereeRoundKeyRules,
  editionEvents,
  fixtures,
  mappoolEntries,
  mappools,
  registrations,
  teams,
  tournamentRounds,
  tournamentStages,
  users,
} from "../../src/db/schema";
import { updateCaptains } from "../../src/lib/captains";
import { draftCommand, pickPlayer } from "../../src/lib/draft";
import { copySection } from "../../src/lib/tournament-write-contracts";
import { awardCommand } from "../../src/lib/awards";
import { awardWorkspace } from "../../src/lib/award-reads";
import { rebuildAwardWeeks } from "../../src/lib/copy-calendar";
import { pickemAdminRead, pickemEnabled } from "../../src/lib/pickem";
import { participantConfiguration } from "../../src/lib/participant-configuration";
import { copiedTurnSequence } from "../../src/lib/draft-order";
import { publicDraft, staffDraft } from "../../src/lib/draft-reads";
import { fixtureCommand } from "../../src/lib/fixtures";
import { previewGroupSchedule } from "../../src/lib/group-schedule";
import { previewKnockout } from "../../src/lib/knockout-schedule";
import { playoffFormat, playoffStandings } from "../../src/lib/playoff-format";
import { publicCompetition } from "../../src/lib/public-competition";
import { submitRegistration } from "../../src/lib/registrations";
import { resultCommand } from "../../src/lib/results";
import { previewCopy } from "../../src/lib/season-copy-server";
import { reviewApplication } from "../../src/lib/staff";
import { updateTeams } from "../../src/lib/teams";
import { readTournament } from "../../src/lib/tournament-reads";
import { createTournament, tournamentCommand } from "../../src/lib/tournaments";
import { assertTestDatabase } from "../database";
import { edition } from "../fixtures/edition";
import { seedEditions } from "../fixtures/editions";
import { syntheticScoringRules } from "../fixtures/match";
import { seedResultReview, seedStoredReview } from "../fixtures/results";

const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 9500001, username: "Synthetic Admin" };
const referee = { osuId: 9500002, username: "Synthetic Referee" };
const slug = "next-cup";
const format = playoffFormat(slug, "four-groups-v1")!;
const fixture = (input: object) =>
  fixtureCommand(admin, slug, { confirmed: true, ...input });
const tournament = async (input: object) =>
  tournamentCommand(admin, slug, {
    confirmed: true,
    expectedRevision: (await readTournament(slug))!.revision,
    ...input,
  });

async function approve({
  source,
  importId,
  context,
}: Awaited<ReturnType<typeof seedStoredReview>>) {
  const { id, editionSlug, version } = context.fixture;
  const common = { confirmed: true, expectedFixtureVersion: version };
  const submitted = await resultCommand(admin, editionSlug, id, {
    ...common,
    action: "submit",
    requestKey: randomUUID(),
    expectedVersion: 1,
    importId,
    rulesConfirmed: true,
    sourceChangesConfirmed: true,
    publicNote: "",
    decisions: source.games.map((g) => ({
      gameId: g.id,
      included: true,
      complianceConfirmed: true,
      reason: "Synthetic review",
      substitutions: [],
    })),
  });
  await resultCommand(admin, editionSlug, id, {
    ...common,
    action: "approve_publish",
    requestKey: randomUUID(),
    expectedVersion: submitted.review.context.result!.version,
    revision: 1,
    progressionAcknowledged: true,
  });
}

async function seedPreviousSeason() {
  const previous = await seedResultReview(
    admin.osuId,
    referee.osuId,
    9510000,
    "group",
    true,
  );
  await approve(previous);
  await seedEditions([
    {
      ...edition,
      status: "completed",
      season: "11",
      registration: {
        ...edition.registration!,
        enabled: false,
        questions: [
          {
            id: "intro",
            label: "Synthetic intro",
            required: false,
            type: "text",
            maxLength: 200,
          },
        ],
        publicIntroductionQuestionId: "intro",
      },
      streamerRooms: [
        { osuId: referee.osuId, url: "https://example.org/room" },
      ],
      community: {
        qq: { id: "123456", href: "https://qm.qq.com/q/test" },
        discord: "https://discord.gg/test",
      },
      schedule: [
        {
          label: "group_stage",
          kind: "group",
          at: "2025-01-01T00:00:00Z",
          endAt: "2025-01-02T00:00:00Z",
        },
      ],
      rosterCapacity: 2,
      draftPreset: { mode: "snake", rounds: 1 },
      seasonSettings: { playoffs: "four-groups-v1" },
    },
  ]);
  await db()
    .update(tournamentRounds)
    .set({
      standingsRules: {
        version: "synthetic-v1",
        winPoints: 3,
        lossPoints: 0,
        drawPoints: null,
        tiebreakers: ["points", "map_difference", "maps_won"],
      },
    })
    .where(eq(tournamentRounds.id, previous.context.round.id));
  const base = { editionSlug: edition.slug };
  await db()
    .update(tournamentStages)
    .set({
      groupConfiguration: {
        version: "old",
        groups: ["A", "B", "C", "D"].map((name, i) => ({
          key: "old-" + i,
          name,
          teamIds: i === 0 ? [previous.home.teamId] : [],
        })),
      },
    })
    .where(eq(tournamentStages.editionSlug, edition.slug));
  const reminders = {
    ...base,
    revision: 4,
    items: [{ id: "test", title: "Roll", content: "Synthetic reminder" }],
  };
  await db().insert(refereeKeyRulesTemplates).values(reminders);
  await db()
    .insert(refereeRoundKeyRules)
    .values({
      ...reminders,
      roundId: previous.context.round.id,
      updatedBy: admin.osuId,
    });
  await db()
    .insert(pickemSettings)
    .values({ ...base, enabled: true, version: 4 });
  await db()
    .insert(discordResultSettings)
    .values({
      ...base,
      revision: 3,
      locale: "zh-Hant",
      destinationId: randomUUID(),
      sealedUrl: "synthetic-inaccessible",
      enabled: true,
    });
  await db()
    .insert(awardSettings)
    .values({
      ...base,
      thresholds: { mvp: 7, mip: 6, rookie: 5, rookieTier: 4 },
      weeks: [
        {
          number: 1,
          startsAt: "2025-01-01T00:00:00Z",
          endsAt: "2025-01-08T00:00:00Z",
        },
      ],
    });
  await db()
    .update(mappools)
    .set({ referenceSr: 5.1, plannedSlotCounts: { NM: 3 } })
    .where(eq(mappools.id, previous.poolId!));
  const [stage] = await db()
    .insert(tournamentStages)
    .values({ editionSlug: edition.slug, kind: "knockout" })
    .returning();
  const elimination = await db()
    .insert(tournamentRounds)
    .values(
      format.pools.map((name, i) => ({
        stageId: stage.id,
        editionSlug: edition.slug,
        position: i + 1,
        name,
        scoringRules: syntheticScoringRules,
      })),
    )
    .returning();
  await db()
    .insert(mappools)
    .values(
      elimination.map((r) => ({
        ...base,
        name: r.name,
        roundId: r.id,
        referenceSr: 5.5,
        plannedSlotCounts: { NM: 3 },
      })),
    );
  return previous;
}

async function registerPlayers(returningCaptain: number) {
  const current = (await readTournament(slug))!.edition;
  const registration = {
    ...edition.registration!,
    questions: current.questionTemplate!,
    publicIntroductionQuestionId: current.introductionTemplateId,
  };
  await tournament({
    action: "registration",
    registration: { ...registration, enabled: false },
  });
  await tournament({ action: "publication", published: true });
  await expect(
    tournament({ action: "registration", registration }),
  ).rejects.toMatchObject({ status: 409 });
  const active = await tournament({
    action: "registration",
    registration,
    confirmPublicIntroduction: true,
  });
  const players = Array.from({ length: 32 }, (_, i) => ({
    osuId: i ? 9520000 + i : returningCaptain,
    username: "Synthetic Player " + i,
  }));
  await db().insert(users).values(players.slice(1));
  for (const player of players) {
    const application = await submitRegistration(player, slug, {
      configurationVersion: active.revision,
      rulesVersion: current.rules!.version,
      rulesAcknowledged: true,
      eligibilityAcknowledged: true,
      answers: { intro: "Synthetic introduction" },
    });
    expect(application.status).toBe("pending");
    await reviewApplication(admin, application.id, {
      status: "accepted",
      expectedUpdatedAt: application.updatedAt.toISOString(),
      confirmed: true,
    });
  }
  await tournament({
    action: "registration",
    registration: { ...registration, enabled: false },
  });
  const { name, season, summary, timeZone, branding } = current;
  await tournament({
    action: "general",
    name,
    season,
    summary,
    timeZone,
    branding,
    status: "live",
  });
  return players;
}

async function draftTeams(
  players: Awaited<ReturnType<typeof registerPlayers>>,
) {
  const current = (await readTournament(slug))!.edition;
  const captains = players.slice(0, 16);
  const state = () => staffDraft(admin, slug);
  let version = (await state()).edition!.setupVersion;
  async function setup(
    update: typeof updateCaptains | typeof updateTeams,
    command: object,
  ) {
    const result = await update(admin, slug, {
      confirmed: true,
      expectedVersion: version,
      command,
    });
    version = result.version;
  }
  for (const { osuId } of captains)
    await setup(updateCaptains, { action: "appoint", userId: osuId });
  await setup(updateTeams, {
    action: "configure",
    teams: captains.map((c, i) => ({
      name: "Synthetic Team " + i,
      captainId: c.osuId,
      capacity: current.rosterCapacity,
    })),
  });
  await setup(updateCaptains, {
    action: "publish",
    published: true,
    poolPublished: false,
  });
  await setup(updateTeams, { action: "publish_all_identities" });
  await setup(updateCaptains, { action: "lock" });
  const rows = await db()
    .select()
    .from(teams)
    .where(eq(teams.editionSlug, slug))
    .orderBy(asc(teams.captainId));
  const ids = rows.map((t) => t.id);
  const turnSequence = copiedTurnSequence(current.draftPreset!, ids);
  const draft = async (action: string, fields: object = {}) =>
    draftCommand(admin, slug, {
      expectedVersion: (await state()).session?.version ?? 0,
      confirmed: true,
      command: { action, ...fields },
    });
  await draft("configure", {
    useCopiedOrder: true,
    turnSequence,
    expectedSetupVersion: version,
  });
  for (const action of ["ready", "start", "publish"]) await draft(action);
  for (const [i, id] of turnSequence.entries()) {
    const session = (await state()).session!;
    await pickPlayer(captains[ids.indexOf(id)], slug, {
      sessionId: session.id,
      turnIndex: session.turnIndex,
      candidateId: players[16 + i].osuId,
      expectedVersion: session.version,
      idempotencyKey: randomUUID(),
    });
  }
  expect((await publicDraft(slug))!.picks.map((p) => p.team.id)).toEqual(
    turnSequence,
  );
  version = (await draft("finalize")).edition!.setupVersion;
  for (const teamId of ids)
    await setup(updateTeams, {
      action: "publish",
      teamId,
      identityPublished: true,
      rosterPublished: true,
    });
  return ids;
}

async function publish(rows: { id: string; version: number }[]) {
  await fixture({
    action: "bulk_publish",
    targets: rows.map((f) => ({ fixtureId: f.id, expectedVersion: f.version })),
  });
}

async function preparePools(templatePoolId: string) {
  const rounds = await db()
    .select()
    .from(tournamentRounds)
    .where(eq(tournamentRounds.editionSlug, slug))
    .orderBy(asc(tournamentRounds.position));
  const group = rounds.find((r) => r.standingsRules)!;
  const knockout = rounds.filter((r) => r.stageId !== group.stageId);
  // Synthetic pool contents match the three games provided by seedStoredReview.
  const pools = await db()
    .select()
    .from(mappools)
    .where(eq(mappools.editionSlug, slug));
  expect(pools).toHaveLength(4);
  for (const p of pools) {
    expect(p).toMatchObject({
      plannedSlotCounts: { NM: 3 },
      referenceSr: p.roundId === group.id ? 5.1 : 5.5,
      publishedAt: null,
      lockedAt: null,
      mappackUrl: null,
    });
    expect(
      await db()
        .select()
        .from(mappoolEntries)
        .where(eq(mappoolEntries.poolId, p.id)),
    ).toHaveLength(0);
  }
  const [reminder] = await db()
    .select()
    .from(refereeRoundKeyRules)
    .where(eq(refereeRoundKeyRules.editionSlug, slug));
  expect(reminder).toMatchObject({
    roundId: group.id,
    revision: 1,
    items: [{ title: "Roll" }],
  });
  const [template] = await db()
    .select()
    .from(refereeKeyRulesTemplates)
    .where(eq(refereeKeyRulesTemplates.editionSlug, slug));
  expect(template).toMatchObject({ revision: 1, items: reminder.items });
  await db()
    .update(mappools)
    .set({ publishedAt: new Date() })
    .where(eq(mappools.editionSlug, slug));
  const entries = await db()
    .select()
    .from(mappoolEntries)
    .where(eq(mappoolEntries.poolId, templatePoolId));
  await db()
    .insert(mappoolEntries)
    .values(
      pools.flatMap((p) =>
        entries.map(({ position, beatmapId, category, metadata }) => ({
          poolId: p.id,
          position,
          beatmapId,
          category,
          metadata,
        })),
      ),
    );
  const pool = (roundId: string) =>
    pools.find((p) => p.roundId === roundId)!.id;

  return { group, knockout, pool };
}
type Rounds = Awaited<ReturnType<typeof preparePools>>;
type Play = (id: string, awayWins: boolean) => Promise<void>;

async function playGroups(ids: string[], { group, pool }: Rounds, play: Play) {
  const [stageBefore] = await db()
    .select()
    .from(tournamentStages)
    .where(eq(tournamentStages.id, group.stageId));
  expect(stageBefore.groupsPublishedAt).toBeNull();
  const copied = stageBefore.groupConfiguration!.groups;
  expect(copied.map((g) => g.name)).toEqual(["A", "B", "C", "D"]);
  expect(
    copied.every((g) => !g.key.startsWith("old-") && !g.teamIds.length),
  ).toBe(true);
  const setup = await fixture({
    action: "stage_groups",
    stageId: group.stageId,
    expectedVersion: 0,
    published: true,
    configuration: {
      groups: copied.map(({ key, name }, i) => ({
        key,
        name,
        teamIds: ids.slice(i * 4, i * 4 + 4),
      })),
    },
  });
  const stage = setup.stages.find((s) => s.id === group.stageId)!;
  const groups = stage.groupConfiguration!.groups;
  const schedule = {
    stageId: stage.id,
    expectedVersion: stage.version,
    roundId: group.id,
    startDate: "2098-11-01",
    endDate: "2098-12-25",
    times: ["17:00", "19:00", "21:00"],
  };
  const preview = await previewGroupSchedule(admin, slug, {
    ...schedule,
    action: "preview_group_schedule",
  });
  await fixture({
    ...schedule,
    action: "create_group_schedule",
    expectedFingerprint: preview.fingerprint,
  });
  const games = await db()
    .update(fixtures)
    .set({ mappoolId: pool(group.id) })
    .where(eq(fixtures.roundId, group.id))
    .returning();
  expect(games).toHaveLength(24);
  await publish(games);
  // Reverse each input order so taking the first three teams would fail.
  for (const f of games)
    await play(f.id, ids.indexOf(f.awayTeamId!) > ids.indexOf(f.homeTeamId!));

  return groups;
}

async function seedPlayoffs(
  ids: string[],
  { group, knockout, pool }: Rounds,
  groups: Awaited<ReturnType<typeof playGroups>>,
) {
  const params = {
    stageId: group.stageId,
    pairs: [
      [groups[0].key, groups[2].key],
      [groups[1].key, groups[3].key],
    ],
    roundIds: knockout.map((r) => r.id),
    poolIds: knockout.map((r) => pool(r.id)),
  };
  const plan = await previewKnockout(admin, slug, {
    ...params,
    action: "preview_knockout",
  });
  await fixture({
    ...params,
    action: "create_knockout",
    expectedFingerprint: plan.fingerprint,
  });
  const seeded = await fixture({
    action: "resolve_knockout_seeds",
    knockoutStageId: knockout[0].stageId,
  });
  const finals = seeded.fixtures.filter((f) => f.roundId !== group.id);
  const qualifiers = finals.flatMap((f) => {
    if (!f.groupSeeds) return [];
    return (["home", "away"] as const).map((side) => {
      const seed = f.groupSeeds![side]!;
      const team = groups
        .find((g) => g.key === seed.groupKey)!
        .teamIds.at(-seed.rank);
      expect(side === "home" ? f.homeTeamId : f.awayTeamId).toBe(team);
      return team;
    });
  });
  expect(new Set(qualifiers)).toEqual(
    new Set(ids.filter((_, i) => i % 4 !== 0)),
  );
  await publish(finals);
}

async function playFinals(play: Play) {
  const outcomes = new Map<string, { winner: string; loser: string }>();
  for (const game of format.games) {
    const [f] = await db()
      .select()
      .from(fixtures)
      .where(
        and(eq(fixtures.editionSlug, slug), eq(fixtures.label, game.label)),
      );
    for (const side of ["home", "away"] as const) {
      const slot = game[side];
      if (typeof slot !== "number")
        expect(side === "home" ? f.homeTeamId : f.awayTeamId).toBe(
          outcomes.get(slot.match)![slot.outcome],
        );
    }
    const awayWins = game.label === "W1" || game.label === "GF";
    if (game.label === "GF") {
      // Make the completion transaction close an open registration window.
      await tournament({
        action: "registration",
        registration: edition.registration,
      });
      expect((await readTournament(slug))!.edition).toMatchObject({
        status: "live",
        registration: { enabled: true },
      });
    }
    await play(f.id, awayWins);
    outcomes.set(game.label, {
      winner: awayWins ? f.awayTeamId! : f.homeTeamId!,
      loser: awayWins ? f.homeTeamId! : f.awayTeamId!,
    });
  }
  return outcomes.get("GF")!.winner;
}

afterAll(async () => {
  await closeDb();
  vi.unstubAllEnvs();
});
it.skipIf(!url)(
  "advances a copied season from registration through ranked group seeds to one audited final",
  async () => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
    vi.stubEnv("PRIVACY_CONTACT_OSU_ID", String(admin.osuId));
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await db().insert(users).values([admin, referee]);
    const previous = await seedPreviousSeason();
    const snapshot = await publicCompetition(edition.slug);
    expect(snapshot!.fixtures[0].result).toBeTruthy();
    const { source, revision, digest } = await previewCopy(admin, edition.slug);
    const created = await createTournament(admin, {
      name: "Synthetic next cup",
      season: "12",
      slug,
      confirmed: true,
      copy: {
        source,
        revision,
        digest,
        sections: copySection.options,
      },
    });
    expect(created.edition).toMatchObject({
      introductionTemplateId: "intro",
      pickemPreset: true,
      streamerRooms: [{ osuId: referee.osuId }],
      community: { qq: { id: "123456" }, discord: "https://discord.gg/test" },
      schedule: [
        { label: "group_stage", kind: "group", at: null, endAt: null },
      ],
      published: false,
      registration: null,
      seasonSettings: { playoffs: "four-groups-v1" },
      draftPreset: { mode: "snake", rounds: 1 },
    });
    expect(
      await db()
        .select()
        .from(registrations)
        .where(eq(registrations.editionSlug, slug)),
    ).toHaveLength(0);
    expect(
      await db().select().from(fixtures).where(eq(fixtures.editionSlug, slug)),
    ).toHaveLength(0);
    const participant = participantConfiguration(created.edition);
    for (const key of [
      "introductionTemplateId",
      "pickemPreset",
      "awardWeekTemplate",
      "streamerRooms",
    ])
      expect(participant).not.toHaveProperty(key);
    expect(await pickemEnabled(slug)).toBe(false);
    expect((await pickemAdminRead(slug, admin)).preset).toBe(true);
    const [discord] = await db()
      .select()
      .from(discordResultSettings)
      .where(eq(discordResultSettings.editionSlug, slug));
    expect(discord).toMatchObject({
      locale: "zh-Hant",
      revision: 1,
      enabled: false,
      proposalsEnabled: false,
      sealedUrl: null,
      destinationId: null,
      proposalSealedUrl: null,
      proposalDestinationId: null,
    });
    const [awards] = await db()
      .select()
      .from(awardSettings)
      .where(eq(awardSettings.editionSlug, slug));
    expect(awards).toMatchObject({ weeks: [], thresholds: { mvp: 7 } });
    const workspace = await awardWorkspace(admin, slug);
    expect(workspace.awardWeekTemplate).toEqual(
      created.edition.awardWeekTemplate,
    );
    const weeks = rebuildAwardWeeks(
      workspace.awardWeekTemplate!,
      "2098-11-01T00:00:00Z",
    )!;
    expect(weeks[0].endsAt).toBe("2098-11-08T00:00:00.000Z");
    const configured = await awardCommand(admin, slug, {
      action: "configure",
      weeks,
      confirmed: true,
      expectedVersion: workspace.version,
    });
    expect(configured.weeks).toEqual(weeks);
    const players = await registerPlayers(previous.home.captainId);
    const ids = await draftTeams(players);
    expect(ids).not.toContain(previous.home.teamId);
    let matchIndex = 0;
    async function play(id: string, awayWins: boolean) {
      await approve(
        await seedStoredReview(admin, slug, id, admin.osuId, {
          matchIndex: ++matchIndex,
          awayWins,
        }),
      );
    }
    const rounds = await preparePools(previous.poolId!);
    const groups = await playGroups(ids, rounds, play);
    await seedPlayoffs(ids, rounds, groups);
    const champion = await playFinals(play);
    const done = (await publicCompetition(slug))!;
    expect(done.fixtures.filter((f) => f.result)).toHaveLength(38);
    expect(done.fixtures.filter((f) => f.label === "GF")).toHaveLength(1);
    expect(playoffStandings(slug, done.fixtures, done.playoffs)[0].teamId).toBe(
      champion,
    );
    expect((await readTournament(slug))!.edition).toMatchObject({
      status: "completed",
      registration: { enabled: false },
    });
    const audit = await db()
      .select()
      .from(editionEvents)
      .where(
        and(
          eq(editionEvents.editionSlug, slug),
          eq(editionEvents.kind, "tournament_playoff_completed"),
        ),
      );
    expect(audit.map((e) => e.detail)).toMatchObject([{ champion }]);
    expect(await previewCopy(admin, source)).toMatchObject({
      revision,
      digest,
    });
    expect(await publicCompetition(source)).toEqual(snapshot);
  },
  30_000,
);
