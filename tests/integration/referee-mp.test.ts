import { randomUUID } from "node:crypto";
import {
  describe,
  it,
  expect,
  beforeAll,
  beforeEach,
  afterAll,
  vi,
} from "vitest";
import { eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  refereeAutoReviews,
  refereeMpBindings,
  refereeMpScores,
  mappools,
  refereeEvents,
  refereeSessions,
  fixtureReferees,
  matchResults,
  resultRevisions,
  resultAuditEvents,
  refereeReconciliations,
  refereeIrcConnections,
} from "../../src/db/schema";
import { drainRefereeAutoReviews } from "../../src/lib/referee-auto-review";
import { refereeCommand } from "../../src/lib/referee";
import { refereeWorkspace, type RefereeWorkspace } from "../../src/lib/referee-workspace";
import { refereeMpCommand } from "../../src/lib/referee-mp";
import { fetchMatchSource } from "../../src/lib/osu-matches";
import { mpSource, fingerprint } from "../fixtures/referee-mp";
import {
  seedRefereeFixture,
  refereeTestAdmin as admin,
  refereeTestUser as actor,
} from "../fixtures/referee";
import { assertTestDatabase } from "../database";
import { refereeIrcRelay } from "../../src/lib/referee-irc-relay";
vi.mock("../../src/lib/osu-matches", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/lib/osu-matches")>()),
  fetchMatchSource: vi.fn(),
}));
import { POST as route } from "../../src/app/api/admin/tournaments/[edition]/matches/[fixtureId]/referee/mp/route";
import {
  changeRefereeMpWrite,
  refereeMpBindingResponse,
} from "../../src/lib/referee-write-contracts";
import { extendedSchemas } from "../../src/lib/extended-read-resources";
const origin = "https://oclr.example.test";
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => actor,
}));
function post(fixtureId: string, input: unknown) {
  return route(
    new Request(
      origin +
        changeRefereeMpWrite.path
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
describe.skipIf(!url)("MP binding and atomic provisional scores", () => {
  let w: RefereeWorkspace;
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    vi.mocked(fetchMatchSource).mockReset();
    await db().execute(sql`TRUNCATE edition_state,users CASCADE`);
    w = (await seedRefereeFixture()).workspace;
    await action({
      action: "set_order",
      firstBanTeamId: w.teams[0].id,
      firstPickTeamId: w.teams[1].id,
    });
    await action({
      action: "record_selection",
      entryId: w.maps.find((m) => m.beatmapId === 10004)!.id,
    });
    await action({
      action: "record_selection",
      entryId: w.maps.find((m) => m.beatmapId === 10001)!.id,
    });
    vi.mocked(fetchMatchSource).mockResolvedValue(mpSource(w));
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  async function action(c: Record<string, unknown>) {
    w = (
      await refereeCommand(actor, "test-cup", w.fixture.id, {
        ...c,
        requestKey: randomUUID(),
        expectedRevision: w.session?.revision ?? 0,
        dependencyFingerprint: w.dependencyFingerprint,
      })
    ).workspace;
  }
  const call = (input: unknown, user = actor) =>
    refereeMpCommand(user, "test-cup", w.fixture.id, input);
  const bindInput = () => ({
    action: "bind",
    match: "https://osu.ppy.sh/community/matches/880001",
    expectedRevision: 0,
    expectedSessionRevision: w.session?.revision ?? 0,
    dependencyFingerprint: w.dependencyFingerprint,
  });
  const bind = () => call(bindInput());
  const desktopActor = { ...actor, sessionId: randomUUID() };
  async function bindRoom(roomId = 880001) {
    return refereeIrcRelay(desktopActor, w.fixture.id, {
      action: "bind",
      roomId,
      ircUsername: actor.username.replace(/ /g, "_"),
    });
  }
  async function autoBind(expectedRoomId = 880001, expectedRevision = 0) {
    return call({
      action: "bind_room",
      expectedRoomId,
      expectedRevision,
      expectedSessionRevision: w.session?.revision ?? 0,
      dependencyFingerprint: w.dependencyFingerprint,
    });
  }
  it("derives the MP ID from this fixture's saved IRC room, including offline rooms, without fetching or writing results", async () => {
    await expect(autoBind()).rejects.toMatchObject({ status: 409 });
    await bindRoom(0);
    await expect(autoBind()).rejects.toMatchObject({ status: 409 });
    await bindRoom();
    const before = w.session!.revision;
    const result = await autoBind();
    expect(result.binding).toMatchObject({
      matchId: 880001,
      enabled: true,
      revision: 1,
    });
    expect(result.workspace.session!.revision).toBe(before);
    expect(fetchMatchSource).not.toHaveBeenCalled();
    expect(await db().select().from(refereeMpScores)).toHaveLength(0);
    await expect(autoBind(880002, 1)).rejects.toMatchObject({ status: 409 });
    await expect(
      call({
        action: "bind_room",
        expectedRoomId: 880001,
        expectedRevision: 1,
        expectedSessionRevision: before,
        dependencyFingerprint: w.dependencyFingerprint,
        match: "https://osu.ppy.sh/community/matches/880002",
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("rebinds to the new IRC room with revision checks and rejects stale-room syncs before provider access", async () => {
    await bindRoom();
    await autoBind();
    await bindRoom(880002);
    const result = await autoBind(880002, 1);
    expect(result.binding).toMatchObject({
      matchId: 880002,
      enabled: true,
      revision: 2,
    });
    await expect(
      call({ action: "sync", expectedRevision: 2, expectedRoomId: 880001 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(autoBind(880002, 1)).rejects.toMatchObject({ status: 409 });
    expect(fetchMatchSource).not.toHaveBeenCalled();
  });
  it.each(["room change", "revocation"])(
    "discards an in-flight room result after %s",
    async (change) => {
      const connection = await bindRoom();
      await autoBind();
      let resolve!: (source: ReturnType<typeof mpSource>) => void;
      vi.mocked(fetchMatchSource).mockImplementation(
        () =>
          new Promise((done) => {
            resolve = done;
          }),
      );
      const pending = call({
        action: "sync",
        expectedRevision: 1,
        expectedRoomId: 880001,
      });
      await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
      if (change === "room change") await bindRoom(880002);
      else
        await refereeIrcRelay(desktopActor, w.fixture.id, {
          action: "disconnect",
          connectionId: connection.connectionId,
        });
      resolve(mpSource(w));
      const result = await pending;
      expect(result.workspace.projection.score[w.teams[0].id]).toBe(0);
      expect(await db().select().from(refereeMpScores)).toHaveLength(0);
      expect(
        (await db().select().from(refereeMpBindings))[0].leaseId,
      ).toBeNull();
      if (change === "revocation") {
        await expect(autoBind(880001, 1)).rejects.toMatchObject({
          status: 409,
        });
        expect(
          (await db().select().from(refereeIrcConnections))[0].status,
        ).toBe("revoked");
      }
    },
  );
  it("requires the assigned referee's current capability for automatic room binding", async () => {
    await bindRoom();
    await db()
      .delete(fixtureReferees)
      .where(eq(fixtureReferees.fixtureId, w.fixture.id));
    await expect(autoBind()).rejects.toMatchObject({ status: 403 });
    expect(await db().select().from(refereeMpBindings)).toHaveLength(0);
  });
  async function sync() {
    await db()
      .update(refereeMpBindings)
      .set({ nextPollAt: new Date(0) });
    const status = await call({ action: "status" });
    return call({ action: "sync", expectedRevision: status.binding!.revision });
  }
  it("binds without provider work, automatically scores once across simultaneous polls and reload, without official publication", async () => {
    const { connectionId } = await bindRoom();
    const syncRelay = (sequence: number) => refereeIrcRelay(desktopActor, w.fixture.id, {
      action: "sync",
      connectionId,
      sequence,
      bpSync: true,
      scoreNotices: true,
      projection: { status: "connected", messages: [] },
      receipts: [],
    });
    expect((await syncRelay(1)).command).toBeNull();
    const response = await post(w.fixture.id, bindInput());
    expect(response.status).toBe(200);
    const bound = await response.json();
    expect(extendedSchemas.refereeWorkspace.parse(bound.workspace)).toEqual(
      bound.workspace,
    );
    expect(refereeMpBindingResponse.parse(bound.binding)).toEqual(
      bound.binding,
    );
    expect(bound.binding).toMatchObject({ matchId: 880001, revision: 1 });
    expect(fetchMatchSource).not.toHaveBeenCalled();
    const before = (await db().select().from(matchResults))[0];
    await Promise.all([sync(), sync()]);
    w = await refereeWorkspace(actor, "test-cup", w.fixture.id);
    expect(w.projection.score[w.teams[0].id]).toBe(1);
    expect((await syncRelay(2)).command).toMatchObject({
      target: "#mp_880001",
      text: expect.stringMatching(/^\[OCLR SCORE #\d+\].*RED 1 - 0 BLUE/),
    });
    expect((await syncRelay(3)).command).toBeNull();
    const [score] = await db().select().from(refereeMpScores);
    const [outcome] = await db()
      .select()
      .from(refereeEvents)
      .where(eq(refereeEvents.id, score.eventId!));
    expect(outcome).toMatchObject({
      resolvedPickId: score.pickId,
      resolvedAttemptId: score.attemptId,
      resolvedStatus: "completed",
      resolvedWinnerTeamId: w.teams[0].id,
    });
    expect(w.events.find((e) => e.id === score.eventId)?.payload).toEqual(
      outcome.payload,
    );
    await sync();
    const calls = vi.mocked(fetchMatchSource).mock.calls.length;
    const status = await post(w.fixture.id, { action: "status" });
    expect(status.status).toBe(200);
    const snapshot = await status.json();
    expect(extendedSchemas.refereeWorkspace.parse(snapshot.workspace)).toEqual(
      snapshot.workspace,
    );
    expect(refereeMpBindingResponse.parse(snapshot.binding)).toEqual(
      snapshot.binding,
    );
    expect(snapshot.outcomeSources).toEqual([
      { eventId: score.eventId, review: false },
    ]);
    expect(snapshot.workspace.projection.score[w.teams[0].id]).toBe(1);
    expect(vi.mocked(fetchMatchSource)).toHaveBeenCalledTimes(calls);
    expect((await db().select().from(matchResults))[0]).toEqual(before);
    expect(await db().select().from(resultRevisions)).toHaveLength(0);
    expect(
      await db()
        .select()
        .from(resultAuditEvents)
        .where(eq(resultAuditEvents.action, "referee_mp_source_imported")),
    ).toHaveLength(1);
    expect(await db().select().from(refereeReconciliations)).toHaveLength(0);
  });
  it("publishes the deciding MP sync only after its live score and referee event commit", async () => {
    // This fixture normally includes a previous, unrelated manual import.
    await db().delete(matchResults).where(eq(matchResults.fixtureId, w.fixture.id));
    await bind();
    const first = mpSource(w);
    w = (await sync()).workspace;
    expect(await db().select().from(refereeAutoReviews)).toHaveLength(0);
    for (const beatmapId of [10005, 10002]) {
      await action({
        action: "record_selection",
        entryId: w.maps.find((entry) => entry.beatmapId === beatmapId)!.id,
      });
    }
    const final = mpSource(w, { gameId: 880002 });
    final.games.unshift(first.games[0]);
    final.events[0].id = 2;
    final.events.unshift(first.events[0]);
    final.latestEventId = 2;
    final.match.startTime = first.match.startTime;
    final.match.endTime = final.games[1].endTime;
    final.warnings = [];
    vi.mocked(fetchMatchSource).mockResolvedValue(fingerprint(final));
    w = (await sync()).workspace;
    expect(w.projection.complete).toBe(true);
    expect(await db().select().from(refereeMpScores)).toHaveLength(2);
    expect(await db().select().from(refereeAutoReviews)).toMatchObject([
      { eventId: w.events.at(-1)!.id, matchId: final.match.id },
    ]);
    expect(await db().select().from(matchResults)).toHaveLength(0);
    await drainRefereeAutoReviews();
    expect(await db().select().from(matchResults)).toMatchObject([
      { state: "approved", currentRevision: 1, publishedRevision: 1 },
    ]);
  });
  it("moves changed or replayed automatic results to human review and never automatically restores them", async () => {
    await bind();
    await sync();
    const changed = mpSource(w);
    changed.games.push({ ...changed.games[0], id: 880002 });
    vi.mocked(fetchMatchSource).mockResolvedValue(fingerprint(changed));
    const review = await sync();
    expect(review.workspace.projection.score[w.teams[0].id]).toBe(0);
    expect(review.binding!.issues[0]).toMatchObject({
      reason: "replay",
      attemptId: review.workspace.projection.activeSelections.at(-1)?.attempts.at(-1)?.id,
    });
    expect(review.outcomeSources).toEqual([
      { eventId: review.workspace.events.at(-1)?.id, review: true },
    ]);
    vi.mocked(fetchMatchSource).mockResolvedValue(mpSource(w));
    expect((await sync()).workspace.projection.score[w.teams[0].id]).toBe(0);
    w = review.workspace;
    await action({
      action: "resolve_attempt",
      pickId: w.projection.lastSelectionId,
      status: "completed",
      winnerTeamId: w.teams[1].id,
    });
    expect((await sync()).workspace.projection.score[w.teams[1].id]).toBe(1);
  });
  it("leaves ties and roster anomalies for review without adding ledger events", async () => {
    vi.mocked(fetchMatchSource).mockResolvedValue(mpSource(w, { tie: true }));
    await bind();
    const before = w.session!.revision;
    const result = await sync();
    expect(result.workspace.session!.revision).toBe(before);
    expect(result.binding!.issues.length).toBeGreaterThan(0);
  });
  it("fences late responses after unbinding and rejects unassigned or read-only callers", async () => {
    await bind();
    let resolve!: (s: ReturnType<typeof mpSource>) => void;
    vi.mocked(fetchMatchSource).mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = sync();
    await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
    await call({ action: "unbind", expectedRevision: 1 });
    resolve(mpSource(w));
    await pending;
    expect((await call({ action: "status" })).binding!.enabled).toBe(false);
    expect(await db().select().from(refereeMpScores)).toHaveLength(0);
    await db()
      .delete(fixtureReferees)
      .where(eq(fixtureReferees.fixtureId, w.fixture.id));
    await expect(call({ action: "status" })).rejects.toMatchObject({
      status: 403,
    });
    vi.stubEnv("OCLR_DATA_SOURCE", "remote");
    await expect(
      call({ action: "sync", expectedRevision: 2 }, admin),
    ).rejects.toMatchObject({ status: 403 });
    vi.unstubAllEnvs();
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  it("can bind before BP begins, without creating a session or inventing selections", async () => {
    await db()
      .delete(refereeEvents)
      .where(eq(refereeEvents.fixtureId, w.fixture.id));
    await db()
      .delete(refereeSessions)
      .where(eq(refereeSessions.fixtureId, w.fixture.id));
    w = await refereeWorkspace(actor, "test-cup", w.fixture.id);
    expect(w.session).toBeNull();
    await bind();
    const result = await sync();
    expect(result.workspace.session).toBeNull();
    expect(result.workspace.projection.activeSelections).toHaveLength(0);
    expect(await db().select().from(refereeMpScores)).toHaveLength(0);
  });
  it("withdraws only automatic points when pool dependencies change", async () => {
    await bind();
    await sync();
    await db()
      .update(mappools)
      .set({ version: sql`${mappools.version} + 1` });
    const result = await sync();
    expect(result.binding!.error).toBe("dependencies");
    expect(result.workspace.projection.score[w.teams[0].id]).toBe(0);
    expect((await db().select().from(refereeMpScores))[0].review).toBe(true);
  });
  it("rechecks appointments after provider work, before writing any point", async () => {
    await bind();
    let resolve!: (s: ReturnType<typeof mpSource>) => void;
    vi.mocked(fetchMatchSource).mockImplementation(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const pending = sync();
    const rejected = expect(pending).rejects.toMatchObject({ status: 403 });
    await vi.waitFor(() => expect(resolve).toBeTypeOf("function"));
    await db()
      .delete(fixtureReferees)
      .where(eq(fixtureReferees.fixtureId, w.fixture.id));
    resolve(mpSource(w));
    await rejected;
    expect(await db().select().from(refereeMpScores)).toHaveLength(0);
  });
  it("respects the cross-request cooldown and never calls the provider during status reads", async () => {
    await bind();
    await call({ action: "sync", expectedRevision: 1 });
    expect(fetchMatchSource).toHaveBeenCalledTimes(1);
    await Promise.all([
      call({ action: "sync", expectedRevision: 1 }),
      call({ action: "status" }),
    ]);
    expect(fetchMatchSource).toHaveBeenCalledTimes(1);
  });
  it("preserves human outcomes and provider failures, and rejects stale binding versions and malicious URLs", async () => {
    await expect(
      call({
        action: "bind",
        match: "https://evil.invalid/1",
        expectedRevision: 0,
        expectedSessionRevision: w.session?.revision ?? 0,
        dependencyFingerprint: w.dependencyFingerprint,
      }),
    ).rejects.toMatchObject({ status: 400 });
    await bind();
    await expect(
      call({ action: "unbind", expectedRevision: 0 }),
    ).rejects.toMatchObject({ status: 409 });
    await action({
      action: "resolve_attempt",
      pickId: w.projection.lastSelectionId,
      status: "completed",
      winnerTeamId: w.teams[1].id,
    });
    expect((await sync()).workspace.projection.score[w.teams[1].id]).toBe(1);
    vi.mocked(fetchMatchSource).mockRejectedValue(
      Error("provider unavailable"),
    );
    const result = await sync();
    expect(result.binding!.error).toBe("provider");
    expect(result.workspace.projection.score[w.teams[1].id]).toBe(1);
  });
});
