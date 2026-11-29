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
import { and, eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  captains,
  editionEvents,
  editionState,
  fixtures,
  fixtureStreams,
  fixtureCommentators,
  memberships,
  registrations,
  scheduleRequests,
  scheduleEvents,
  scheduleAvailability,
  resultAuditEvents,
  matchResults,
  staffRoles,
  fixtureReferees,
  teams,
  tournamentStages,
  tournamentRounds,
  users,
} from "../../src/db/schema";
import { scheduleCommand } from "../../src/lib/schedule";
import { scheduleWorkspace } from "../../src/lib/schedule-reads";
import { playerTimetableCommand } from "../../src/lib/player-workspace";
import { fixtureCommand } from "../../src/lib/fixtures";
import { refereeCommand } from "../../src/lib/referee";
import { refereeWorkspace } from "../../src/lib/referee-workspace";
import { publicFixture } from "../../src/lib/public-competition";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { assertTestDatabase } from "../database";
import { withReadChannel } from "../../src/lib/read-channel";
import {
  GET as scheduleReadRoute,
  POST as scheduleRoute,
} from "../../src/app/api/tournaments/[edition]/schedule/requests/route";
import { scheduleRequestWrite } from "../../src/lib/scheduling-write-contracts";
const url = process.env.TEST_DATABASE_URL;
const origin = "https://oclr.example.test";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => admin,
}));
const a = { osuId: 591001, username: "Captain A" },
  b = { osuId: 591002, username: "Captain B" },
  player = { osuId: 591003, username: "Player A" },
  other = { osuId: 591004, username: "Other" },
  admin = { osuId: 591005, username: "Admin" };
const slug = edition.slug;
const official = "2090-01-01T12:00:00.000Z",
  proposed = "2090-01-02T12:00:00.000Z";
describe.skipIf(!url)("private schedule negotiation #591", () => {
  let id: string, ta: string, tb: string;
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    await db().execute(sql`TRUNCATE edition_state,users CASCADE`);
    await seedEditions([edition]);
    await db().insert(users).values([a, b, player, other, admin]);
    await db()
      .insert(captains)
      .values([
        { editionSlug: slug, userId: a.osuId, position: 1, published: true },
        { editionSlug: slug, userId: b.osuId, position: 2, published: true },
      ]);
    const ts = await db()
      .insert(teams)
      .values(
        [a, b].map((u) => ({
          editionSlug: slug,
          captainId: u.osuId,
          name: u.username,
          identityPublished: true,
          rosterPublished: true,
          finalizedAt: new Date(),
        })),
      )
      .returning();
    [ta, tb] = ts.map((t) => t.id);
    await db()
      .insert(memberships)
      .values(
        [a, b, player].map((u, n) => ({
          editionSlug: slug,
          teamId: n === 1 ? tb : ta,
          userId: u.osuId,
          origin: "captain",
        })),
      );
    const [stage] = await db()
      .insert(tournamentStages)
      .values({ editionSlug: slug, kind: "group" })
      .returning();
    const [round] = await db()
      .insert(tournamentRounds)
      .values({
        editionSlug: slug,
        stageId: stage.id,
        name: "Synthetic round",
        position: 1,
      })
      .returning();
    const [f] = await db()
      .insert(fixtures)
      .values({
        editionSlug: slug,
        roundId: round.id,
        label: "A vs B",
        homeTeamId: ta,
        awayTeamId: tb,
        timeZone: "Asia/Taipei",
        position: 1,
        scheduledAt: new Date(official),
        publishedAt: new Date(),
      })
      .returning();
    id = f.id;
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  const command = (action: string, extra = {}) => ({
    action,
    fixtureId: id,
    expectedFixtureVersion: 0,
    requestKey: randomUUID(),
    ...(action === "availability" ? {} : { confirmed: true }),
    ...extra,
  });
  async function propose() {
    await scheduleCommand(
      a,
      slug,
      command("propose", {
        requestId: null,
        expectedVersion: 0,
        proposedAt: proposed,
      }),
    );
    return (await scheduleWorkspace(a, slug)).requests[0];
  }
  async function pending() {
    const r = await propose();
    await scheduleCommand(
      b,
      slug,
      command("accept", { requestId: r.id, expectedVersion: 1 }),
    );
    return r;
  }
  it("reads saved timetable entries under the same captain and player permissions", async () => {
    await db().insert(registrations).values({
      editionSlug: slug,
      userId: player.osuId,
      status: "accepted",
      answers: {},
    });
    const intervals = [
      { start: proposed, end: "2090-01-02T13:00:00.000Z", status: "unsure" },
    ];
    await playerTimetableCommand(player, slug, {
      action: "save_availability",
      expectedVersion: 0,
      requestKey: randomUUID(),
      intervals,
    });
    expect((await scheduleWorkspace(a, slug)).timetable).toContainEqual({
      userId: player.osuId,
      username: player.username,
      intervals,
    });
    expect(
      (await scheduleWorkspace(player, slug)).timetable.map(
        (entry) => entry.userId,
      ),
    ).toEqual([player.osuId]);
    expect(
      (await scheduleWorkspace(b, slug)).timetable.some(
        (entry) => entry.userId === player.osuId,
      ),
    ).toBe(false);
    expect((await scheduleWorkspace(admin, slug)).timetable).toEqual([]);
    await db()
      .update(memberships)
      .set({ leftAt: new Date() })
      .where(
        and(
          eq(memberships.editionSlug, slug),
          eq(memberships.userId, player.osuId),
        ),
      );
    expect(
      (await scheduleWorkspace(a, slug)).timetable.some(
        (entry) => entry.userId === player.osuId,
      ),
    ).toBe(false);
  });
  it.each(["referee", "streamer", "commentator"] as const)(
    "reports simultaneous bookings across referee and %s roles in both directions",
    async (role) => {
      const [first] = await db()
        .select()
        .from(fixtures)
        .where(eq(fixtures.id, id));
      const [second] = await db()
        .insert(fixtures)
        .values({
          editionSlug: slug,
          roundId: first.roundId,
          label: "C vs D",
          position: 2,
          scheduledAt: new Date(official),
          timeZone: "Asia/Taipei",
          publishedAt: new Date(),
        })
        .returning();
      await db().insert(fixtureReferees).values({
        fixtureId: id,
        userId: other.osuId,
        assignedBy: admin.osuId,
      });
      const table =
        role === "referee"
          ? fixtureReferees
          : role === "streamer"
            ? fixtureStreams
            : fixtureCommentators;
      const booking = {
        fixtureId: second.id,
        userId: other.osuId,
        source: "staff" as const,
        confirmedTimeZone: "Asia/Taipei",
        assignedBy: admin.osuId,
      };
      await db().insert(table).values(booking);
      const conflicts = async () => {
        const items = (await scheduleWorkspace(admin, slug)).fixtures;
        expect(items).toHaveLength(2);
        // Equal start times do not establish an order between fixtures.
        return [first.id, second.id].map(
          (fixtureId) =>
            items.find((fixture) => fixture.id === fixtureId)?.sameStart,
        );
      };
      expect(await conflicts()).toEqual([[second.label], [first.label]]);
      await db()
        .update(table)
        .set({ userId: player.osuId })
        .where(eq(table.fixtureId, second.id));
      expect(await conflicts()).toEqual([[], []]);
      await db()
        .update(table)
        .set({ userId: other.osuId })
        .where(eq(table.fixtureId, second.id));
      await db()
        .update(fixtures)
        .set({ scheduledAt: new Date(proposed) })
        .where(eq(fixtures.id, second.id));
      expect(await conflicts()).toEqual([[], []]);
      await db()
        .update(fixtures)
        .set({ scheduledAt: new Date(official), status: "cancelled" })
        .where(eq(fixtures.id, second.id));
      expect(await conflicts()).toEqual([[], []]);
    },
  );
  it("lets Developer players report availability and appointed captains negotiate without granting staff approval", async () => {
    await db()
      .insert(staffRoles)
      .values(
        [a, b, player, other].map((u) => ({
          userId: u.osuId,
          role: "developer" as const,
          grantedBy: admin.osuId,
        })),
      );
    await scheduleCommand(
      player,
      slug,
      command("availability", {
        expectedVersion: 0,
        intervals: [{ start: official, end: proposed }],
      }),
    );
    expect((await db().select().from(scheduleAvailability))[0].userId).toBe(
      player.osuId,
    );
    await expect(scheduleWorkspace(other, slug)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      scheduleCommand(
        player,
        slug,
        command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    const request = await pending();
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "pending",
    );
    await expect(
      scheduleCommand(
        a,
        slug,
        command("approve", { requestId: request.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
    await scheduleCommand(
      admin,
      slug,
      command("approve", { requestId: request.id, expectedVersion: 2 }),
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(proposed);
  });
  it("only changes the official time after two captains and independent staff approval; retry is idempotent", async () => {
    await db()
      .insert(fixtureStreams)
      .values({
        fixtureId: id,
        userId: other.osuId,
        source: "staff",
        assignedBy: admin.osuId,
        confirmedScheduledAt: new Date(official),
        confirmedTimeZone: "Asia/Taipei",
      });
    await db()
      .update(editionState)
      .set({ lockedAt: new Date() })
      .where(eq(editionState.slug, slug));
    const r = await pending();
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
    const cmd = command("approve", { requestId: r.id, expectedVersion: 2 });
    const requestUrl =
      origin + scheduleRequestWrite.path.replace("{edition}", slug);
    const routeContext = { params: Promise.resolve({ edition: slug }) };
    const post = (input: unknown) =>
      scheduleRoute(
        new Request(requestUrl, {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify(input),
        }),
        routeContext,
      );
    await db().execute(sql`
      CREATE FUNCTION public.synthetic_schedule_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.kind = 'competition_schedule' AND NEW.detail->>'action' = 'approve' THEN
          RAISE EXCEPTION 'synthetic schedule audit failure';
        END IF;
        RETURN NEW;
      END; $$`);
    await db().execute(sql`
      CREATE TRIGGER synthetic_schedule_audit_failure BEFORE INSERT ON edition_events
      FOR EACH ROW EXECUTE FUNCTION public.synthetic_schedule_audit_failure()`);
    try {
      expect((await post(cmd)).status).toBe(500);
      const saved = await scheduleReadRoute(
        new Request(requestUrl),
        routeContext,
      );
      expect(saved.status).toBe(200);
      expect(saved.headers.get("cache-control")).toBe("private, no-store");
      expect(await saved.json()).toMatchObject({
        fixtures: [{ id, scheduledAt: official, version: 0 }],
        requests: [{ id: r.id, status: "pending", version: 2 }],
      });
      expect((await publicFixture(slug, id))?.scheduledAt).toBe(official);
      expect(await db().select().from(resultAuditEvents)).toHaveLength(0);
      expect(
        await db()
          .select()
          .from(scheduleEvents)
          .where(eq(scheduleEvents.requestKey, cmd.requestKey)),
      ).toHaveLength(0);
    } finally {
      await db().execute(
        sql`DROP TRIGGER synthetic_schedule_audit_failure ON edition_events`,
      );
      await db().execute(
        sql`DROP FUNCTION public.synthetic_schedule_audit_failure()`,
      );
    }
    for (const input of [cmd, cmd]) {
      const response = await post(input);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(scheduleRequestWrite.response.parse(body)).toEqual(body);
      expect(body).toEqual({ saved: true });
    }
    const conflict = await post({ ...cmd, decisionNote: "Changed decision" });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: "This request key was already used for a different operation.",
    });
    expect((await db().select().from(fixtures))[0]).toMatchObject({
      scheduledAt: new Date(proposed),
      version: 1,
    });
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "approved",
    );
    expect(
      (
        await db().select().from(fixtureStreams)
      )[0].confirmedScheduledAt?.toISOString(),
    ).toBe(official);
    const businessHistory = (await scheduleWorkspace(a, slug)).requests[0]
      .history;
    expect(
      businessHistory.find((e) => e.action === "approve")?.actor,
    ).toBeNull();
    expect(businessHistory[0]).not.toHaveProperty("detail");
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(1);
    expect(
      (await db().select().from(editionEvents)).filter(
        (event) =>
          event.kind === "competition_schedule" &&
          event.detail.action === "approve",
      ),
    ).toHaveLength(1);
    expect(await db().select().from(resultAuditEvents)).toHaveLength(1);
  });
  it("protects personal slots and ignores overlapping duplicate intervals when counting people", async () => {
    const intervals = [{ start: official, end: "2090-01-01T14:00:00Z" }];
    await scheduleCommand(player, slug, {
      ...command("availability"),
      expectedVersion: 0,
      intervals,
    });
    expect(
      (await scheduleWorkspace(player, slug)).fixtures[0].ownAvailability
        .intervals,
    ).toEqual(intervals);
    const captain = (await scheduleWorkspace(a, slug)).fixtures[0];
    expect(captain.summary[0].count).toBe(1);
    expect(captain.unreported).toBe(1);
    expect(JSON.stringify(await scheduleWorkspace(b, slug))).not.toContain(
      "2090-01-01T14:00:00Z",
    );
    expect(JSON.stringify(await scheduleWorkspace(admin, slug))).not.toContain(
      "2090-01-01T14:00:00Z",
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
  });
  it("replaces and clears saved availability with revision checks and payload identity", async () => {
    const cmd = {
      action: "availability",
      fixtureId: id,
      expectedFixtureVersion: 0,
      requestKey: randomUUID(),
      expectedVersion: 0,
      intervals: [{ start: official, end: proposed }],
    };
    await scheduleCommand(player, slug, cmd);
    await scheduleCommand(player, slug, cmd);
    await expect(
      scheduleCommand(player, slug, { ...cmd, intervals: [] }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      scheduleCommand(player, slug, { ...cmd, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ status: 409 });
    await scheduleCommand(player, slug, {
      ...cmd,
      requestKey: randomUUID(),
      expectedVersion: 1,
      intervals: [],
    });
    expect(
      (await db().select().from(scheduleAvailability))[0].intervals,
    ).toEqual([]);
  });
  it("requires a fresh confirmation after a counterproposal and blocks accepting one's own time", async () => {
    const r = await propose();
    await expect(
      scheduleCommand(
        a,
        slug,
        command("accept", { requestId: r.id, expectedVersion: 1 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await scheduleCommand(
      b,
      slug,
      command("propose", {
        requestId: r.id,
        expectedVersion: 1,
        proposedAt: "2090-01-03T12:00:00Z",
      }),
    );
    await expect(
      scheduleCommand(
        b,
        slug,
        command("accept", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await scheduleCommand(
      a,
      slug,
      command("accept", { requestId: r.id, expectedVersion: 2 }),
    );
    expect((await db().select().from(scheduleRequests))[0]).toMatchObject({
      status: "pending",
      version: 3,
    });
  });
  it("serializes competing first proposals", async () => {
    const results = await Promise.allSettled(
      [a, b].map((u) =>
        scheduleCommand(
          u,
          slug,
          command("propose", {
            requestId: null,
            expectedVersion: 0,
            proposedAt: proposed,
          }),
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db().select().from(scheduleRequests)).toHaveLength(1);
  });
  it("serializes withdrawal versus approval without partial writes", async () => {
    const r = await pending();
    const result = await Promise.allSettled([
      scheduleCommand(
        a,
        slug,
        command("withdraw", { requestId: r.id, expectedVersion: 2 }),
      ),
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
    ]);
    expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [saved] = await db().select().from(scheduleRequests);
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(saved.status === "approved" ? proposed : official);
  });
  it("rejects outsiders, players negotiating, forged actor and read-only channels", async () => {
    await expect(scheduleWorkspace(other, slug)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      scheduleCommand(
        player,
        slug,
        command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      scheduleCommand(a, slug, {
        ...command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
        actorId: b.osuId,
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      withReadChannel(() => scheduleWorkspace(a, slug)),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      withReadChannel(() => scheduleCommand(a, slug, {})),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      scheduleCommand(
        a,
        "other-cup",
        command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
      ),
    ).rejects.toMatchObject({ status: 404 });
  });
  it("rejects self review even when captain is also Admin", async () => {
    const r = await pending();
    vi.stubEnv("ADMIN_OSU_IDS", `${admin.osuId},${a.osuId}`);
    try {
      await expect(
        scheduleCommand(
          a,
          slug,
          command("approve", { requestId: r.id, expectedVersion: 2 }),
        ),
      ).rejects.toMatchObject({ status: 403 });
    } finally {
      vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
    }
  });
  it("staff rejection requires a decision note and retains the original time", async () => {
    const r = await pending();
    await expect(
      scheduleCommand(
        admin,
        slug,
        command("reject", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 400 });
    await scheduleCommand(
      admin,
      slug,
      command("reject", {
        requestId: r.id,
        expectedVersion: 2,
        decisionNote: "No referee coverage",
      }),
    );
    expect((await scheduleWorkspace(a, slug)).requests[0].decisionNote).toBe(
      "No referee coverage",
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
  });
  it("preserves both captains' agreement when the draft locks", async () => {
    const r = await pending();
    await db()
      .update(editionState)
      .set({ lockedAt: new Date() })
      .where(eq(editionState.slug, slug));
    expect((await db().select().from(scheduleRequests))[0]).toMatchObject({
      status: "pending",
      version: 2,
    });
    await scheduleCommand(
      admin,
      slug,
      command("approve", { requestId: r.id, expectedVersion: 2 }),
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(proposed);
  });
  it.each(["time", "cancel", "unpublish", "complete", "captain"])(
    "permanently invalidates a proposal after %s changes through existing data paths",
    async (change) => {
      const r = await pending();
      if (change === "time") {
        await db()
          .update(fixtures)
          .set({ scheduledAt: new Date("2090-01-05T12:00:00Z") })
          .where(eq(fixtures.id, id));
        await db()
          .update(fixtures)
          .set({ scheduledAt: new Date(official) })
          .where(eq(fixtures.id, id));
      }
      if (change === "cancel")
        await db()
          .update(fixtures)
          .set({ status: "cancelled" })
          .where(eq(fixtures.id, id));
      if (change === "unpublish")
        await db()
          .update(fixtures)
          .set({ publishedAt: null })
          .where(eq(fixtures.id, id));
      if (change === "complete")
        await db()
          .update(editionState)
          .set({
            configuration: sql`jsonb_set(configuration, '{status}', '"completed"')`,
          })
          .where(eq(editionState.slug, slug));
      if (change === "captain")
        await db()
          .delete(captains)
          .where(
            and(eq(captains.editionSlug, slug), eq(captains.userId, a.osuId)),
          );
      expect((await db().select().from(scheduleRequests))[0].status).toBe(
        "expired",
      );
      expect(
        (await db().select().from(scheduleEvents)).filter(
          (e) => e.action === "expired",
        ),
      ).toHaveLength(1);
      await expect(
        scheduleCommand(
          admin,
          slug,
          command("approve", { requestId: r.id, expectedVersion: 2 }),
        ),
      ).rejects.toMatchObject({ status: 409 });
    },
  );
  it("retains request and audit history after fixture deletion", async () => {
    await propose();
    await db().delete(fixtures).where(eq(fixtures.id, id));
    const [r] = await db().select().from(scheduleRequests);
    expect(r).toMatchObject({
      status: "expired",
      fixtureId: null,
      fixtureSnapshotId: id,
    });
    expect(
      (await scheduleWorkspace(admin, slug)).requests[0].history,
    ).toHaveLength(2);
  });
  it("allows saved referee settings but invalidates once operational refereeing begins", async () => {
    await db().execute(
      sql`INSERT INTO referee_sessions (fixture_id,edition_slug,settings,dependency_fingerprint,basis) VALUES (${id},${slug},'{}',repeat('0',64),'{}')`,
    );
    await db().execute(
      sql`INSERT INTO referee_events (fixture_id,ordinal,actor_id,request_key,request_hash,payload) VALUES (${id},1,${admin.osuId},${randomUUID()},repeat('0',64),'${sql.raw('{"type":"settings_saved"}')}')`,
    );
    const r = await pending();
    await db().execute(
      sql`INSERT INTO referee_events (fixture_id,ordinal,actor_id,request_key,request_hash,payload) VALUES (${id},2,${admin.osuId},${randomUUID()},repeat('0',64),'${sql.raw('{"type":"order_set"}')}')`,
    );
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "expired",
    );
    await expect(
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("rejects stale, excessive and inverted interval payloads", async () => {
    for (const intervals of [
      [{ start: proposed, end: official }],
      Array.from({ length: 41 }, () => ({ start: official, end: proposed })),
    ])
      await expect(
        scheduleCommand(player, slug, {
          action: "availability",
          fixtureId: id,
          expectedFixtureVersion: 0,
          requestKey: randomUUID(),
          expectedVersion: 0,
          intervals,
        }),
      ).rejects.toMatchObject({ status: 400 });
  });
  it("removes access on membership revocation and excludes a previous membership's availability", async () => {
    await db()
      .update(memberships)
      .set({ leftAt: new Date() })
      .where(eq(memberships.userId, player.osuId));
    await expect(scheduleWorkspace(player, slug)).rejects.toMatchObject({
      status: 403,
    });
  });
  it.each(["decline", "withdraw", "staff-reject"])(
    "preserves official time and terminal history after %s, including late approvals",
    async (decision) => {
      const r = decision === "staff-reject" ? await pending() : await propose();
      const action = decision === "withdraw" ? "withdraw" : "reject";
      await scheduleCommand(
        decision === "staff-reject" ? admin : decision === "withdraw" ? a : b,
        slug,
        command(action, {
          requestId: r.id,
          expectedVersion: decision === "staff-reject" ? 2 : 1,
          ...(decision === "staff-reject"
            ? { decisionNote: "Coverage unavailable" }
            : {}),
        }),
      );
      const [saved] = await db().select().from(scheduleRequests);
      const before = await db().select().from(scheduleEvents);
      await expect(
        scheduleCommand(
          admin,
          slug,
          command("approve", {
            requestId: r.id,
            expectedVersion: saved.version,
          }),
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect(await db().select().from(scheduleEvents)).toEqual(before);
      expect(
        (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
      ).toBe(official);
      expect((await scheduleWorkspace(a, slug)).requests[0].status).toBe(
        decision === "withdraw" ? "withdrawn" : "rejected",
      );
      expect(await db().select().from(resultAuditEvents)).toHaveLength(0);
    },
  );
  it("serializes approval against the actual staff fixture editor", async () => {
    const r = await pending();
    const [f] = await db().select().from(fixtures).where(eq(fixtures.id, id));
    const changed = "2090-01-05T12:00:00.000Z";
    const results = await Promise.allSettled([
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
      fixtureCommand(admin, slug, {
        action: "edit",
        confirmed: true,
        fixtureId: id,
        expectedVersion: 0,
        label: f.label,
        roundId: f.roundId,
        homeTeamId: ta,
        awayTeamId: tb,
        scheduledAt: changed,
        timeZone: f.timeZone,
        status: f.status,
        mappoolId: f.mappoolId,
        position: f.position,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
      }),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const [saved] = await db().select().from(scheduleRequests);
    const approved = saved.status === "approved";
    expect((await db().select().from(fixtures))[0]).toMatchObject({
      version: 1,
      scheduledAt: new Date(approved ? proposed : changed),
    });
    expect(saved.status).toBe(approved ? "approved" : "expired");
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(approved ? 1 : 0);
    expect(
      (await db().select().from(resultAuditEvents)).filter(
        (e) => e.action === "fixture_reschedule",
      ),
    ).toHaveLength(approved ? 1 : 0);
  });
  it("serializes approval against the actual referee start command", async () => {
    const r = await pending();
    const w = await refereeWorkspace(admin, slug, id);
    const results = await Promise.allSettled([
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
      refereeCommand(admin, slug, id, {
        action: "set_order",
        firstBanTeamId: ta,
        firstPickTeamId: tb,
        expectedRevision: 0,
        dependencyFingerprint: w.dependencyFingerprint,
        requestKey: randomUUID(),
      }),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const [saved] = await db().select().from(scheduleRequests);
    const approved = saved.status === "approved";
    expect(saved.status).toBe(approved ? "approved" : "expired");
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(approved ? proposed : official);
    const operational = await db().execute(
      sql`SELECT * FROM referee_events WHERE payload->>'type'='order_set'`,
    );
    expect(operational.rows).toHaveLength(approved ? 0 : 1);
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(approved ? 1 : 0);
    expect(
      (await db().select().from(resultAuditEvents)).filter(
        (e) => e.action === "fixture_reschedule",
      ),
    ).toHaveLength(approved ? 1 : 0);
  });
  it.each(["team", "captain-membership", "result", "started"])(
    "invalidates pending agreement on %s changes and rejects approval without a success event",
    async (change) => {
      const r = await pending();
      if (change === "team")
        await db()
          .update(fixtures)
          .set({ homeTeamId: null })
          .where(eq(fixtures.id, id));
      if (change === "captain-membership")
        await db()
          .update(memberships)
          .set({ leftAt: new Date() })
          .where(eq(memberships.userId, a.osuId));
      if (change === "result")
        await db().insert(matchResults).values({ fixtureId: id });
      if (change === "started")
        await db()
          .update(fixtures)
          .set({ status: "in_progress" })
          .where(eq(fixtures.id, id));
      await expect(
        scheduleCommand(
          admin,
          slug,
          command("approve", { requestId: r.id, expectedVersion: 2 }),
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect((await db().select().from(scheduleRequests))[0].status).toBe(
        "expired",
      );
      expect(
        (await db().select().from(scheduleEvents)).filter(
          (e) => e.action === "approve",
        ),
      ).toHaveLength(0);
      expect(await db().select().from(resultAuditEvents)).toHaveLength(0);
    },
  );
  it("rechecks revoked scoped staff grants and does not broaden referee privileges", async () => {
    const r = await pending();
    const [grant] = await db()
      .insert(staffRoles)
      .values({
        userId: other.osuId,
        role: "admin",
        editionSlug: slug,
        grantedBy: admin.osuId,
      })
      .returning();
    expect((await scheduleWorkspace(other, slug)).admin).toBe(true);
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.id, grant.id));
    await db().insert(staffRoles).values({
      userId: other.osuId,
      role: "referee",
      editionSlug: slug,
      grantedBy: admin.osuId,
    });
    await expect(
      scheduleCommand(
        other,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "pending",
    );
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(0);
  });
  it("does not inherit availability from a previous membership when a player rejoins", async () => {
    await scheduleCommand(
      player,
      slug,
      command("availability", {
        expectedVersion: 0,
        intervals: [{ start: official, end: proposed }],
      }),
    );
    await db()
      .update(memberships)
      .set({ leftAt: new Date() })
      .where(eq(memberships.userId, player.osuId));
    await expect(scheduleWorkspace(player, slug)).rejects.toMatchObject({
      status: 403,
    });
    await db().insert(memberships).values({
      editionSlug: slug,
      teamId: ta,
      userId: player.osuId,
      origin: "draft",
    });
    expect(
      (await scheduleWorkspace(player, slug)).fixtures[0].ownAvailability
        .intervals,
    ).toEqual([]);
    expect((await scheduleWorkspace(a, slug)).fixtures[0].unreported).toBe(2);
    await scheduleCommand(
      player,
      slug,
      command("availability", {
        expectedVersion: 1,
        intervals: [{ start: proposed, end: "2090-01-02T13:00:00Z" }],
      }),
    );
    expect(
      (await scheduleWorkspace(a, slug)).fixtures[0].summary[0].count,
    ).toBe(1);
  });
  it("publishes only the approved fixture instant while preserving referee and streaming assignments", async () => {
    await db()
      .insert(fixtureReferees)
      .values({ fixtureId: id, userId: other.osuId, assignedBy: admin.osuId });
    await db()
      .insert(fixtureStreams)
      .values({
        fixtureId: id,
        userId: other.osuId,
        source: "staff",
        assignedBy: admin.osuId,
        confirmedScheduledAt: new Date(official),
        confirmedTimeZone: "Asia/Taipei",
      });
    const r = await pending();
    expect((await publicFixture(slug, id))?.scheduledAt).toBe(official);
    await scheduleCommand(
      admin,
      slug,
      command("approve", { requestId: r.id, expectedVersion: 2 }),
    );
    const published = await publicFixture(slug, id);
    expect(published?.scheduledAt).toBe(proposed);
    expect(JSON.stringify(published)).not.toContain('"basis"');
    expect((await db().select().from(fixtureReferees))[0].userId).toBe(
      other.osuId,
    );
    expect((await db().select().from(fixtureStreams))[0]).toMatchObject({
      userId: other.osuId,
      confirmedScheduledAt: new Date(official),
    });
    expect(
      (await db().select().from(resultAuditEvents)).filter(
        (e) => e.action === "fixture_reschedule",
      ),
    ).toHaveLength(1);
  });
});
