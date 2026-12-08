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
  mappoolEvents,
  mappools,
  refereeRoundKeyRules,
  tournamentRounds,
  tournamentStages,
} from "../../src/db/schema";
import { mappoolCommand } from "../../src/lib/mappools";
import { mappoolWorkspace } from "../../src/lib/mappool-reads";
import {
  createDefaultRefereeKeyRulesTemplate,
  reorderRefereeKeyRuleItems,
} from "../../src/lib/referee-key-rules-model";
import {
  refereeWorkspace,
  type RefereeWorkspace,
} from "../../src/lib/referee-workspace";
import {
  saveOrganizerKeyRulesTemplate,
  saveRoundKeyRules,
} from "../../src/lib/round-key-rules";
import { edition } from "../fixtures/edition";
import { seedEditions } from "../fixtures/editions";
import { assertTestDatabase } from "../database";
import {
  refereeTestAdmin as admin,
  refereeTestUser as referee,
  seedRefereeFixture,
} from "../fixtures/referee";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("round referee key rules", () => {
  let w: RefereeWorkspace;

  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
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

  it("shares an updated template within the edition and keeps round rules separate", async () => {
    const slug = "test-cup";
    const defaults = createDefaultRefereeKeyRulesTemplate();
    const before = await mappoolWorkspace(admin, slug);
    expect(before.keyRulesTemplate).toEqual({ revision: 0, items: defaults });
    await seedEditions([{ ...edition, slug: "other-cup" }]);
    const roundRules = [{ id: "match", title: "Roll", content: "Saved round rule" }];
    await saveRoundKeyRules(admin, slug, w.round.id, {
      expectedRevision: 0,
      items: roundRules,
    });

    const items = defaults.slice(0, 2).reverse();
    const saved = await saveOrganizerKeyRulesTemplate(admin, slug, {
      expectedRevision: 0,
      confirmed: true,
      items,
    });
    expect(saved).toEqual({ revision: 1, items });
    const refreshed = await mappoolWorkspace(admin, slug);
    expect(refreshed.keyRulesTemplate).toEqual(saved);
    expect(refreshed.keyRules).toContainEqual({
      roundId: w.round.id,
      revision: 1,
      items: roundRules,
    });
    expect((await refereeWorkspace(referee, slug, w.fixture.id)).keyRules).toEqual(
      roundRules,
    );
    expect((await mappoolWorkspace(admin, "other-cup")).keyRulesTemplate).toEqual({
      revision: 0,
      items: defaults,
    });
  });

  it("requires permission and confirmation and accepts only one concurrent template change", async () => {
    const slug = "test-cup";
    const first = {
      expectedRevision: 0,
      confirmed: true,
      items: [{ id: "a", title: "Timer", content: "Ban 60 seconds" }],
    };
    await expect(saveOrganizerKeyRulesTemplate(referee, slug, first)).rejects
      .toMatchObject({ status: 403 });
    await expect(
      saveOrganizerKeyRulesTemplate(admin, slug, { ...first, confirmed: false }),
    ).rejects.toMatchObject({ status: 400 });

    const second = {
      ...first,
      items: [{ id: "b", title: "Timer", content: "Ban 90 seconds" }],
    };
    const results = await Promise.allSettled([
      saveOrganizerKeyRulesTemplate(admin, slug, first),
      saveOrganizerKeyRulesTemplate(admin, slug, second),
    ]);
    const successful = results.find((result) => result.status === "fulfilled");
    expect(successful?.value.revision).toBe(1);
    expect(results.find((result) => result.status === "rejected")?.reason)
      .toMatchObject({ status: 409 });
    expect((await mappoolWorkspace(admin, slug)).keyRulesTemplate).toEqual(
      successful?.value,
    );
    const changes = await db()
      .select()
      .from(mappoolEvents)
      .where(eq(mappoolEvents.action, "key_rules_template"));
    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({
      editionSlug: slug,
      actorId: admin.osuId,
      after: successful?.value,
    });
  });

  it("stays empty until explicitly saved, then persists edits, deletions and order across workspaces", async () => {
    const initialMappool = await mappoolWorkspace(admin, "test-cup");
    expect(
      initialMappool.keyRules?.find((r) => r.roundId === w.round.id),
    ).toEqual({
      roundId: w.round.id,
      revision: 0,
      items: [],
    });
    const initialRef = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    expect(initialRef.keyRules).toEqual([]);
    expect(initialRef.keyRulesRevision).toBe(0);

    const template = createDefaultRefereeKeyRulesTemplate();
    const firstSave = await saveRoundKeyRules(admin, "test-cup", w.round.id, {
      expectedRevision: 0,
      items: template,
    });
    expect(firstSave.revision).toBe(1);
    expect(firstSave.items).toEqual(template);

    // Edit one item, delete one item, and move the last item to the top.
    const edited = template
      .filter((item) => item.id !== "default-ban")
      .map((item) =>
        item.id === "default-timer"
          ? { ...item, content: "Ban 60 秒／Pick 120 秒。" }
          : item,
      );
    const reordered = reorderRefereeKeyRuleItems(edited, edited.length - 1, 0);
    const secondSave = await saveRoundKeyRules(admin, "test-cup", w.round.id, {
      expectedRevision: 1,
      items: reordered,
    });
    expect(secondSave.revision).toBe(2);

    const refreshedAdmin = await mappoolWorkspace(admin, "test-cup");
    expect(
      refreshedAdmin.keyRules?.find((r) => r.roundId === w.round.id),
    ).toEqual({
      roundId: w.round.id,
      revision: 2,
      items: reordered,
    });

    const refreshedRef = await refereeWorkspace(
      referee,
      "test-cup",
      w.fixture.id,
    );
    expect(refreshedRef.keyRules).toEqual(reordered);
    expect(refreshedRef.keyRulesRevision).toBe(2);

    const events = await db()
      .select()
      .from(mappoolEvents)
      .where(eq(mappoolEvents.action, "round_key_rules"));
    expect(events).toHaveLength(2);
  });

  it("isolates key rules per round when switching fixtures in different rounds", async () => {
    const [stage] = await db()
      .select()
      .from(tournamentStages)
      .where(eq(tournamentStages.editionSlug, "test-cup"));
    const [secondRound] = await db()
      .insert(tournamentRounds)
      .values({
        editionSlug: "test-cup",
        stageId: stage!.id,
        name: "Quarterfinals",
        position: 2,
      })
      .returning();
    const [secondFixture] = await db()
      .insert(fixtures)
      .values({
        editionSlug: "test-cup",
        roundId: secondRound!.id,
        label: "QF1",
        position: 2,
        status: "scheduled",
        timeZone: "UTC",
      })
      .returning();

    const roundOneItems = [
      { id: "r1", title: "Group Rule", content: "Group BO11" },
    ];
    const roundTwoItems = [
      { id: "r2", title: "QF Rule", content: "Knockout BO13" },
    ];
    await saveRoundKeyRules(admin, "test-cup", w.round.id, {
      expectedRevision: 0,
      items: roundOneItems,
    });
    await saveRoundKeyRules(admin, "test-cup", secondRound!.id, {
      expectedRevision: 0,
      items: roundTwoItems,
    });

    const ws1 = await refereeWorkspace(admin, "test-cup", w.fixture.id);
    const ws2 = await refereeWorkspace(admin, "test-cup", secondFixture!.id);
    expect(ws1.keyRules).toEqual(roundOneItems);
    expect(ws2.keyRules).toEqual(roundTwoItems);
  });

  it("allows mid-round updates after pool lock without invalidating the session fingerprint", async () => {
    const before = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    await db()
      .update(mappools)
      .set({ lockedAt: new Date() })
      .where(eq(mappools.roundId, w.round.id));

    const saved = await saveRoundKeyRules(admin, "test-cup", w.round.id, {
      expectedRevision: 0,
      items: [{ id: "live", title: "暫停", content: "每隊一次，每次 3 分鐘。" }],
    });
    expect(saved.revision).toBe(1);

    const after = await refereeWorkspace(referee, "test-cup", w.fixture.id);
    expect(after.keyRules).toEqual(saved.items);
    expect(after.dependencyFingerprint).toBe(before.dependencyFingerprint);
  });

  it("enforces permissions, optimistic concurrency, and cleans up on round deletion", async () => {
    await expect(
      saveRoundKeyRules(referee, "test-cup", w.round.id, {
        expectedRevision: 0,
        items: [],
      }),
    ).rejects.toMatchObject({ status: 403 });

    await saveRoundKeyRules(admin, "test-cup", w.round.id, {
      expectedRevision: 0,
      items: [{ id: "v1", title: "Roll", content: "Winner picks first." }],
    });

    await expect(
      saveRoundKeyRules(admin, "test-cup", w.round.id, {
        expectedRevision: 0,
        items: [{ id: "v2", title: "Roll", content: "Stale edit." }],
      }),
    ).rejects.toMatchObject({ status: 409 });

    const [stage] = await db()
      .select()
      .from(tournamentStages)
      .where(eq(tournamentStages.editionSlug, "test-cup"));
    const [emptyRound] = await db()
      .insert(tournamentRounds)
      .values({
        editionSlug: "test-cup",
        stageId: stage!.id,
        name: "Disposable Round",
        position: 9,
      })
      .returning();

    await saveRoundKeyRules(admin, "test-cup", emptyRound!.id, {
      expectedRevision: 0,
      items: [{ id: "tmp", title: "Temp", content: "To be deleted." }],
    });
    await mappoolCommand(admin, "test-cup", {
      action: "round_delete",
      roundId: emptyRound!.id,
      expectedVersion: emptyRound!.version,
      confirmed: true,
    });
    const remaining = await db()
      .select()
      .from(refereeRoundKeyRules)
      .where(eq(refereeRoundKeyRules.roundId, emptyRound!.id));
    expect(remaining).toHaveLength(0);
  });
});
