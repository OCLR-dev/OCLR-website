import { randomUUID } from "node:crypto";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  fixtures,
  editionEvents,
  mappoolEntries,
  mappoolEvents,
  mappools,
  refereeSessions,
  tournamentRounds,
} from "../../src/db/schema";
import { refereeCommand } from "../../src/lib/referee";
import { refereeWorkspace, type RefereeWorkspace } from "../../src/lib/referee-workspace";
import { saveRoundRefereePolicy } from "../../src/lib/round-referee-policy";
import { mappoolCommand } from "../../src/lib/mappools";
import { mappoolWorkspace } from "../../src/lib/mappool-reads";
import {
  seedRefereeFixture,
  refereeTestAdmin as admin,
  refereeTestUser as referee,
  syntheticRefereePolicy as policy,
} from "../fixtures/referee";
import { assertTestDatabase } from "../database";
import { createTournament } from "../../src/lib/tournaments";
import { previewCopy } from "../../src/lib/season-copy-server";
import { rebindRefereePolicy } from "../../src/lib/referee-binding";
import { fixtureCommand } from "../../src/lib/fixtures";
import { twoBanRefereeSteps } from "../../src/lib/referee-defaults";
import { POST as policyRoute } from "../../src/app/api/admin/tournaments/[edition]/rounds/[roundId]/referee-policy/route";
import { roundRefereePolicyWrite } from "../../src/lib/fixture-write-contracts";
const origin = "https://oclr.example.test";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => admin,
}));
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("round referee policies independent of fixtures", () => {
  let w: RefereeWorkspace;
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    w = (await seedRefereeFixture(false)).workspace;
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  const save = (expectedRevision = 0, changes = {}) =>
    saveRoundRefereePolicy(admin, "test-cup", w.round.id, {
      expectedRevision,
      policy: { ...policy, ...changes },
    });
  async function saveBO(wins: number, revision = 1) {
    const [round] = await db()
      .select()
      .from(tournamentRounds)
      .where(eq(tournamentRounds.id, w.round.id));
    return fixtureCommand(admin, "test-cup", {
      action: "round_rules",
      roundId: round.id,
      expectedVersion: round.version,
      expectedRefereePolicyRevision: revision,
      scoringRules: {
        ...round.scoringRules!,
        version: undefined,
        series: { type: "first_to", wins },
      },
      standingsRules: round.standingsRules,
      confirmed: true,
    });
  }
  it("keeps bound BP drafts inactive across copies until the current round slots are confirmed", async () => {
    const original = structuredClone(policy);
    const sourceMap = w.maps.find((m) => m.category === "NM")!;
    original.steps[1].categories = ["NM"];
    original.steps[1].entryIds = [sourceMap.id];
    original.maxReplaysPerMap = 2;
    await save(0, original);
    const slug = "next-cup";
    const copy = async (source: string, target: string, season: string) => {
      const { revision, digest } = await previewCopy(admin, source);
      await createTournament(admin, {
        slug: target,
        name: "Synthetic cup " + season,
        season,
        confirmed: true,
        copy: { source, revision, digest, sections: ["rounds", "pools", "referee"] },
      });
      return digest;
    };
    const digest = await copy("test-cup", slug, "12");
    const read = () => mappoolWorkspace(admin, slug);
    const workspace = await read();
    const rule = workspace.refereeRules![0];
    const pending = rule.pending!;
    expect(rule).toMatchObject({ revision: 0, policy: null });
    expect(pending.bindings).toMatchObject([
      { step: 1, category: "NM", position: sourceMap.position },
    ]);
    expect(JSON.stringify(pending)).not.toContain(sourceMap.id);
    await copy(slug, "third-cup", "13");
    expect((await mappoolWorkspace(admin, "third-cup")).refereeRules).toMatchObject([
      { policy: null, pending: { policy: pending.policy, bindings: pending.bindings } },
    ]);
    const [entry] = await db().select().from(mappoolEntries)
      .where(eq(mappoolEntries.id, sourceMap.id));
    const maps = await db().insert(mappoolEntries).values(
      (["NM", "HD"] as const).map((category, i) => ({
        poolId: workspace.pools[0].id,
        category,
        position: 2,
        beatmapId: 70001 + i,
        metadata: entry.metadata,
      })),
    ).returning();
    const current = (await read()).refereeRules![0].pending!;
    const rebound = rebindRefereePolicy(current, maps, [maps[0].id])!;
    const apply = (expectedDraft?: string, next = rebound) =>
      saveRoundRefereePolicy(admin, slug, rule.roundId, {
        expectedRevision: 0, policy: next, expectedDraft,
      });
    await expect(apply()).rejects.toMatchObject({ status: 409 });
    await expect(apply(pending.digest)).rejects.toMatchObject({ status: 409 });
    await expect(apply(current.digest, original)).rejects.toMatchObject({ status: 400 });
    const wrongCategory = structuredClone(rebound);
    wrongCategory.steps[1].entryIds = [maps[1].id];
    await expect(apply(current.digest, wrongCategory)).rejects.toMatchObject({ status: 400 });
    await expect(apply(current.digest, policy)).rejects.toMatchObject({ status: 400 });
    await expect(apply(current.digest, { ...rebound, commands: null }))
      .rejects.toMatchObject({ status: 400 });
    expect((await read()).refereeRules![0].policy).toBeNull();
    await apply(current.digest);
    const saved = (await read()).refereeRules![0];
    expect(saved.pending).toBeUndefined();
    const expected = structuredClone(original);
    expected.steps[1].entryIds = [maps[0].id];
    expect(saved).toMatchObject({ revision: 1, policy: expected });
    await expect(apply(current.digest)).rejects.toMatchObject({ status: 409 });
    expect((await previewCopy(admin, "test-cup")).digest).toBe(digest);
    const audit = await db().select().from(mappoolEvents)
      .where(eq(mappoolEvents.editionSlug, slug));
    expect(audit.map((row) => row.action)).toEqual(
      expect.arrayContaining(["round_referee_draft", "round_referee_policy"]),
    );
  });
  it("links the scoring BO, BP picks and TB atomically through the sole round rules entry", async () => {
    await save();
    await saveBO(7);
    let read = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    expect(read.series).toEqual({ type: "first_to", wins: 7 });
    expect(
      read.policy!.steps.filter((step) => step.kind === "pick"),
    ).toHaveLength(12);
    expect(read.policy!.steps.at(-1)).toMatchObject({ kind: "tb", tiedAt: 6 });
    expect(read.policy!.steps.filter((step) => step.kind === "ban")).toEqual(
      policy.steps.filter((step) => step.kind === "ban"),
    );
    expect(read.policy!.commands).toEqual(policy.commands);
    expect(read.policyRevision).toBe(2);
    await expect(saveBO(6, 1)).rejects.toMatchObject({ status: 409 });
    await saveBO(6, 2);
    read = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    expect(read.series).toEqual({ type: "first_to", wins: 6 });
    expect(
      read.policy!.steps.filter((step) => step.kind === "pick"),
    ).toHaveLength(10);
    expect(read.policy!.steps.at(-1)?.tiedAt).toBe(5);
  });
  it("rolls scoring and policy back together if the policy audit fails", async () => {
    await save();
    const before = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    await db().execute(
      sql`CREATE FUNCTION test_bo_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action='round_referee_policy' THEN RAISE EXCEPTION 'Synthetic BO audit failure'; END IF; RETURN NEW; END $$; CREATE TRIGGER test_bo_audit_failure BEFORE INSERT ON mappool_events FOR EACH ROW EXECUTE FUNCTION test_bo_audit_failure()`,
    );
    try {
      await expect(saveBO(7)).rejects.toThrow();
      const after = await refereeWorkspace(referee, "test-cup", w.fixture.id);
      expect(after.series).toEqual(before.series);
      expect(after.policy).toEqual(before.policy);
      expect(after.policyRevision).toBe(before.policyRevision);
    } finally {
      await db().execute(sql`DROP FUNCTION test_bo_audit_failure() CASCADE`);
    }
  });
  it("accepts only one concurrent BO save and keeps series and BP consistent", async () => {
    await save();
    const results = await Promise.allSettled([saveBO(7), saveBO(6)]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const read = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    expect(read.series?.type).toBe("first_to");
    const wins = read.series!.type === "first_to" ? read.series!.wins : 0;
    expect(
      read.policy!.steps.filter((step) => step.kind === "pick"),
    ).toHaveLength(2 * (wins - 1));
    expect(read.policy!.steps.at(-1)?.tiedAt).toBe(wins - 1);
  });
  it("saves before any fixture exists without creating a referee session", async () => {
    const [original] = await db()
      .select()
      .from(tournamentRounds)
      .where(eq(tournamentRounds.id, w.round.id));
    const [round] = await db()
      .insert(tournamentRounds)
      .values({
        ...original,
        id: randomUUID(),
        position: 99,
        name: "Synthetic standalone round",
      })
      .returning();
    expect(
      await saveRoundRefereePolicy(admin, "test-cup", round.id, {
        expectedRevision: 0,
        policy,
      }),
    ).toMatchObject({ revision: 1, policy });
    expect(await db().select().from(refereeSessions)).toHaveLength(0);
    const read = await mappoolWorkspace(admin, "test-cup");
    expect(
      read.refereeRules?.find((rule) => rule.roundId === round.id),
    ).toMatchObject({ revision: 1, policy });
    await mappoolCommand(admin, "test-cup", {
      action: "round_delete",
      roundId: round.id,
      expectedVersion: round.version,
      confirmed: true,
    });
    expect(
      await db()
        .select()
        .from(tournamentRounds)
        .where(eq(tournamentRounds.id, round.id)),
    ).toHaveLength(0);
  });
  it("shares saved round policy with the referee panel and preserves no-op writes", async () => {
    await save();
    await save(1);
    const read = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    expect(read.policy).toEqual(policy);
    expect(read.session).toBeNull();
    const audits = await db()
      .select()
      .from(mappoolEvents)
      .where(eq(mappoolEvents.action, "round_referee_policy"));
    expect(audits).toHaveLength(1);
  });
  it("atomically saves BO with BP, scoring release, round version and audit", async () => {
    const existingAudit = await db()
      .select({ id: editionEvents.id })
      .from(editionEvents)
      .where(eq(editionEvents.kind, "competition_round_rules"));
    const [before] = await db()
      .select()
      .from(tournamentRounds)
      .where(eq(tournamentRounds.id, w.round.id));
    const nextPolicy = { ...policy, steps: twoBanRefereeSteps(3, "split") };
    const post = (input: unknown) =>
      policyRoute(
        new Request(
          origin +
            roundRefereePolicyWrite.path
              .replace("{edition}", "test-cup")
              .replace("{roundId}", w.round.id),
          {
            method: "POST",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(input),
          },
        ),
        {
          params: Promise.resolve({ edition: "test-cup", roundId: w.round.id }),
        },
      );
    const response = await post({
      expectedRevision: 0,
      policy: nextPolicy,
      seriesChange: { bestOf: 5, expectedRoundVersion: before.version },
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    const saved = roundRefereePolicyWrite.response.parse(body);
    expect(saved).toEqual(body);
    expect(saved).toMatchObject({
      revision: 1,
      series: { type: "first_to", wins: 3 },
      roundVersion: before.version + 1,
    });
    const [after] = await db()
      .select()
      .from(tournamentRounds)
      .where(eq(tournamentRounds.id, w.round.id));
    expect(after.scoringRules).toMatchObject({
      ...before.scoringRules,
      version: expect.any(String),
      series: { type: "first_to", wins: 3 },
    });
    expect(after.scoringRules?.version).not.toBe(before.scoringRules?.version);
    expect(
      (await refereeWorkspace(referee, "test-cup", w.fixture.id)).series,
    ).toEqual({ type: "first_to", wins: 3 });
    const addedAudit = (
      await db()
        .select()
        .from(editionEvents)
        .where(eq(editionEvents.kind, "competition_round_rules"))
    ).filter(
      (event) => !existingAudit.some((previous) => previous.id === event.id),
    );
    expect(addedAudit).toHaveLength(1);
    expect(addedAudit[0].detail).toMatchObject({
      entity: { type: "tournament_round", id: w.round.id },
      before: { version: before.version },
      after: {
        version: before.version + 1,
        scoringRules: { series: { type: "first_to", wins: 3 } },
      },
    });
    const stale = await post({
      expectedRevision: 1,
      policy: nextPolicy,
      seriesChange: { bestOf: 7, expectedRoundVersion: before.version },
    });
    expect(stale.status).toBe(409);
  });
  it("rejects mismatched TB, even BO and missing scoring without partially changing the round", async () => {
    const [before] = await db()
      .select()
      .from(tournamentRounds)
      .where(eq(tournamentRounds.id, w.round.id));
    for (const bestOf of [4, 5]) {
      await expect(
        saveRoundRefereePolicy(admin, "test-cup", w.round.id, {
          expectedRevision: 0,
          policy,
          seriesChange: { bestOf, expectedRoundVersion: before.version },
        }),
      ).rejects.toMatchObject({ status: 400 });
    }
    expect(
      (
        await db()
          .select()
          .from(tournamentRounds)
          .where(eq(tournamentRounds.id, w.round.id))
      )[0],
    ).toEqual(before);
    await db()
      .update(tournamentRounds)
      .set({ scoringRules: null })
      .where(eq(tournamentRounds.id, w.round.id));
    await expect(
      saveRoundRefereePolicy(admin, "test-cup", w.round.id, {
        expectedRevision: 0,
        policy,
        seriesChange: { bestOf: 5, expectedRoundVersion: before.version },
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("persists repeat Ban controls and rejects TB as a repeat exception", async () => {
    await save(0, {
      banCategoryRules: { allowRepeats: false, repeatExceptions: ["NM", "FM"] },
    });
    expect(
      (await refereeWorkspace(referee, "test-cup", w.fixture.id)).policy
        ?.banCategoryRules,
    ).toEqual({ allowRepeats: false, repeatExceptions: ["NM", "FM"] });
    await save(1, {
      banCategoryRules: { allowRepeats: true, repeatExceptions: [] },
    });
    await expect(
      save(2, {
        banCategoryRules: { allowRepeats: false, repeatExceptions: ["TB"] },
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(
      (await refereeWorkspace(referee, "test-cup", w.fixture.id))
        .policyRevision,
    ).toBe(2);
  });
  it("rejects referee, wrong edition and stale revisions", async () => {
    await expect(
      saveRoundRefereePolicy(referee, "test-cup", w.round.id, {
        expectedRevision: 0,
        policy,
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      saveRoundRefereePolicy(admin, "another-cup", w.round.id, {
        expectedRevision: 0,
        policy,
      }),
    ).rejects.toMatchObject({ status: 404 });
    await save();
    await expect(save(0)).rejects.toMatchObject({ status: 409 });
    const results = await Promise.allSettled([
      save(1, { maxReplaysPerMap: 1 }),
      save(1, { maxReplaysPerMap: 2 }),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
  });
  it("rejects foreign pool entries and an incompatible tiebreak", async () => {
    const invalid = structuredClone(policy);
    invalid.steps[0].entryIds = [randomUUID()];
    await expect(
      saveRoundRefereePolicy(admin, "test-cup", w.round.id, {
        expectedRevision: 0,
        policy: invalid,
      }),
    ).rejects.toMatchObject({ status: 400 });
    invalid.steps[0].entryIds = [];
    invalid.steps.at(-1)!.tiedAt = 5;
    await expect(
      saveRoundRefereePolicy(admin, "test-cup", w.round.id, {
        expectedRevision: 0,
        policy: invalid,
      }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("protects active steps in another fixture even through the legacy panel command", async () => {
    await save();
    w = await refereeWorkspace(admin, "test-cup", w.fixture.id);
    const command = async (action: Record<string, unknown>) => {
      w = (
        await refereeCommand(admin, "test-cup", w.fixture.id, {
          ...action,
          requestKey: randomUUID(),
          expectedRevision: w.session?.revision ?? 0,
          dependencyFingerprint: w.dependencyFingerprint,
        })
      ).workspace;
    };
    await command({
      action: "set_order",
      firstBanTeamId: w.teams[0].id,
      firstPickTeamId: w.teams[0].id,
    });
    await command({
      action: "record_selection",
      entryId: w.maps.find((map) => map.category === "NM")!.id,
    });
    await expect(save(1, { maxReplaysPerMap: 1 })).rejects.toMatchObject({
      status: 409,
    });
    await expect(saveBO(7)).rejects.toMatchObject({ status: 409 });
    const [original] = await db()
      .select()
      .from(fixtures)
      .where(eq(fixtures.id, w.fixture.id));
    const [other] = await db()
      .insert(fixtures)
      .values({
        ...original,
        id: randomUUID(),
        position: 99,
        label: "Other fixture",
      })
      .returning();
    const otherWorkspace = await refereeWorkspace(admin, "test-cup", other.id);
    await expect(
      refereeCommand(admin, "test-cup", other.id, {
        action: "configure_policy",
        expectedPolicyRevision: 1,
        policy: { ...policy, maxReplaysPerMap: 1 },
        requestKey: randomUUID(),
        expectedRevision: 0,
        dependencyFingerprint: otherWorkspace.dependencyFingerprint,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await refereeWorkspace(admin, "test-cup", w.fixture.id)).events,
    ).toEqual(w.events);
  });
  it("protects completed-fixture pool history", async () => {
    await save();
    const [fixture] = await db()
      .select()
      .from(fixtures)
      .where(eq(fixtures.id, w.fixture.id));
    await db()
      .update(mappools)
      .set({ lockedAt: new Date() })
      .where(eq(mappools.id, fixture.mappoolId!));
    await expect(save(1, { maxReplaysPerMap: 1 })).rejects.toMatchObject({
      status: 409,
    });
    await expect(saveBO(7)).rejects.toMatchObject({ status: 409 });
  });
});
