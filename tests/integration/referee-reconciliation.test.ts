import { randomUUID } from "node:crypto";
import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { and, sql, eq } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  matchResults,
  matchGames,
  resultGameClaims,
  refereeEvents,
  refereeReconciliations,
  fixtureCommentators,
  fixtureReferees,
  fixtureStreams,
  matchImports,
  mappools,
  fixtures,
  resultAuditEvents,
  staffRoles,
  tournamentRounds,
  users,
} from "../../src/db/schema";
import {
  seedRefereeFixture,
  syntheticRefereePolicy,
  refereeTestAdmin as admin,
  refereeTestUser as actor,
} from "../fixtures/referee";
import { assertTestDatabase } from "../database";
import { matchReview } from "../../src/lib/result-review";
import { resultCommand } from "../../src/lib/results";
import {
  publicCompetition,
  publicFixture,
} from "../../src/lib/public-competition";
import { refereeCommand } from "../../src/lib/referee";
import {
  refereeWorkspace,
  type RefereeWorkspace,
} from "../../src/lib/referee-workspace";
import {
  refereeReconciliation,
  reconcileRefereeAttempt,
} from "../../src/lib/referee-reconciliation";
import {
  GET,
  POST as route,
} from "../../src/app/api/admin/tournaments/[edition]/matches/[fixtureId]/referee/reconciliation/route";
import {
  reconcileRefereeAttemptWrite,
  refereeReconciliationReceipt,
} from "../../src/lib/referee-write-contracts";
import { syntheticMatchId } from "../fixtures/match";
import { matchSourceSchema } from "../../src/lib/match-model";
import { extendedSchemas } from "../../src/lib/extended-read-resources";
vi.mock("../../src/data/streamer-channels.json", () => ({
  default: {
    live: { "test-cup": { 891001: "https://stream.example.test/123" } },
    archive: {},
  },
}));
const origin = "https://oclr.example.test";
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => actor,
}));
function post(fixtureId: string, input: unknown) {
  return route(
    new Request(
      origin +
        reconcileRefereeAttemptWrite.path
          .replace("{edition}", "test-cup")
          .replace("{fixtureId}", fixtureId),
      {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(input),
      },
    ),
    { params: Promise.resolve({ edition: "test-cup", fixtureId }) },
  );
}
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("saved referee MP reconciliation boundaries", () => {
  let fixtureId: string, w: RefereeWorkspace;
  beforeAll(() => {
    assertTestDatabase(url);
    if (new URL(url!).pathname === "/oclr_frontend_test")
      throw Error("Not the preview DB");
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  async function refereeStep(extra: Record<string, unknown>, user = actor) {
    w = (
      await refereeCommand(user, "test-cup", fixtureId, {
        ...extra,
        requestKey: randomUUID(),
        expectedRevision: w.session?.revision ?? 0,
        dependencyFingerprint: w.dependencyFingerprint,
      })
    ).workspace;
  }
  async function prepareFixture(openExhibition = false) {
    await db().execute(sql`TRUNCATE edition_state,users CASCADE`);
    const setup = await seedRefereeFixture(false, openExhibition);
    fixtureId = setup.fixtureId;
    await db()
      .update(tournamentRounds)
      .set({ scoringRules: { ...setup.workspace.rules!, exPlayersPerTeam: 1 } })
      .where(eq(tournamentRounds.id, setup.workspace.fixture.roundId));
    w = await refereeWorkspace(admin, "test-cup", fixtureId);
    await refereeStep(
      {
        action: "configure_policy",
        policy: syntheticRefereePolicy,
        expectedPolicyRevision: 0,
      },
      admin,
    );
    await refereeStep({
      action: "set_order",
      firstBanTeamId: w.teams[0].id,
      firstPickTeamId: w.teams[1].id,
    });
    await refereeStep({
      action: "record_selection",
      entryId: w.maps.find((m) => m.beatmapId === 10004)!.id,
    });
    await refereeStep({
      action: "record_selection",
      entryId: w.maps.find((m) => m.beatmapId === 10001)!.id,
    });
  }
  beforeEach(() => prepareFixture());
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  async function command() {
    const data = await refereeReconciliation(actor, "test-cup", fixtureId);
    const source = data.sources.find((s) => s.current)!;
    const game = source.games.find((g) => g.beatmapId === 10001)!;
    return {
      requestKey: randomUUID(),
      expectedRevision: data.revision,
      expectedSessionRevision: data.sessionRevision,
      dependencyFingerprint: data.dependencyFingerprint,
      attemptId: data.rows[0].attemptId,
      importId: source.importId,
      sourceFingerprint: source.fingerprint,
      gameId: game.id,
    };
  }
  it("projects all active assigned match staff (including admin referees) and withholds revoked or unpublished assignments", async () => {
    const substitute = { osuId: 891003, username: "Synthetic Admin Substitute" };
    await db().insert(users).values(substitute);
    await db()
      .insert(staffRoles)
      .values(([
        { userId: actor.osuId, role: "referee", aboutPublished: true },
        {
          userId: admin.osuId,
          role: "referee",
          editionSlug: "test-cup",
          aboutPublished: false,
        },
        { userId: admin.osuId, role: "streamer", aboutPublished: false },
        {
          userId: substitute.osuId,
          role: "admin",
          editionSlug: "test-cup",
          aboutPublished: false,
        },
        { userId: actor.osuId, role: "commentator", aboutPublished: true },
        {
          userId: admin.osuId,
          role: "commentator",
          editionSlug: "test-cup",
          aboutPublished: true,
        },
        {
          userId: substitute.osuId,
          role: "commentator",
          editionSlug: "test-cup",
          aboutPublished: false,
        },
      ] as const).map((grant) => ({ ...grant, grantedBy: admin.osuId })));
    await db().insert(fixtureReferees).values(
      [admin, substitute].map(({ osuId }) => ({
        fixtureId,
        userId: osuId,
        assignedBy: admin.osuId,
      })),
    );
    await db().insert(fixtureCommentators).values(
      [actor, admin, substitute].map(({ osuId }) => ({
        fixtureId,
        userId: osuId,
        assignedBy: admin.osuId,
        source: "staff" as const,
        confirmedTimeZone: "Asia/Taipei",
      })),
    );
    await db().insert(fixtureStreams).values({
      fixtureId,
      userId: admin.osuId,
      assignedBy: admin.osuId,
      source: "staff",
      confirmedTimeZone: "Asia/Taipei",
    });

    expect((await publicCompetition("test-cup"))?.fixtures).toContainEqual(
      expect.objectContaining({
        id: fixtureId,
        referees: [substitute.username, actor.username, admin.username],
        commentators: [substitute.username, actor.username, admin.username],
        streamer: admin.username,
        streamerUrl: "https://stream.example.test/123",
      }),
    );
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(staffRoles.userId, admin.osuId), eq(staffRoles.role, "commentator")),
      );
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(
        and(eq(staffRoles.userId, admin.osuId), eq(staffRoles.role, "streamer")),
      );
    const updatedFixture = (await publicCompetition("test-cup"))?.fixtures.find(
      (fixture) => fixture.id === fixtureId,
    );
    expect(updatedFixture).toBeDefined();
    expect(updatedFixture).not.toHaveProperty("streamer");
    expect(updatedFixture).not.toHaveProperty("streamerUrl");
    expect(updatedFixture?.commentators).toEqual([
      substitute.username,
      actor.username,
    ]);
    await db()
      .update(fixtures)
      .set({ publishedAt: null })
      .where(eq(fixtures.id, fixtureId));
    expect((await publicCompetition("test-cup"))?.fixtures).toEqual([]);
  });
  it("publishes a reviewed referee series without MP data and rejects stale revisions", async () => {
    const [result] = await db()
      .delete(matchResults)
      .where(eq(matchResults.fixtureId, fixtureId))
      .returning();
    await db()
      .delete(matchGames)
      .where(eq(matchGames.importId, result.latestImportId!));
    await db()
      .delete(matchImports)
      .where(eq(matchImports.id, result.latestImportId!));

    const home = w.teams[0].id;
    const away = w.teams[1].id;
    const resolve = (winnerTeamId: string | null) =>
      refereeStep({
        action: "resolve_attempt",
        pickId: w.projection.lastSelectionId,
        status: winnerTeamId ? "completed" : "aborted",
        winnerTeamId,
      });
    const submit = (review: Awaited<ReturnType<typeof matchReview>>) => ({
      action: "submit_referee",
      confirmed: true,
      expectedVersion: review.context.result?.version ?? 0,
      expectedFixtureVersion: review.context.fixture.version,
      refereeRevision: review.refereeReview!.revision,
      dependencyFingerprint: review.refereeReview!.dependencyFingerprint,
      publicNote: "",
      requestKey: randomUUID(),
    });

    const incomplete = await matchReview(actor, "test-cup", fixtureId);
    expect(incomplete.refereeReview?.blocker).toBeTruthy();
    await expect(
      resultCommand(actor, "test-cup", fixtureId, submit(incomplete)),
    ).rejects.toMatchObject({ status: 409 });
    await refereeStep({
      action: "declare_ex",
      pickId: w.projection.lastSelectionId,
      enabled: true,
    });
    await resolve(null);
    await refereeStep({
      action: "replay_attempt",
      pickId: w.projection.lastSelectionId,
    });
    await resolve(home);
    await refereeStep({
      action: "record_selection",
      entryId: w.maps.find((m) => m.beatmapId === 10005)!.id,
    });
    await refereeStep({
      action: "record_selection",
      entryId: w.maps.find((m) => m.beatmapId === 10002)!.id,
    });
    await resolve(home);

    const reviewed = await matchReview(actor, "test-cup", fixtureId);
    expect(reviewed.source).toBeNull();
    expect(reviewed.refereeReview?.games.map((g) => g.beatmapId)).toEqual([
      10001, 10002,
    ]);
    const submission = submit(reviewed);
    let submitted = (
      await resultCommand(actor, "test-cup", fixtureId, submission)
    ).review;
    const replay = await resultCommand(
      actor,
      "test-cup",
      fixtureId,
      submission,
    );
    expect(replay.review.current?.revision).toBe(submitted.current?.revision);
    const approval = () => ({
      action: "approve_publish",
      expectedVersion: submitted.context.result!.version,
      expectedFixtureVersion: submitted.context.fixture.version,
      revision: submitted.current!.revision,
      confirmed: true,
      progressionAcknowledged: true,
      requestKey: randomUUID(),
    });
    expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
    await expect(
      resultCommand(actor, "test-cup", fixtureId, approval()),
    ).rejects.toMatchObject({ status: 403 });
    await resolve(away);
    await expect(
      resultCommand(admin, "test-cup", fixtureId, approval()),
    ).rejects.toMatchObject({ status: 409 });

    await resolve(home);
    submitted = (
      await resultCommand(
        actor,
        "test-cup",
        fixtureId,
        submit(await matchReview(actor, "test-cup", fixtureId)),
      )
    ).review;
    await resultCommand(admin, "test-cup", fixtureId, approval());
    const published = await publicFixture("test-cup", fixtureId);
    expect(published?.result).toMatchObject({
      homeWins: 2,
      awayWins: 0,
      winnerTeamId: home,
      mpId: null,
      mpUrl: null,
      firstPickTeamId: away,
      firstBanTeamId: home,
      bans: [
        { teamId: home, slot: "NM4", order: 1 },
        { teamId: away, slot: "NM5", order: 2 },
      ],
      games: [],
      refereeGames: [
        { beatmapId: 10001, winnerTeamId: home, exMode: true },
        { beatmapId: 10002, winnerTeamId: home },
      ],
    });
    expect(published?.result?.refereeGames?.[1].exMode).toBeUndefined();
    expect(published?.details).toBeNull();
    expect(await db().select().from(resultGameClaims)).toHaveLength(0);
    await resolve(away);
    expect((await publicFixture("test-cup", fixtureId))?.result).toEqual(
      published?.result,
    );
  });
  it.each([true, false])(
    "reads the first pick from referee evidence only when it matches the published MP (matches: %s)",
    async (matches) => {
      const [home, away] = w.teams.map((team) => team.id);
      const resolve = () => refereeStep({
        action: "resolve_attempt",
        pickId: w.projection.lastSelectionId,
        status: "completed",
        winnerTeamId: home,
      });
      await resolve();
      await refereeStep({
        action: "record_selection",
        entryId: w.maps.find((m) => m.beatmapId === 10005)!.id,
      });
      await refereeStep({
        action: "record_selection",
        entryId: w.maps.find((m) => m.beatmapId === (matches ? 10003 : 10002))!.id,
      });
      await resolve();
      const review = await matchReview(actor, "test-cup", fixtureId);
      const { review: submitted } = await resultCommand(actor, "test-cup", fixtureId, {
        action: "submit",
        expectedVersion: review.context.result!.version,
        expectedFixtureVersion: review.context.fixture.version,
        importId: review.importId!,
        rulesConfirmed: true,
        sourceChangesConfirmed: true,
        publicNote: "",
        confirmed: true,
        requestKey: randomUUID(),
        decisions: review.source!.games.map((game) => ({
          gameId: game.id,
          included: game.beatmapId !== 10002,
          complianceConfirmed: true,
          reason: "Synthetic review",
          substitutions: [],
        })),
      });
      expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
      await db().insert(refereeEvents).values({
        fixtureId,
        ordinal: w.session!.revision + 1,
        actorId: actor.osuId,
        requestKey: randomUUID(),
        requestHash: "a".repeat(64),
        createdAt: new Date("2099-01-01T00:00:00Z"),
        payload: {
          type: "selection_voided",
          selectionId: w.projection.lastSelectionId!,
        },
      });
      await resultCommand(admin, "test-cup", fixtureId, {
        action: "approve_publish",
        expectedVersion: submitted.context.result!.version,
        expectedFixtureVersion: submitted.context.fixture.version,
        revision: submitted.current!.revision,
        confirmed: true,
        progressionAcknowledged: true,
        requestKey: randomUUID(),
      });
      const published = (await publicFixture("test-cup", fixtureId))?.result;
      expect(published?.games.map((game) => game.beatmapId)).toEqual([10001, 10003]);
      expect(published?.firstPickTeamId).toBe(matches ? away : undefined);
    },
  );

  it.each([
    "selected import",
    "selected import with a missing score",
    "bound exhibition room",
    "room without a snapshot",
  ] as const)(
    "publishes an ended fixture's recorded score with its %s",
    async (evidence) => {
      const withSupplement =
        evidence === "selected import with a missing score";
      let missingScore:
        | ReturnType<
            typeof matchSourceSchema.parse
          >["games"][number]["scores"][number]
        | undefined;
      if (withSupplement) {
        const [original] = await db()
          .select()
          .from(matchImports)
          .where(eq(matchImports.fixtureId, fixtureId));
        const source = matchSourceSchema.parse(original.source);
        [missingScore] = source.games[0].scores.splice(1, 1);
        await db()
          .update(matchImports)
          .set({ source })
          .where(eq(matchImports.id, original.id));
        await db()
          .update(matchGames)
          .set({ data: source.games[0] })
          .where(
            sql`${matchGames.importId} = ${original.id} and ${matchGames.externalGameId} = ${source.games[0].id}`,
          );
      }
      if (!evidence.startsWith("selected import")) {
        await prepareFixture(true);
        await db()
          .update(matchResults)
          .set({ latestImportId: null })
          .where(eq(matchResults.fixtureId, fixtureId));
        await db()
          .insert(resultAuditEvents)
          .values({
            fixtureId,
            actorId: actor.osuId,
            action: "referee_mp_bound",
            detail: {
              matchId:
                evidence === "room without a snapshot"
                  ? syntheticMatchId + 1
                  : syntheticMatchId,
            },
          });
      }
      if (evidence === "bound exhibition room") {
        await db()
          .insert(resultAuditEvents)
          .values({
            fixtureId,
            actorId: actor.osuId,
            action: "referee_mp_unbound",
            detail: { matchId: syntheticMatchId },
          });
      }
      await refereeStep({
        action: "declare_ex",
        pickId: w.projection.lastSelectionId,
        enabled: true,
      });
      const winner = w.teams[1].id;
      await refereeCommand(actor, "test-cup", fixtureId, {
        action: "resolve_attempt",
        pickId: w.projection.lastSelectionId,
        status: "completed",
        winnerTeamId: winner,
        requestKey: randomUUID(),
        expectedRevision: w.session!.revision,
        dependencyFingerprint: w.dependencyFingerprint,
      });
      await db()
        .update(fixtures)
        .set({ status: "ended", version: w.fixture.version + 1 })
        .where(eq(fixtures.id, fixtureId));
      const view = await matchReview(actor, "test-cup", fixtureId);
      const record = view.refereeReview!;
      expect(record.blocker).toBeNull();
      expect(record.dependencyFingerprint).not.toBe(w.dependencyFingerprint);
      const command = {
        action: "submit_referee",
        confirmed: true,
        expectedVersion: view.context.result!.version,
        expectedFixtureVersion: view.context.fixture.version,
        refereeRevision: record.revision,
        dependencyFingerprint: record.dependencyFingerprint,
        publicNote: "",
        requestKey: randomUUID(),
      };
      await expect(
        resultCommand(actor, "test-cup", fixtureId, {
          ...command,
          dependencyFingerprint: w.dependencyFingerprint,
        }),
      ).rejects.toMatchObject({ status: 409 });
      const { review } = await resultCommand(
        actor,
        "test-cup",
        fixtureId,
        command,
      );
      expect(review.current?.proposal?.series).toMatchObject({
        homeWins: 0,
        awayWins: 1,
        includedGames: 1,
        winnerTeamId: winner,
      });
      expect(review.current?.proposal?.referee?.games).toEqual(record.games);
      expect(review.published).toBeNull();
      expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
      const approval = await resultCommand(admin, "test-cup", fixtureId, {
        action: "approve_publish",
        confirmed: true,
        expectedVersion: review.context.result!.version,
        expectedFixtureVersion: review.context.fixture.version,
        revision: review.current!.revision,
        progressionAcknowledged: true,
        requestKey: randomUUID(),
      });
      expect(approval.review.published?.proposal?.series).toEqual(
        record.series,
      );
      const room =
        evidence === "room without a snapshot"
          ? syntheticMatchId + 1
          : syntheticMatchId;
      const [original] = await db()
        .select()
        .from(matchImports)
        .where(eq(matchImports.fixtureId, fixtureId));
      const saved = matchSourceSchema.parse(original.source);
      const fingerprint = "e".repeat(64);
      const [later] = await db()
        .insert(matchImports)
        .values({
          fixtureId,
          externalMatchId: room,
          fingerprint,
          source: {
            ...saved,
            match: { ...saved.match, id: room },
            fingerprint,
            games: [],
          },
          createdBy: actor.osuId,
        })
        .returning();
      await db()
        .update(matchResults)
        .set({ latestImportId: later.id })
        .where(eq(matchResults.fixtureId, fixtureId));
      await db()
        .insert(resultAuditEvents)
        .values({
          fixtureId,
          actorId: actor.osuId,
          action: "referee_mp_bound",
          detail: { matchId: room + 10 },
        });
      const schedule = await publicCompetition("test-cup");
      const summary = schedule?.fixtures.find(
        (f) => f.id === fixtureId,
      )?.result;
      expect(summary).toMatchObject({
        mpUrl: `https://osu.ppy.sh/community/matches/${room}`,
        homeWins: 0,
        awayWins: 1,
        games: [],
        refereeGames: [{ winnerTeamId: winner, exMode: true }],
      });
      const detail = await publicFixture("test-cup", fixtureId);
      expect(detail?.result).toEqual(summary);
      if (evidence === "room without a snapshot") {
        expect(detail?.details).toBeNull();
      } else {
        expect(detail?.details?.games.map((g) => g.gameId)).toEqual([1, 2, 3]);
        expect(detail?.details?.games[0].scores[0].total).toBe(
          saved.games[0].scores[0].total,
        );
        expect(detail?.details?.games.map((g) => g.exMode)).toEqual([
          true,
          undefined,
          undefined,
        ]);
        expect(detail?.details?.rating).toBeNull();
        if (evidence === "bound exhibition room") {
          expect(detail?.details?.games[2].scores).toContainEqual(
            expect.objectContaining({
              osuId: 9901005,
              username: "Synthetic Open Player 9901005",
              lobbyTeam: "blue",
              teamId: w.teams[1].id,
              mapping: "provider",
            }),
          );
        }
      }
      if (missingScore) {
        const correction = await matchReview(actor, "test-cup", fixtureId);
        const proposed = await resultCommand(actor, "test-cup", fixtureId, {
          action: "submit_score_supplement",
          confirmed: true,
          requestKey: randomUUID(),
          expectedVersion: correction.context.result!.version,
          expectedFixtureVersion: correction.context.fixture.version,
          publishedRevision: correction.published!.revision,
          score: {
            gameId: saved.games[0].id,
            osuId: missingScore.osuId,
            total: missingScore.total,
            team: missingScore.team,
            slot: null,
            mods: ["NF"],
            passed: true,
            combo: null,
            accuracy: null,
            evidence: "Synthetic private referee note",
          },
        });
        expect((await publicFixture("test-cup", fixtureId))?.details).toEqual(
          detail?.details,
        );
        await resultCommand(admin, "test-cup", fixtureId, {
          action: "approve_publish",
          confirmed: true,
          requestKey: randomUUID(),
          expectedVersion: proposed.review.context.result!.version,
          expectedFixtureVersion: proposed.review.context.fixture.version,
          revision: proposed.review.current!.revision,
          progressionAcknowledged: true,
        });
        const supplemented = await publicFixture("test-cup", fixtureId);
        expect(supplemented?.result).toMatchObject({
          mpId: room,
          winnerTeamId: winner,
          homeWins: 0,
          awayWins: 1,
        });
        expect(supplemented?.details?.games[0].scores).toContainEqual(
          expect.objectContaining({
            osuId: missingScore.osuId,
            total: missingScore.total,
            slot: null,
            mods: ["NF"],
            supplemented: true,
          }),
        );
        expect(JSON.stringify(supplemented)).not.toContain(
          "Synthetic private referee note",
        );
      }
    },
  );
  it("reads no automatic mappings and preserves official result state", async () => {
    const before = await db().select().from(matchResults);
    const data = await refereeReconciliation(actor, "test-cup", fixtureId);
    expect(data.rows).toHaveLength(1);
    expect(data.rows[0].status).toBe("unmatched");
    expect(await db().select().from(refereeReconciliations)).toHaveLength(0);
    const input = await command();
    await reconcileRefereeAttempt(actor, "test-cup", fixtureId, input);
    expect(await db().select().from(matchResults)).toEqual(before);
    await expect(
      refereeReconciliation(actor, "other-test-cup", fixtureId),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("retries return one receipt and payload changes cannot reuse request IDs", async () => {
    const input = await command();
    const first = await post(fixtureId, input);
    expect(first.status).toBe(200);
    const saved = await first.json();
    expect(refereeReconciliationReceipt.parse(saved.receipt)).toEqual(
      saved.receipt,
    );
    expect(
      extendedSchemas.refereeReconciliation.parse(saved.workspace),
    ).toEqual(saved.workspace);
    const replay = await post(fixtureId, input);
    expect(replay.status).toBe(200);
    expect((await replay.json()).receipt).toEqual(saved.receipt);
    expect(await db().select().from(refereeReconciliations)).toHaveLength(1);
    const conflict = await post(fixtureId, { ...input, gameId: 999 });
    expect(conflict.status).toBe(409);
  });
  it("saves a batch atomically, replays one receipt, and returns both links on reload", async () => {
    const pickId = w.projection.lastSelectionId!;
    for (const action of ["resolve_attempt", "replay_attempt"] as const) {
      w = (
        await refereeCommand(actor, "test-cup", fixtureId, {
          action,
          pickId,
          ...(action === "resolve_attempt"
            ? { status: "aborted", winnerTeamId: null }
            : {}),
          requestKey: randomUUID(),
          expectedRevision: w.session!.revision,
          dependencyFingerprint: w.dependencyFingerprint,
        })
      ).workspace;
    }
    const [original] = await db()
      .select()
      .from(matchImports)
      .where(eq(matchImports.fixtureId, fixtureId));
    const source = matchSourceSchema.parse(original.source);
    const replayGameId = 20001;
    const firstGame = source.games.find((game) => game.beatmapId === 10001)!;
    await db()
      .update(matchImports)
      .set({
        source: {
          ...source,
          games: [...source.games, { ...firstGame, id: replayGameId }],
        },
      })
      .where(eq(matchImports.id, original.id));
    const data = await refereeReconciliation(actor, "test-cup", fixtureId);
    const {
      requestKey,
      expectedRevision,
      expectedSessionRevision,
      dependencyFingerprint,
      ...firstLink
    } = await command();
    const secondAttempt = data.rows[1].attemptId;
    const batch = {
      requestKey,
      expectedRevision,
      expectedSessionRevision,
      dependencyFingerprint,
    };
    const duplicate = await post(fixtureId, {
      ...batch,
      links: [firstLink, { ...firstLink, attemptId: secondAttempt }],
    });
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).error).toContain("already linked");
    expect(await db().select().from(refereeReconciliations)).toHaveLength(0);

    const links = [
      firstLink,
      { ...firstLink, attemptId: secondAttempt, gameId: replayGameId },
    ];
    const saved = await post(fixtureId, { ...batch, links });
    expect(saved.status, await saved.clone().text()).toBe(200);
    const { receipt } = await saved.json();
    expect(receipt.revision).toBe(2);
    const retry = await post(fixtureId, { ...batch, links });
    expect((await retry.json()).receipt).toEqual(receipt);
    const params = { edition: "test-cup", fixtureId };
    const reloaded = await GET(
      new Request(
        origin +
          reconcileRefereeAttemptWrite.path
            .replace("{edition}", params.edition)
            .replace("{fixtureId}", fixtureId),
      ),
      { params: Promise.resolve(params) },
    );
    expect(reloaded.status).toBe(200);
    const fresh = await reloaded.json();
    expect(fresh.rows.map((row: { link: unknown }) => row.link)).toEqual(
      links.map((link) => expect.objectContaining(link)),
    );
    expect(await db().select().from(refereeReconciliations)).toHaveLength(2);
    expect(
      await db()
        .select()
        .from(resultAuditEvents)
        .where(eq(resultAuditEvents.action, "referee_reconcile")),
    ).toHaveLength(2);
  });
  it("serializes concurrent confirmation and requires current session revision", async () => {
    const input = await command();
    const results = await Promise.allSettled([
      reconcileRefereeAttempt(actor, "test-cup", fixtureId, input),
      reconcileRefereeAttempt(actor, "test-cup", fixtureId, {
        ...input,
        requestKey: randomUUID(),
      }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    await expect(
      reconcileRefereeAttempt(actor, "test-cup", fixtureId, {
        ...input,
        requestKey: randomUUID(),
        expectedRevision: 1,
        expectedSessionRevision: 0,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("revocation rejects old idempotent receipts", async () => {
    const input = await command();
    await reconcileRefereeAttempt(actor, "test-cup", fixtureId, input);
    await db()
      .delete(fixtureReferees)
      .where(eq(fixtureReferees.userId, actor.osuId));
    await expect(
      reconcileRefereeAttempt(actor, "test-cup", fixtureId, input),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("rejects a fresh fingerprint while the saved ledger still uses stale dependencies", async () => {
    const [fixture] = await db()
      .select()
      .from(fixtures)
      .where(eq(fixtures.id, fixtureId));
    await db()
      .update(mappools)
      .set({ version: 99 })
      .where(eq(mappools.id, fixture.mappoolId!));
    expect(
      (await refereeReconciliation(actor, "test-cup", fixtureId)).canRecord,
    ).toBe(false);
    const freshInput = await command();
    expect(freshInput.dependencyFingerprint).not.toBe(
      w.session!.dependencyFingerprint,
    );
    await expect(
      reconcileRefereeAttempt(actor, "test-cup", fixtureId, freshInput),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db().select().from(refereeReconciliations)).toHaveLength(0);
  });
  it("records a transactional audit once, including unlink history", async () => {
    const input = await command();
    await reconcileRefereeAttempt(actor, "test-cup", fixtureId, input);
    await reconcileRefereeAttempt(actor, "test-cup", fixtureId, input);
    let audit = await db()
      .select()
      .from(resultAuditEvents)
      .where(eq(resultAuditEvents.action, "referee_reconcile"));
    expect(audit).toHaveLength(1);
    const unlink = {
      ...input,
      requestKey: randomUUID(),
      expectedRevision: 1,
      importId: null,
      sourceFingerprint: null,
      gameId: null,
    };
    await reconcileRefereeAttempt(actor, "test-cup", fixtureId, unlink);
    audit = await db()
      .select()
      .from(resultAuditEvents)
      .where(eq(resultAuditEvents.action, "referee_reconcile"));
    expect(audit).toHaveLength(2);
    expect(
      (await refereeReconciliation(actor, "test-cup", fixtureId)).rows[0]
        .status,
    ).toBe("unmatched");
    expect(await db().select().from(refereeReconciliations)).toHaveLength(2);
  });
  it("rejects malformed fixture IDs before issuing a UUID database query", async () => {
    const input = await command();
    await expect(
      reconcileRefereeAttempt(actor, "test-cup", "not-a-fixture-id", input),
    ).rejects.toMatchObject({ status: 404 });
  });
  it("new source fingerprints invalidate old links without rewriting history", async () => {
    const input = await command();
    await reconcileRefereeAttempt(actor, "test-cup", fixtureId, input);
    const [old] = await db()
      .select()
      .from(matchImports)
      .where(eq(matchImports.id, input.importId));
    const fingerprint = "e".repeat(64);
    await db()
      .insert(matchImports)
      .values({
        fixtureId,
        externalMatchId: old.externalMatchId,
        fingerprint,
        source: { ...(old.source as object), fingerprint },
        createdBy: actor.osuId,
        createdAt: new Date(Date.now() + 1000),
      });
    expect(
      (await refereeReconciliation(actor, "test-cup", fixtureId)).rows[0]
        .status,
    ).toBe("stale");
    await expect(
      reconcileRefereeAttempt(actor, "test-cup", fixtureId, {
        ...input,
        requestKey: randomUUID(),
        expectedRevision: 1,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await db().select().from(refereeReconciliations)).toHaveLength(1);
  });
});
