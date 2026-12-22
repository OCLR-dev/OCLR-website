import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  fixtures,
  editionState,
  matchResults,
  staffRoles,
  users,
  registrations,
  editionEvents,
  weeklyAwardReleases,
  awardSettings,
  captains,
  draftSessions,
  draftPicks,
} from "../../src/db/schema";
import { awardCommand } from "../../src/lib/awards";
import { awardWorkspace, publicAwards } from "../../src/lib/award-reads";
import { seedEditions } from "../fixtures/editions";
import { seedAwardReview, awardWeeks } from "../fixtures/awards";
import { assertTestDatabase } from "../database";
import { readTournament } from "../../src/lib/tournament-reads";
import { tournamentCommand } from "../../src/lib/tournaments";
import { POST as awardsRoute } from "../../src/app/api/admin/tournaments/[edition]/awards/route";
import { changeAwardsWrite } from "../../src/lib/results-publication-write-contracts";
import { extendedSchemas } from "../../src/lib/extended-read-resources";
const origin = "https://oclr.example.test";
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => admin,
}));
const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 113001, username: "Synthetic Admin" },
  referee = { osuId: 113002, username: "Synthetic Referee" };
describe.skipIf(!url)("edition weekly award review and publication", () => {
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedEditions();
    await db().insert(users).values([admin, referee]);
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  async function configure(
    policy: "relative-game-mean-v1" | "yumu-mra-v4" = "relative-game-mean-v1",
  ) {
    const seeded = await seedAwardReview(admin.osuId, referee.osuId);
    const data = await awardCommand(admin, "test-cup", {
      action: "configure",
      policy,
      confirmed: true,
      expectedVersion: 0,
      weeks: awardWeeks,
    });
    return { seeded, data };
  }
  const publish = (fingerprint: string) =>
    awardCommand(admin, "test-cup", {
      action: "publish",
      confirmed: true,
      expectedVersion: 1,
      week: 1,
      fingerprint,
    });
  it("invalidates the previous release after changing thresholds and preserves the rule snapshot", async () => {
    const { data } = await configure();
    await publish(data.reports[0].fingerprint);
    const thresholds = { mvp: 9, mip: 3, rookie: 2, rookieTier: 5 };
    const next = await awardCommand(admin, "test-cup", {
      action: "configure",
      confirmed: true,
      expectedVersion: 1,
      weeks: awardWeeks,
      thresholds,
    });
    const serialized = JSON.parse(JSON.stringify(next));
    expect(extendedSchemas.awardWorkspace.parse(serialized)).toMatchObject({
      thresholds,
    });
    expect(next.reports[0].thresholds).toEqual(thresholds);
    expect(next.reports[0].fingerprint).not.toBe(data.reports[0].fingerprint);
    expect(next.releases[0].report.thresholds).toEqual({
      mvp: 6,
      mip: 5,
      rookie: 5,
      rookieTier: 4,
    });
    expect((await publicAwards("test-cup"))?.[0]).toMatchObject({
      stale: true,
      candidates: [],
      mvp: [],
    });
    const retained = await awardCommand(admin, "test-cup", {
      action: "configure",
      confirmed: true,
      expectedVersion: 2,
      weeks: awardWeeks,
    });
    expect(retained.thresholds).toEqual(thresholds);
    await awardCommand(admin, "test-cup", {
      action: "publish",
      confirmed: true,
      expectedVersion: retained.version,
      week: 1,
      fingerprint: retained.reports[0].fingerprint,
    });
    const published = await publicAwards("test-cup");
    expect(extendedSchemas.publicAwards.parse(published)).toMatchObject([
      { stale: false, thresholds },
    ]);
  });
  it.each(["relative-game-mean-v1", "yumu-mra-v4"] as const)(
    "invalidates %s award releases after a multiplier change while retaining their immutable snapshot",
    async (policy) => {
      const { data } = await configure(policy);
      await publish(data.reports[0].fingerprint);
      const [original] = await db().select().from(weeklyAwardReleases);
      const saved = (await readTournament("test-cup"))!;
      const e = saved.edition;
      await tournamentCommand(admin, "test-cup", {
        action: "general",
        confirmed: true,
        expectedRevision: saved.revision,
        name: e.name,
        season: e.season,
        summary: e.summary,
        status: e.status,
        timeZone: e.timeZone,
        branding: e.branding,
        ezScoreMultiplier: 1.5,
      });
      const current = await awardWorkspace(admin, "test-cup");
      expect(current.reports[0].evidence[0]).toMatchObject({
        ezScoreMultiplier: 1.5,
        statisticsScorePolicy: "ez-score-v1",
      });
      // Even unchanged normalized values must record the new scoring policy.
      expect(current.reports[0].candidates).toEqual(data.reports[0].candidates);
      expect(current.reports[0].fingerprint).not.toBe(
        data.reports[0].fingerprint,
      );
      expect((await publicAwards("test-cup"))![0]).toMatchObject({
        stale: true,
        candidates: [],
      });
      expect((await db().select().from(weeklyAwardReleases))[0]).toEqual(
        original,
      );
      await expect(publish(data.reports[0].fingerprint)).rejects.toMatchObject({
        status: 409,
      });
      await publish(current.reports[0].fingerprint);
      expect((await publicAwards("test-cup"))![0].stale).toBe(false);
      expect(await db().select().from(weeklyAwardReleases)).toHaveLength(2);
    },
  );
  it("derives current tiers, excludes captains, blocks unreleased tier sources and follows undo", async () => {
    const { seeded } = await configure();
    const sequence = [seeded.home.teamId, seeded.away.teamId];
    const [session] = await db()
      .insert(draftSessions)
      .values({
        editionSlug: "test-cup",
        state: "live",
        turnIndex: 1,
        turnSequence: sequence,
      })
      .returning();
    const [pick] = await db()
      .insert(draftPicks)
      .values({
        sessionId: session.id,
        playerId: seeded.home.memberId,
        teamId: seeded.home.teamId,
        captainId: seeded.home.captainId,
        actorId: admin.osuId,
        turnIndex: 0,
        mode: "staff_on_behalf",
        requestKey: crypto.randomUUID(),
        requestHash: "synthetic",
        revision: 1,
      })
      .returning();
    let data = await awardWorkspace(admin, "test-cup");
    expect(data.selectedPlayerIds).toEqual(
      expect.arrayContaining([seeded.home.captainId, seeded.home.memberId]),
    );
    expect(data.selectedPlayerIds).not.toContain(seeded.away.memberId);
    expect(data.tiers).toContainEqual({
      userId: seeded.home.memberId,
      tier: 1,
    });
    expect(
      data.tiers.find((t) => t.userId === seeded.home.captainId)?.tier,
    ).toBe(0);
    expect(
      data.reports[0].candidates.find((c) => c.userId === seeded.home.captainId)
        ?.tier,
    ).toBe(0);
    await expect(publish(data.reports[0].fingerprint)).rejects.toMatchObject({
      status: 409,
    });
    await db()
      .update(draftSessions)
      .set({
        publishedRevision: 1,
        publicSnapshot: {
          sessionId: session.id,
          version: 1,
          state: "live",
          turnIndex: 1,
          turnCount: sequence.length,
          activeTeam: null,
          picks: [
            {
              id: pick.id,
              turnIndex: 0,
              team: {
                id: seeded.home.teamId,
                name: "Synthetic home",
                captain: {
                  osuId: seeded.home.captainId,
                  username: "Synthetic captain",
                },
              },
              player: {
                osuId: seeded.home.memberId,
                username: "Synthetic member",
              },
            },
          ],
          rosters: [],
          pool: null,
        },
      })
      .where(eq(draftSessions.id, session.id));
    data = await awardWorkspace(admin, "test-cup");
    await publish(data.reports[0].fingerprint);
    expect(
      (await publicAwards("test-cup"))![0].candidates.find(
        (c) => c.userId === seeded.home.memberId,
      )?.tier,
    ).toBe(1);
    await db()
      .update(draftPicks)
      .set({ voidedAt: new Date() })
      .where(eq(draftPicks.id, pick.id));
    data = await awardWorkspace(admin, "test-cup");
    expect(data.selectedPlayerIds).not.toContain(seeded.home.memberId);
    expect(data.tiers.filter((t) => t.tier > 0)).toEqual([]);
    expect(data.reports[0].rookie).toEqual([]);
    expect((await publicAwards("test-cup"))![0]).toMatchObject({
      stale: true,
      candidates: [],
      rookie: [],
    });
    await expect(
      awardCommand(admin, "test-cup", {
        action: "configure",
        policy: "relative-game-mean-v1",
        confirmed: true,
        expectedVersion: 1,
        weeks: awardWeeks,
        tiers: [{ userId: seeded.home.captainId, tier: 4 }],
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("does not disclose an unpublished captain through Tier 0 awards", async () => {
    const { seeded } = await configure();
    await db()
      .update(captains)
      .set({ published: false })
      .where(eq(captains.userId, seeded.home.captainId));
    const data = await awardWorkspace(admin, "test-cup");
    expect(
      data.tiers.find((t) => t.userId === seeded.home.captainId)?.tier,
    ).toBe(0);
    await expect(publish(data.reports[0].fingerprint)).rejects.toMatchObject({
      status: 409,
    });
    expect(await publicAwards("test-cup")).toEqual([]);
  });
  it("uses only included published approved games, keeps repeated publication idempotent, and preserves release history", async () => {
    const { data, seeded } = await configure();
    expect(data.reports[0].issues).toEqual([]);
    expect(data.reports[0].candidates.every((c) => c.appearances === 6)).toBe(
      true,
    );
    expect(await publicAwards("test-cup")).toEqual([]);
    const slug = "test-cup";
    const post = (fingerprint: string) =>
      awardsRoute(
        new Request(
          origin + changeAwardsWrite.path.replace("{edition}", slug),
          {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify({
              action: "publish",
              confirmed: true,
              expectedVersion: 1,
              week: 1,
              fingerprint,
            }),
          },
        ),
        { params: Promise.resolve({ edition: slug }) },
      );
    const { fingerprint } = data.reports[0];
    for (const value of [fingerprint, fingerprint]) {
      const response = await post(value);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(
        extendedSchemas[changeAwardsWrite.response.readResource].parse(body),
      ).toEqual(body);
      expect(body.releases).toHaveLength(1);
    }
    expect(await db().select().from(weeklyAwardReleases)).toHaveLength(1);
    expect((await publicAwards("test-cup"))![0].stale).toBe(false);
    // A submitted correction does not replace the authoritative published revision.
    await db()
      .update(matchResults)
      .set({ state: "submitted", currentRevision: 2 })
      .where(eq(matchResults.fixtureId, seeded.fixtureId));
    expect((await publicAwards("test-cup"))![0].stale).toBe(false);
    await db()
      .update(fixtures)
      .set({ scheduledAt: new Date("2026-10-09T12:00:00Z") })
      .where(eq(fixtures.id, seeded.fixtureId));
    const stale = (await publicAwards("test-cup"))![0];
    expect(stale.stale).toBe(true);
    expect(stale.candidates).toEqual([]);
    expect(stale.mvp).toEqual([]);
    const staleResponse = await post(data.reports[0].fingerprint);
    expect(staleResponse.status).toBe(409);
    expect(await staleResponse.json()).toEqual({
      error: "Award source data changed. Review the refreshed calculation.",
    });
    const refreshed = await awardWorkspace(admin, "test-cup");
    const replacement = refreshed.reports[0].fingerprint;
    const before = await db().select().from(weeklyAwardReleases);
    const publicationAudits = () =>
      db()
        .select({ id: editionEvents.id })
        .from(editionEvents)
        .where(eq(editionEvents.kind, "awards_publish"));
    await db().execute(sql`
      CREATE FUNCTION test_reject_award_audit() RETURNS trigger
      LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.kind = 'awards_publish' THEN
          RAISE EXCEPTION 'Synthetic award audit failure';
        END IF;
        RETURN NEW;
      END;
      $$;
      CREATE TRIGGER test_reject_award_audit BEFORE INSERT ON edition_events
      FOR EACH ROW EXECUTE FUNCTION test_reject_award_audit();
    `);
    try {
      expect((await post(replacement)).status).toBe(500);
      expect(await db().select().from(weeklyAwardReleases)).toEqual(before);
      expect(await publicAwards(slug)).toEqual([stale]);
      expect(await publicationAudits()).toHaveLength(1);
    } finally {
      await db().execute(sql`
        DROP TRIGGER test_reject_award_audit ON edition_events;
        DROP FUNCTION test_reject_award_audit();
      `);
    }
    expect((await post(replacement)).status).toBe(200);
    expect((await publicAwards(slug))?.[0]).toMatchObject({
      revision: 2,
      stale: false,
    });
    expect(await publicationAudits()).toHaveLength(2);
    expect(await db().select().from(weeklyAwardReleases)).toHaveLength(2);
    const release = (await awardWorkspace(admin, "test-cup")).releases[0];
    await awardCommand(admin, "test-cup", {
      action: "unpublish",
      confirmed: true,
      expectedVersion: 1,
      week: 1,
      releaseId: release.id,
    });
    expect(await publicAwards("test-cup")).toEqual([]);
  });
  it("enforces role scope, concurrent configuration versions and publication privacy", async () => {
    await configure();
    await expect(awardWorkspace(referee, "test-cup")).rejects.toMatchObject({
      status: 403,
    });
    await db().insert(editionState).values({ slug: "other-cup" });
    await db().insert(staffRoles).values({
      userId: referee.osuId,
      role: "admin",
      editionSlug: "other-cup",
      grantedBy: admin.osuId,
    });
    await expect(awardWorkspace(referee, "test-cup")).rejects.toMatchObject({
      status: 403,
    });
    const command = {
      action: "configure",
      policy: "relative-game-mean-v1",
      confirmed: true,
      expectedVersion: 1,
      weeks: awardWeeks,
    };
    const attempts = await Promise.allSettled([
      awardCommand(admin, "test-cup", command),
      awardCommand(admin, "test-cup", command),
    ]);
    expect(attempts.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const current = await awardWorkspace(admin, "test-cup");
    await db()
      .update(registrations)
      .set({ status: "pending" })
      .where(eq(registrations.userId, current.reports[0].mvp[0]));
    const privateData = await awardWorkspace(admin, "test-cup");
    await expect(
      awardCommand(admin, "test-cup", {
        action: "publish",
        confirmed: true,
        expectedVersion: 2,
        week: 1,
        fingerprint: privateData.reports[0].fingerprint,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await db().select().from(editionEvents)).filter(
        (e) => e.kind === "awards_publish",
      ),
    ).toHaveLength(0);
  });
  it("ignores legacy manual Tiers and invalidates releases after source retraction", async () => {
    const { data, seeded } = await configure();
    await publish(data.reports[0].fingerprint);
    await db()
      .update(awardSettings)
      .set({ tiers: [{ userId: seeded.home.captainId, tier: 4 }] })
      .where(eq(awardSettings.editionSlug, "test-cup"));
    expect(
      (await awardWorkspace(admin, "test-cup")).tiers.every(
        (t) => t.tier === 0,
      ),
    ).toBe(true);
    expect((await publicAwards("test-cup"))![0].stale).toBe(false);
    await db()
      .update(matchResults)
      .set({ publishedRevision: null, publishedAt: null })
      .where(eq(matchResults.fixtureId, seeded.fixtureId));
    expect(
      (await awardWorkspace(admin, "test-cup")).reports[0].candidates,
    ).toEqual([]);
    expect((await publicAwards("test-cup"))![0].candidates).toEqual([]);
  });
});
