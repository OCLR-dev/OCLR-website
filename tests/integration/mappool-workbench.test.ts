import { revalidatePath } from "next/cache";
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
import { eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  users,
  staffRoles,
  mappoolCandidates,
  mappoolCandidateComments,
  mappoolCandidateRounds,
  mappoolEvents,
  mappools,
  mappoolEntries,
  mappoolSlotBackups,
  mappoolSlotComments,
  tournamentStages,
  tournamentRounds,
  editionState,
} from "../../src/db/schema";
import { selectionCommand } from "../../src/lib/mappool-workbench";
import { previewCandidates } from "../../src/lib/mappool-workbench-preview";
import {
  candidateComments,
  selectionWorkspace,
} from "../../src/lib/mappool-workbench-reads";
import {
  changeDraftMapComments,
  changeMappoolSlotComments,
  draftMapComments,
  mappoolSlotCommentCounts,
  mappoolSlotComments as readSlotCommentsService,
  mappoolSlotRecentComments,
} from "../../src/lib/mappool-discussion";
import { slotDiscussionKey } from "../../src/lib/mappool-model";
import { mappoolWorkspace, publicMappools } from "../../src/lib/mappool-reads";
import {
  changeMappoolSlotBackups,
  mappoolSlotBackupBeatmapIds,
  mappoolSlotBackups as readSlotBackupsService,
} from "../../src/lib/mappool-slot-backups";
import { candidateHistory } from "../../src/lib/mappool-history";
import { mappoolCommand } from "../../src/lib/mappools";
import { fetchBeatmap, fetchBeatmaps } from "../../src/lib/osu-beatmaps";
import { HttpError } from "../../src/lib/http";
import { withReadChannel } from "../../src/lib/read-channel";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { statisticsArchive } from "../fixtures/archive-statistics";
import { assertTestDatabase } from "../database";
import {
  GET as workbenchGet,
  POST as workbenchRoute,
} from "../../src/app/api/admin/tournaments/[edition]/mappool-workbench/route";
import {
  GET as draftDiscussionGet,
  POST as draftDiscussionPost,
} from "../../src/app/api/admin/tournaments/[edition]/mappools/entries/[entryId]/beatmaps/[beatmapId]/comments/route";
import {
  GET as slotDiscussionGet,
  POST as slotDiscussionPost,
} from "../../src/app/api/admin/tournaments/[edition]/mappools/pools/[poolId]/slots/[category]/[position]/comments/route";
import {
  GET as slotBackupsGet,
  POST as slotBackupsPost,
} from "../../src/app/api/admin/tournaments/[edition]/mappools/pools/[poolId]/slots/[category]/[position]/backups/route";
import {
  candidatePreviewResponse,
  changeMappoolWorkbenchWrite,
  selectionReceipt,
} from "../../src/lib/mappool-write-contracts";
import type { User } from "../../src/lib/auth/sessions";
const origin = "https://oclr.example.test";
let routeActor: User;
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => routeActor,
}));
function post(actor: User, input: unknown) {
  routeActor = actor;
  return workbenchRoute(
    new Request(
      origin + changeMappoolWorkbenchWrite.path.replace("{edition}", slug),
      {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(input),
      },
    ),
    { params: Promise.resolve({ edition: slug }) },
  );
}
vi.mock("../../src/lib/osu-beatmaps", () => ({
  fetchBeatmap: vi.fn(),
  fetchBeatmaps: vi.fn(),
  withBeatmapAttributes: (value: unknown) => value,
}));
const url = process.env.TEST_DATABASE_URL;
const slug = edition.slug;
const admin = { osuId: 57201, username: "Synthetic Admin" },
  pooler = { osuId: 57202, username: "Synthetic Pooler" },
  tester = { osuId: 57203, username: "Synthetic Tester" },
  developer = { osuId: 57204, username: "Synthetic Developer" };
const metadata = {
  setId: 1,
  artist: "Synthetic Artist",
  title: "Synthetic Song",
  mapper: "Synthetic Mapper",
  difficulty: "Synthetic Difficulty",
  stars: 4.5,
  bpm: 180,
  duration: 123,
  mode: "osu" as const,
  status: "ranked",
  ar: 9,
  od: 8,
  cs: 4,
  hp: 6,
};
const snapshot = (beatmapId: number) => ({
  beatmapId,
  metadata,
  fingerprint: "a".repeat(64),
  fetchedAt: new Date().toISOString(),
});
const add = (ids = [75]) => ({
  action: "add",
  rows: ids.map((beatmapId) => ({ beatmapId, fingerprint: "a".repeat(64) })),
});
describe.skipIf(!url)("private selection collaboration", () => {
  it("persists skillsets, serializes concurrent edits, and preserves edition boundaries", async () => {
    await selectionCommand(tester, slug, add());
    const candidate = (await selectionWorkspace(tester, slug)).candidates[0];
    expect(candidate.skillsetTags).toEqual([]);
    expect(candidate.skillsetVersion).toBe(1);
    const command = {
      action: "skillsets",
      candidateId: candidate.id,
      tags: ["tech", "jump"],
      expectedVersion: 1,
    };
    const results = await Promise.allSettled([
      selectionCommand(tester, slug, command),
      selectionCommand(pooler, slug, { ...command, tags: ["stream"] }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(
      (results.find((r) => r.status === "rejected") as PromiseRejectedResult)
        .reason,
    ).toMatchObject({ status: 409 });
    expect(
      (await selectionWorkspace(tester, slug)).candidates[0].skillsetVersion,
    ).toBe(2);
    const events = await db()
      .select()
      .from(mappoolEvents)
      .where(eq(mappoolEvents.action, "candidate_skillsets"));
    expect(events).toHaveLength(1);
    await expect(
      selectionCommand(developer, slug, { ...command, expectedVersion: 2 }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      selectionCommand(admin, "other-test-cup", {
        ...command,
        expectedVersion: 2,
      }),
    ).rejects.toMatchObject({ status: 404 });
    await selectionCommand(pooler, slug, {
      ...command,
      tags: [],
      expectedVersion: 2,
    });
    expect(
      (await selectionWorkspace(tester, slug)).candidates[0],
    ).toMatchObject({ skillsetTags: [], skillsetVersion: 3 });
  });
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    vi.mocked(fetchBeatmaps)
      .mockReset()
      .mockImplementation(
        async (ids) => new Map(ids.map((id) => [id, snapshot(id)])),
      );
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedEditions([edition, { ...edition, slug: "other-test-cup" }]);
    await db().insert(users).values([admin, pooler, tester, developer]);
    await db()
      .insert(staffRoles)
      .values([
        {
          userId: pooler.osuId,
          role: "mappooler",
          editionSlug: slug,
          grantedBy: admin.osuId,
        },
        {
          userId: tester.osuId,
          role: "tester",
          editionSlug: slug,
          grantedBy: admin.osuId,
        },
        { userId: developer.osuId, role: "developer", grantedBy: admin.osuId },
      ]);
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  it("finds exact and original BIDs only in other published historical pools, without provider calls or writes", async () => {
    const archive = {
      ...structuredClone(statisticsArchive),
      editionSlug: "history-public",
      pools: [
        {
          ...statisticsArchive.pools[0],
          maps: [
            {
              ...statisticsArchive.pools[0].maps[0],
              slot: "NM1",
              beatmapId: 75,
            },
            {
              ...statisticsArchive.pools[0].maps[0],
              slot: "HD1",
              beatmapId: null,
              originalId: 75,
            },
          ],
        },
      ],
    };
    await seedEditions([
      {
        ...edition,
        slug: "history-public",
        name: "Synthetic public archive",
        registration: null,
        status: "completed",
        season: "9",
        archive,
      },
      {
        ...edition,
        slug: "history-hidden",
        registration: null,
        published: false,
        status: "completed",
        archive: { ...archive, editionSlug: "history-hidden" },
      },
      ...["history-live", "history-completed", "history-unpublished"].map(
        (slug) => ({
          ...edition,
          slug,
          status: slug === "history-live" ? "live" : "completed",
          published: slug !== "history-unpublished",
        }),
      ),
    ]);
    for (const editionSlug of [
      "history-live",
      "history-completed",
      "history-unpublished",
    ]) {
      const [stage] = await db()
        .insert(tournamentStages)
        .values({ editionSlug, kind: "group" })
        .returning();
      const [round] = await db()
        .insert(tournamentRounds)
        .values({
          editionSlug,
          stageId: stage.id,
          name: "Synthetic round",
          position: 1,
        })
        .returning();
      const pools = await db()
        .insert(mappools)
        .values([
          {
            editionSlug,
            roundId: round.id,
            name: "Synthetic released pool",
            publishedAt: new Date(),
          },
          { editionSlug, roundId: round.id, name: "Synthetic draft pool" },
        ])
        .returning();
      await db()
        .insert(mappoolEntries)
        .values(
          pools.map((pool) => ({
            poolId: pool.id,
            category: "NM" as const,
            position: 1,
            beatmapId: 75,
            metadata,
          })),
        );
    }
    vi.mocked(fetchBeatmaps).mockClear();
    const lookup = (actor: User, beatmap: string) => {
      routeActor = actor;
      const url = new URL(
        origin + changeMappoolWorkbenchWrite.path.replace("{edition}", slug),
      );
      url.searchParams.set("beatmap", beatmap);
      return workbenchGet(new Request(url), {
        params: Promise.resolve({ edition: slug }),
      });
    };
    const direct = await lookup(
      tester,
      "https://osu.ppy.sh/beatmapsets/12#osu/75",
    );
    expect(direct.status).toBe(200);
    const directResult = await direct.json();
    expect(
      (await lookup(tester, "https://osu.ppy.sh/beatmapsets/12")).status,
    ).toBe(400);
    expect(
      (await lookup({ osuId: 123, username: "Unassigned" }, "75")).status,
    ).toBe(403);
    expect(await db().select().from(mappoolCandidates)).toEqual([]);
    expect(await db().select().from(mappoolEvents)).toEqual([]);
    expect(fetchBeatmaps).not.toHaveBeenCalled();

    await selectionCommand(tester, slug, add([75, 77]));
    const candidates = (await selectionWorkspace(tester, slug)).candidates;
    const candidate = candidates.find((c) => c.beatmapId === 75)!;
    vi.mocked(fetchBeatmaps).mockClear();
    const eventsBefore = await db().select().from(mappoolEvents);
    const result = await candidateHistory(tester, slug, candidate.id);
    expect(directResult).toEqual(result);
    expect(result.beatmapId).toBe(75);
    expect(result.matches).toHaveLength(3);
    expect(
      result.matches.map((m) => [m.editionSlug, m.slot, m.matchedBy]),
    ).toEqual([
      ["history-public", "NM1", "beatmap"],
      ["history-public", "HD1", "original"],
      ["history-completed", "NM1", "beatmap"],
    ]);
    expect(result.matches.every((m) => !m.poolName.includes("draft"))).toBe(
      true,
    );
    expect(
      (
        await candidateHistory(
          tester,
          slug,
          candidates.find((c) => c.beatmapId === 77)!.id,
        )
      ).matches,
    ).toEqual([]);
    expect(
      (await candidateHistory(developer, slug, candidate.id)).matches,
    ).toEqual(result.matches);
    await expect(
      candidateHistory(admin, "other-test-cup", candidate.id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(candidateHistory(tester, slug, "bad")).rejects.toMatchObject({
      status: 400,
    });
    await expect(
      candidateHistory(tester, slug, randomUUID()),
    ).rejects.toMatchObject({ status: 404 });
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.userId, tester.osuId));
    await expect(
      candidateHistory(tester, slug, candidate.id),
    ).rejects.toMatchObject({ status: 403 });
    expect(fetchBeatmaps).not.toHaveBeenCalled();
    expect(await db().select().from(mappoolEvents)).toEqual(eventsBefore);
  });
  it("previews row failures and existing duplicates, then lets Tester add valid candidates without touching official pools", async () => {
    await selectionCommand(pooler, slug, add());
    vi.mocked(fetchBeatmaps).mockResolvedValueOnce(
      new Map<number, ReturnType<typeof snapshot> | HttpError>([
        [99, new HttpError(404, "Beatmap not found.")],
        [100, snapshot(100)],
      ]),
    );
    const invalidate = vi.mocked(revalidatePath);
    invalidate.mockClear();
    const response = await post(tester, {
      action: "preview",
      text: "75\n99\nbad\n100\n100",
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    const preview = candidatePreviewResponse.parse(body);
    expect(preview).toEqual(body);
    expect(preview.rows.map((r) => r.status)).toEqual([
      "duplicate",
      "failed",
      "invalid",
      "ready",
      "duplicate",
    ]);
    expect(preview.rows[1].error).toBe("Beatmap not found.");
    expect(invalidate).not.toHaveBeenCalled();
    const added = await post(tester, add([100]));
    expect(added.status).toBe(200);
    expect(invalidate).toHaveBeenCalledExactlyOnceWith(
      `/admin/tournaments/${slug}/mappool-workbench`,
      undefined,
    );
    const receipt = await added.json();
    expect(selectionReceipt.parse(receipt)).toEqual(receipt);
    expect(receipt).toEqual({ added: 1, skipped: 0 });
    const saved = await selectionWorkspace(tester, slug);
    expect(
      saved.candidates.map((c) => c.beatmapId).sort((a, b) => a - b),
    ).toEqual([75, 100]);
    expect(saved.candidates.find((c) => c.beatmapId === 100)?.authorId).toBe(
      tester.osuId,
    );
    expect(await db().select().from(mappools)).toEqual([]);
    await expect(mappoolCommand(tester, slug, {})).rejects.toMatchObject({
      status: 403,
    });
  });

  it("removes a candidate and its round links while preserving the shared beatmap discussion", async () => {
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
    const [officialPool] = await db()
      .insert(mappools)
      .values({
        editionSlug: slug,
        roundId: round.id,
        name: "Synthetic pool",
      })
      .returning();
    const [entry] = await db()
      .insert(mappoolEntries)
      .values({
        poolId: officialPool.id,
        category: "NM",
        position: 1,
        beatmapId: 75,
        metadata,
      })
      .returning();
    await selectionCommand(tester, slug, {
      ...add([75, 77]),
      roundIds: [round.id],
    });
    await selectionCommand(pooler, slug, { ...add(), category: "HD" });
    const workspace = await selectionWorkspace(tester, slug);
    const candidate = workspace.candidates.find(
      (map) => map.beatmapId === 75 && map.category === "unassigned",
    )!;
    const otherCategory = workspace.candidates.find(
      (map) => map.category === "HD",
    )!;
    await selectionCommand(pooler, slug, {
      action: "comment",
      candidateId: candidate.id,
      requestId: randomUUID(),
      body: "Synthetic private feedback",
    });

    const deletion = {
      action: "delete",
      confirmed: true,
      candidateId: candidate.id,
      expectedCategory: candidate.category,
      expectedCommentCount: 1,
    };
    expect((await post(tester, { ...deletion, confirmed: false })).status).toBe(
      400,
    );
    expect(
      (
        await post(tester, {
          ...deletion,
          candidateId: otherCategory.id,
          expectedCategory: "HD",
          expectedCommentCount: 0,
        })
      ).status,
    ).toBe(403);
    expect((await post(developer, deletion)).status).toBe(403);
    expect(
      (await post(tester, { ...deletion, expectedCommentCount: 0 })).status,
    ).toBe(409);
    await expect(
      selectionCommand(admin, "other-test-cup", deletion),
    ).rejects.toMatchObject({ status: 404 });
    expect((await post(tester, deletion)).status).toBe(200);
    expect(await (await post(tester, deletion)).json()).toEqual({
      added: 0,
      skipped: 1,
    });
    const thread = await draftMapComments(tester, slug, entry.id, 75);
    expect(thread).toMatchObject([{ body: "Synthetic private feedback" }]);
    expect(await candidateComments(tester, slug, otherCategory.id)).toEqual(
      thread,
    );
    expect(await db().select().from(mappoolCandidateComments)).toMatchObject([
      { candidateId: null, beatmapId: 75 },
    ]);
    expect(
      await db()
        .select()
        .from(mappoolCandidateRounds)
        .where(eq(mappoolCandidateRounds.candidateId, candidate.id)),
    ).toEqual([]);
    expect(await db().select().from(mappoolEntries)).toMatchObject([
      { beatmapId: 75, poolId: officialPool.id },
    ]);
    const events = await db()
      .select()
      .from(mappoolEvents)
      .where(eq(mappoolEvents.action, "candidate_delete"));
    expect(events).toMatchObject([
      { actorId: tester.osuId, after: { id: candidate.id, deleted: true } },
    ]);
    expect(JSON.stringify(events)).not.toContain("Synthetic private feedback");

    const remaining = (await selectionWorkspace(pooler, slug)).candidates.find(
      (map) => map.beatmapId === 77,
    )!;
    expect(
      (
        await post(pooler, {
          ...deletion,
          candidateId: remaining.id,
          expectedCommentCount: 0,
        })
      ).status,
    ).toBe(200);
    expect(
      (await selectionWorkspace(pooler, slug)).candidates.map((map) => map.id),
    ).toEqual([otherCategory.id]);
  });
  it("serializes overlapping adds, retries without provider work and never overwrites saved metadata or audit", async () => {
    const result = await Promise.all([
      selectionCommand(pooler, slug, add([75, 76])),
      selectionCommand(tester, slug, add([76, 77])),
    ]);
    expect(result.reduce((sum, r) => sum + r.added, 0)).toBe(3);
    expect((await selectionWorkspace(pooler, slug)).candidates).toHaveLength(3);
    vi.mocked(fetchBeatmaps).mockClear();
    expect(await selectionCommand(tester, slug, add([75, 76, 77]))).toEqual({
      added: 0,
      skipped: 3,
    });
    expect(fetchBeatmaps).not.toHaveBeenCalled();
    expect(await db().select().from(mappoolEvents)).toHaveLength(3);
  });
  it("separates Mod candidates, deduplicates within a category and preserves comments when reclassifying", async () => {
    await selectionCommand(pooler, slug, add());
    await selectionCommand(tester, slug, { ...add(), category: "HD" });
    expect(
      (await previewCandidates(tester, slug, { text: "75", category: "HD" }))
        .rows[0].status,
    ).toBe("duplicate");
    expect(
      (await previewCandidates(tester, slug, { text: "75", category: "HR" }))
        .rows[0].status,
    ).toBe("ready");
    expect(
      await selectionCommand(pooler, slug, { ...add(), category: "HD" }),
    ).toEqual({ added: 0, skipped: 1 });
    const candidate = (await selectionWorkspace(tester, slug)).candidates.find(
      (c) => c.category === "unassigned",
    )!;
    await selectionCommand(tester, slug, {
      action: "comment",
      candidateId: candidate.id,
      requestId: randomUUID(),
      body: "Keep this discussion",
    });
    const change = {
      action: "classify",
      candidateId: candidate.id,
      expectedCategory: "unassigned",
      category: "HR",
    };
    await selectionCommand(pooler, slug, change);
    expect(await selectionCommand(pooler, slug, change)).toEqual({
      added: 0,
      skipped: 1,
    });
    await expect(
      selectionCommand(pooler, slug, { ...change, category: "DT" }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      selectionCommand(pooler, slug, {
        ...change,
        expectedCategory: "HR",
        category: "HD",
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      selectionCommand(pooler, "other-test-cup", {
        ...change,
        expectedCategory: "HR",
      }),
    ).rejects.toMatchObject({ status: 403 });
    expect((await candidateComments(tester, slug, candidate.id))[0].body).toBe(
      "Keep this discussion",
    );
    expect((await selectionWorkspace(tester, slug)).candidates).toHaveLength(2);
    expect(
      (await db().select().from(mappoolEvents)).filter(
        (e) => e.action === "candidate_classify",
      ),
    ).toHaveLength(1);
    await expect(
      selectionCommand(tester, slug, { ...add(), category: "XX" }),
    ).rejects.toMatchObject({ status: 400 });
  });
  it("rejects a batch whose previously known candidate moves during provider lookup without partial writes", async () => {
    await selectionCommand(pooler, slug, add());
    const candidate = (await selectionWorkspace(pooler, slug)).candidates[0];
    let release!: () => void;
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(fetchBeatmaps).mockImplementationOnce(async (ids) => {
      entered();
      await gate;
      return new Map(ids.map((id) => [id, snapshot(id)]));
    });
    const batch = selectionCommand(pooler, slug, add([75, 76]));
    const rejected = expect(batch).rejects.toMatchObject({ status: 409 });
    await started;
    await selectionCommand(tester, slug, {
      action: "classify",
      candidateId: candidate.id,
      expectedCategory: "unassigned",
      category: "HD",
    });
    release();
    await rejected;
    expect(
      (await selectionWorkspace(pooler, slug)).candidates.map((c) => [
        c.beatmapId,
        c.category,
      ]),
    ).toEqual([[75, "HD"]]);
  });
  it("keeps two authors' comments and safely replays a lost response without duplicating or replacing text", async () => {
    await selectionCommand(pooler, slug, add());
    const id = (await selectionWorkspace(tester, slug)).candidates[0].id;
    const c = {
      action: "comment",
      candidateId: id,
      requestId: randomUUID(),
      body: "Synthetic feedback <script>not executable</script>",
    };
    await Promise.all([
      selectionCommand(pooler, slug, c),
      selectionCommand(tester, slug, {
        ...c,
        requestId: randomUUID(),
        body: "Second opinion",
      }),
    ]);
    const replay = await post(pooler, c);
    expect(replay.status).toBe(200);
    expect(selectionReceipt.parse(await replay.json())).toEqual({
      added: 0,
      skipped: 1,
    });
    const comments = await candidateComments(tester, slug, id);
    expect(comments).toHaveLength(2);
    expect(new Set(comments.map((r) => r.authorId))).toEqual(
      new Set([pooler.osuId, tester.osuId]),
    );
    const conflict = await post(pooler, { ...c, body: "Changed retry" });
    expect(conflict.status).toBe(409);
    expect(
      (await selectionWorkspace(tester, slug)).candidates[0].commentCount,
    ).toBe(2);
  });
  it("rejects cross-edition resources, revoked roles, read channels and Developer writes before provider use", async () => {
    await selectionCommand(pooler, slug, add());
    const id = (await selectionWorkspace(tester, slug)).candidates[0].id;
    vi.mocked(fetchBeatmaps).mockClear();
    await expect(
      previewCandidates(tester, "other-test-cup", { text: "99" }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      candidateComments(admin, "other-test-cup", id),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      selectionCommand(admin, "other-test-cup", {
        action: "comment",
        candidateId: id,
        requestId: randomUUID(),
        body: "forged",
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      selectionCommand(developer, slug, add()),
    ).rejects.toMatchObject({ status: 403 });
    expect((await selectionWorkspace(developer, slug)).candidates).toHaveLength(
      1,
    );
    await expect(
      previewCandidates(developer, slug, { text: "99" }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      withReadChannel(() => previewCandidates(pooler, slug, { text: "99" })),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      withReadChannel(() => selectionCommand(admin, slug, add())),
    ).rejects.toMatchObject({ status: 403 });
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.userId, tester.osuId));
    await expect(candidateComments(tester, slug, id)).rejects.toMatchObject({
      status: 403,
    });
    await expect(selectionCommand(tester, slug, add())).rejects.toMatchObject({
      status: 403,
    });
    expect(fetchBeatmaps).not.toHaveBeenCalled();
  });
  it("persists multi-round intent, rejects cross-edition links, serializes changes and cleans deleted rounds", async () => {
    const makeRound = async (
      editionSlug: string,
      name: string,
      position: number,
    ) => {
      const data = await mappoolCommand(admin, editionSlug, {
        action: "round_create",
        stage: "group",
        name,
        position,
        confirmed: true,
      });
      return data.rounds.find((r) => r.name === name)!;
    };
    const one = await makeRound(slug, "Round One", 1),
      two = await makeRound(slug, "Round Two", 2),
      foreign = await makeRound("other-test-cup", "Foreign Round", 1);
    await selectionCommand(tester, slug, {
      ...add([75, 76]),
      roundIds: [one.id, two.id],
    });
    let workspace = await selectionWorkspace(tester, slug);
    expect(workspace.rounds.map((r) => r.id)).toEqual([one.id, two.id]);
    expect(workspace.candidates.map((c) => c.roundIds)).toEqual([
      [one.id, two.id].sort(),
      [one.id, two.id].sort(),
    ]);
    const candidate = workspace.candidates[0];
    for (const actor of [tester, pooler])
      await selectionCommand(actor, slug, {
        action: "comment",
        candidateId: candidate.id,
        requestId: randomUUID(),
        body: "Retained discussion",
      });
    expect(
      (await selectionWorkspace(tester, slug)).candidates[0].commentCount,
    ).toBe(2);
    const assign = {
      action: "assign_rounds",
      candidateId: candidate.id,
      roundIds: [one.id],
      expectedRoundIds: [one.id, two.id],
    };
    await selectionCommand(tester, slug, assign);
    await expect(selectionCommand(tester, slug, assign)).rejects.toMatchObject({
      status: 409,
    });
    await selectionCommand(tester, slug, {
      ...add([75, 76]),
      roundIds: [two.id],
    });
    expect(
      (await selectionWorkspace(tester, slug)).candidates[0].roundIds,
    ).toEqual([one.id]);
    for (const roundIds of [[foreign.id], [one.id, one.id]]) {
      await expect(
        selectionCommand(tester, slug, {
          ...assign,
          roundIds,
          expectedRoundIds: [one.id],
        }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        selectionCommand(tester, slug, { ...add([77]), roundIds }),
      ).rejects.toMatchObject({ status: 400 });
    }
    await expect(
      db().insert(mappoolCandidateRounds).values({
        candidateId: candidate.id,
        roundId: foreign.id,
        editionSlug: slug,
      }),
    ).rejects.toThrow();
    await selectionCommand(tester, slug, {
      ...assign,
      roundIds: [],
      expectedRoundIds: [one.id],
    });
    const race = await Promise.allSettled(
      [one, two].map((round) =>
        selectionCommand(tester, slug, {
          ...assign,
          roundIds: [round.id],
          expectedRoundIds: [],
        }),
      ),
    );
    expect(race.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(race.find((r) => r.status === "rejected")).toMatchObject({
      reason: { status: 409 },
    });
    workspace = await selectionWorkspace(tester, slug);
    const selected = workspace.candidates[0].roundIds[0];
    const round = selected === one.id ? one : two;
    await expect(
      withReadChannel(() =>
        selectionCommand(tester, slug, {
          ...assign,
          roundIds: [],
          expectedRoundIds: [selected],
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      selectionCommand(developer, slug, {
        ...assign,
        roundIds: [],
        expectedRoundIds: [selected],
      }),
    ).rejects.toMatchObject({ status: 403 });
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.userId, tester.osuId));
    await expect(
      selectionCommand(tester, slug, {
        ...assign,
        roundIds: [],
        expectedRoundIds: [selected],
      }),
    ).rejects.toMatchObject({ status: 403 });
    await mappoolCommand(admin, slug, {
      action: "round_delete",
      roundId: round.id,
      expectedVersion: round.version,
      confirmed: true,
    });
    workspace = await selectionWorkspace(pooler, slug);
    expect(workspace.candidates[0].roundIds).toEqual([]);
    expect(workspace.candidates[0].commentCount).toBe(2);
    expect(await db().select().from(mappools)).toHaveLength(0);
    expect(
      workspace.candidates.map((c) => c.beatmapId).sort((a, b) => a - b),
    ).toEqual([75, 76]);
    expect(
      (await db().select().from(mappoolEvents)).some(
        (e) => e.action === "candidate_assign_rounds",
      ),
    ).toBe(true);
  });
  it("rolls back candidate-round additions and assignment changes when audit fails", async () => {
    const data = await mappoolCommand(admin, slug, {
      action: "round_create",
      stage: "group",
      name: "Planning",
      position: 1,
      confirmed: true,
    });
    const roundId = data.rounds[0].id;
    await selectionCommand(tester, slug, add());
    const candidate = (await selectionWorkspace(tester, slug)).candidates[0];
    await db().execute(
      sql`CREATE FUNCTION oclr_test_round_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END $$`,
    );
    try {
      await db().execute(
        sql`CREATE TRIGGER oclr_test_round_audit BEFORE INSERT ON mappool_events FOR EACH ROW EXECUTE FUNCTION oclr_test_round_audit()`,
      );
      await expect(
        selectionCommand(tester, slug, { ...add([76]), roundIds: [roundId] }),
      ).rejects.toThrow();
      await expect(
        selectionCommand(tester, slug, {
          action: "assign_rounds",
          candidateId: candidate.id,
          roundIds: [roundId],
          expectedRoundIds: [],
        }),
      ).rejects.toThrow();
      expect((await selectionWorkspace(tester, slug)).candidates).toHaveLength(
        1,
      );
      expect(await db().select().from(mappoolCandidateRounds)).toHaveLength(0);
    } finally {
      await db().execute(
        sql`DROP TRIGGER IF EXISTS oclr_test_round_audit ON mappool_events`,
      );
      await db().execute(sql`DROP FUNCTION IF EXISTS oclr_test_round_audit()`);
    }
  });
  it("lets only the author edit/delete current versions and never resurrects deleted comment requests", async () => {
    await selectionCommand(pooler, slug, add([75, 76]));
    const [candidate, other] = (await selectionWorkspace(tester, slug))
      .candidates;
    const post = {
      action: "comment",
      candidateId: candidate.id,
      requestId: randomUUID(),
      body: "Original feedback",
    };
    await selectionCommand(tester, slug, post);
    const [original] = await candidateComments(tester, slug, candidate.id);
    // Existing comments predate immutable retry hashes; the first edit backfills
    // audit metadata while preserving the original creation-request identity.
    await db()
      .update(mappoolEvents)
      .set({ after: { candidateId: candidate.id, commentId: original.id } })
      .where(eq(mappoolEvents.action, "candidate_comment"));
    const edit = {
      action: "comment_edit",
      candidateId: candidate.id,
      commentId: original.id,
      version: original.version,
      body: "Revised feedback",
    };
    for (const actor of [pooler, admin]) {
      await expect(selectionCommand(actor, slug, edit)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        selectionCommand(actor, slug, {
          action: "comment_delete",
          candidateId: candidate.id,
          commentId: original.id,
          version: original.version,
        }),
      ).rejects.toMatchObject({ status: 404 });
    }
    await expect(
      selectionCommand(tester, slug, { ...edit, candidateId: other.id }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      selectionCommand(admin, "other-test-cup", edit),
    ).rejects.toMatchObject({ status: 404 });
    for (const body of [" ", "x".repeat(2001)])
      await expect(
        selectionCommand(tester, slug, { ...edit, body }),
      ).rejects.toMatchObject({ status: 400 });
    await selectionCommand(tester, slug, edit);
    const [saved] = await candidateComments(tester, slug, candidate.id);
    expect(saved.body).toBe("Revised feedback");
    expect(saved.authorId).toBe(original.authorId);
    expect(saved.createdAt).toEqual(original.createdAt);
    expect(saved.version).not.toBe(original.version);
    await expect(selectionCommand(tester, slug, edit)).rejects.toMatchObject({
      status: 409,
    });
    await expect(
      selectionCommand(tester, slug, {
        action: "comment_delete",
        candidateId: candidate.id,
        commentId: saved.id,
        version: original.version,
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await selectionCommand(tester, slug, post)).toEqual({
      added: 0,
      skipped: 1,
    });
    expect((await candidateComments(tester, slug, candidate.id))[0].body).toBe(
      "Revised feedback",
    );
    await expect(
      selectionCommand(tester, slug, { ...post, body: "Revised feedback" }),
    ).rejects.toMatchObject({ status: 409 });
    await selectionCommand(tester, slug, {
      action: "comment_delete",
      candidateId: candidate.id,
      commentId: saved.id,
      version: saved.version,
    });
    expect(await candidateComments(tester, slug, candidate.id)).toEqual([]);
    expect(
      (await selectionWorkspace(tester, slug)).candidates.find(
        (c) => c.id === candidate.id,
      )?.commentCount,
    ).toBe(0);
    await expect(selectionCommand(tester, slug, post)).rejects.toMatchObject({
      status: 409,
    });
    expect(await candidateComments(tester, slug, candidate.id)).toEqual([]);
    const events = await db().select().from(mappoolEvents);
    expect(
      events.filter((e) => e.action === "candidate_comment_edit"),
    ).toHaveLength(1);
    expect(
      events.filter((e) => e.action === "candidate_comment_delete"),
    ).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain("Revised feedback");
  });
  it("serializes competing edits and rechecks live grants and read-only channels", async () => {
    await selectionCommand(pooler, slug, add());
    const { id } = (await selectionWorkspace(tester, slug)).candidates[0];
    await selectionCommand(tester, slug, {
      action: "comment",
      candidateId: id,
      requestId: randomUUID(),
      body: "Original",
    });
    const [comment] = await candidateComments(tester, slug, id);
    const edit = {
      action: "comment_edit",
      candidateId: id,
      commentId: comment.id,
      version: comment.version,
      body: "First",
    };
    const results = await Promise.allSettled([
      selectionCommand(tester, slug, edit),
      selectionCommand(tester, slug, { ...edit, body: "Second" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { status: 409 },
    });
    const [latest] = await candidateComments(tester, slug, id);
    expect(["First", "Second"]).toContain(latest.body);
    await expect(
      withReadChannel(() =>
        selectionCommand(tester, slug, { ...edit, version: latest.version }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.userId, tester.osuId));
    await expect(
      selectionCommand(tester, slug, { ...edit, version: latest.version }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      selectionCommand(tester, slug, {
        action: "comment_delete",
        candidateId: id,
        commentId: latest.id,
        version: latest.version,
      }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("rolls back comment edits and deletes when their audit insert fails", async () => {
    await selectionCommand(pooler, slug, add());
    const { id } = (await selectionWorkspace(tester, slug)).candidates[0];
    await selectionCommand(tester, slug, {
      action: "comment",
      candidateId: id,
      requestId: randomUUID(),
      body: "Retained feedback",
    });
    const [comment] = await candidateComments(tester, slug, id);
    await db().execute(
      sql`CREATE FUNCTION oclr_test_comment_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END $$`,
    );
    try {
      await db().execute(
        sql`CREATE TRIGGER oclr_test_comment_audit BEFORE INSERT ON mappool_events FOR EACH ROW EXECUTE FUNCTION oclr_test_comment_audit()`,
      );
      for (const action of ["comment_edit", "comment_delete"]) {
        await expect(
          selectionCommand(tester, slug, {
            action,
            candidateId: id,
            commentId: comment.id,
            version: comment.version,
            ...(action === "comment_edit" ? { body: "Discarded" } : {}),
          }),
        ).rejects.toThrow();
        expect(await candidateComments(tester, slug, id)).toEqual([comment]);
      }
    } finally {
      await db().execute(
        sql`DROP TRIGGER IF EXISTS oclr_test_comment_audit ON mappool_events`,
      );
      await db().execute(
        sql`DROP FUNCTION IF EXISTS oclr_test_comment_audit()`,
      );
    }
  });
  it("rolls back whole batches on stale metadata, lookup or audit failure", async () => {
    await expect(
      selectionCommand(pooler, slug, {
        action: "add",
        rows: [{ beatmapId: 75, fingerprint: "b".repeat(64) }],
      }),
    ).rejects.toMatchObject({ status: 409 });
    vi.mocked(fetchBeatmaps).mockResolvedValueOnce(
      new Map<number, ReturnType<typeof snapshot> | HttpError>([
        [75, snapshot(75)],
        [76, new HttpError(429, "Wait")],
      ]),
    );
    await expect(
      selectionCommand(pooler, slug, add([75, 76])),
    ).rejects.toMatchObject({ status: 429 });
    await db().execute(
      sql`CREATE FUNCTION oclr_test_candidate_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END $$`,
    );
    try {
      await db().execute(
        sql`CREATE TRIGGER oclr_test_candidate_audit BEFORE INSERT ON mappool_events FOR EACH ROW EXECUTE FUNCTION oclr_test_candidate_audit()`,
      );
      await expect(
        selectionCommand(pooler, slug, add([75, 76])),
      ).rejects.toThrow();
      expect(await db().select().from(mappoolCandidates)).toHaveLength(0);
      expect(await db().select().from(mappoolEvents)).toHaveLength(0);
    } finally {
      await db().execute(
        sql`DROP TRIGGER IF EXISTS oclr_test_candidate_audit ON mappool_events`,
      );
      await db().execute(
        sql`DROP FUNCTION IF EXISTS oclr_test_candidate_audit()`,
      );
    }
  });
  it("keeps archived workspaces read-only and enforces bounded candidate/comment capacity", async () => {
    await seedEditions([
      {
        ...edition,
        slug: "archive-test-cup",
        status: "completed",
        registration: null,
        archive: { ...statisticsArchive, editionSlug: "archive-test-cup" },
      },
    ]);
    expect((await selectionWorkspace(admin, "archive-test-cup")).archived).toBe(
      true,
    );
    await expect(
      previewCandidates(admin, "archive-test-cup", { text: "75" }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      selectionCommand(admin, "archive-test-cup", add()),
    ).rejects.toMatchObject({ status: 409 });
    await db()
      .insert(mappoolCandidates)
      .values(
        Array.from({ length: 500 }, (_, i) => ({
          editionSlug: slug,
          beatmapId: i + 1000,
          metadata,
          metadataFetchedAt: new Date(),
          authorId: pooler.osuId,
          authorName: pooler.username,
        })),
      );
    await expect(selectionCommand(tester, slug, add())).rejects.toMatchObject({
      status: 409,
    });
    const [candidate] = await db().select().from(mappoolCandidates).limit(1);
    await db()
      .insert(mappoolCandidateComments)
      .values(
        Array.from({ length: 200 }, () => ({
          candidateId: candidate.id,
          editionSlug: slug,
          beatmapId: candidate.beatmapId,
          requestId: randomUUID(),
          body: "Synthetic existing comment",
          authorId: pooler.osuId,
          authorName: pooler.username,
        })),
      );
    await expect(
      selectionCommand(tester, slug, {
        action: "comment",
        candidateId: candidate.id,
        requestId: randomUUID(),
        body: "Over capacity",
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await candidateComments(tester, slug, candidate.id)).toHaveLength(
      200,
    );
    expect(
      await db().select().from(editionState).where(eq(editionState.slug, slug)),
    ).toHaveLength(1);
  });
  it("keeps private comments shared across publication and checks edition, slot and author permissions", async () => {
    const [stage] = await db()
      .insert(tournamentStages)
      .values({ editionSlug: slug, kind: "knockout" })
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
    const [pool] = await db()
      .insert(mappools)
      .values({ editionSlug: slug, roundId: round.id, name: "Draft pool" })
      .returning();
    const [entry] = await db()
      .insert(mappoolEntries)
      .values({
        poolId: pool.id,
        beatmapId: 75,
        category: "NM",
        position: 1,
        metadata,
      })
      .returning();
    const postComment = {
      action: "comment",
      requestId: randomUUID(),
      body: "Draft feedback",
    };
    expect(await draftMapComments(tester, slug, entry.id, 75)).toEqual([]);
    await expect(
      changeDraftMapComments(developer, slug, entry.id, 75, postComment),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      changeDraftMapComments(tester, slug, entry.id, 76, postComment),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      draftMapComments(admin, "other-test-cup", entry.id, 75),
    ).rejects.toMatchObject({ status: 404 });
    routeActor = tester;
    const entryUrl = `${origin}/api/admin/tournaments/${slug}/mappools/entries/${entry.id}/beatmaps/75/comments`;
    const context = {
      params: Promise.resolve({
        edition: slug,
        entryId: entry.id,
        beatmapId: "75",
      }),
    };
    const submit = (requestOrigin: string) =>
      draftDiscussionPost(
        new Request(entryUrl, {
          method: "POST",
          headers: {
            origin: requestOrigin,
            "content-type": "application/json",
          },
          body: JSON.stringify(postComment),
        }),
        context,
      );
    expect((await submit("https://wrong.example")).status).toBe(403);
    const created = await submit(origin);
    expect(created.status).toBe(200);
    expect(await created.json()).toMatchObject({ added: 1 });
    await selectionCommand(tester, slug, add());
    const [candidate] = (await selectionWorkspace(tester, slug)).candidates;
    expect(candidate.commentCount).toBe(1);
    expect(
      await selectionCommand(tester, slug, {
        ...postComment,
        candidateId: candidate.id,
      }),
    ).toMatchObject({ added: 0, skipped: 1 });
    const [comment] = await candidateComments(tester, slug, candidate.id);
    const edit = {
      action: "comment_edit",
      commentId: comment.id,
      version: comment.version,
      body: "Edited from the pool",
    };
    await expect(
      changeDraftMapComments(pooler, slug, entry.id, 75, edit),
    ).rejects.toMatchObject({ status: 404 });
    await changeDraftMapComments(tester, slug, entry.id, 75, edit);
    await expect(
      changeDraftMapComments(tester, slug, entry.id, 75, edit),
    ).rejects.toMatchObject({ status: 409 });
    await db()
      .update(mappools)
      .set({ publishedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    const publishedThread = await draftDiscussionGet(
      new Request(entryUrl),
      context,
    );
    expect(publishedThread.status).toBe(200);
    expect(await publishedThread.json()).toMatchObject([{ body: edit.body }]);
    await expect(
      changeDraftMapComments(developer, slug, entry.id, 75, postComment),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      await changeDraftMapComments(tester, slug, entry.id, 75, postComment),
    ).toMatchObject({ added: 0, skipped: 1 });
    const publishedReply = {
      ...postComment,
      requestId: randomUUID(),
      body: "Feedback after publication",
    };
    expect(
      await changeDraftMapComments(tester, slug, entry.id, 75, publishedReply),
    ).toMatchObject({ added: 1 });
    expect(await candidateComments(tester, slug, candidate.id)).toMatchObject([
      { body: edit.body },
      { body: publishedReply.body },
    ]);
  });
  it("validates comment bodies and candidate IDs without creating records", async () => {
    await selectionCommand(pooler, slug, add());
    const id = (await selectionWorkspace(tester, slug)).candidates[0].id;
    for (const body of [" ", "x".repeat(2001)])
      await expect(
        selectionCommand(tester, slug, {
          action: "comment",
          candidateId: id,
          requestId: randomUUID(),
          body,
        }),
      ).rejects.toMatchObject({ status: 400 });
    await expect(
      candidateComments(tester, slug, "invalid"),
    ).rejects.toMatchObject({ status: 400 });
    expect(await db().select().from(mappoolCandidateComments)).toHaveLength(0);
  });

  it("isolates Slot comments by edition, pool and slot across beatmap replacement and shared maps", async () => {
    const [stage] = await db()
      .insert(tournamentStages)
      .values({ editionSlug: slug, kind: "group" })
      .returning();
    const [round] = await db()
      .insert(tournamentRounds)
      .values({
        editionSlug: slug,
        stageId: stage.id,
        name: "Group Stage",
        position: 1,
      })
      .returning();
    const [poolA, poolB] = await db()
      .insert(mappools)
      .values([
        { editionSlug: slug, roundId: round.id, name: "Group Stage Pool" },
        { editionSlug: slug, roundId: round.id, name: "Group Stage Alt Pool" },
      ])
      .returning();
    const [entryANm1, entryAFm1, entryBNm1] = await db()
      .insert(mappoolEntries)
      .values([
        {
          poolId: poolA.id,
          beatmapId: 75,
          category: "NM",
          position: 1,
          metadata,
        },
        {
          poolId: poolA.id,
          beatmapId: 75,
          category: "FM",
          position: 1,
          metadata,
        },
        {
          poolId: poolB.id,
          beatmapId: 75,
          category: "NM",
          position: 1,
          metadata,
        },
      ])
      .returning();

    // Permissions & route checks
    const slotReqId = randomUUID();
    const postSlot = {
      action: "comment",
      requestId: slotReqId,
      body: "Group Stage NM1 target 5.7 stars",
    };
    expect(
      await readSlotCommentsService(tester, slug, poolA.id, "NM", 1),
    ).toEqual([]);
    expect(
      await readSlotCommentsService(developer, slug, poolA.id, "NM", 1),
    ).toEqual([]);
    await expect(
      changeMappoolSlotComments(developer, slug, poolA.id, "NM", 1, postSlot),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      changeMappoolSlotComments(
        tester,
        "other-test-cup",
        poolA.id,
        "NM",
        1,
        postSlot,
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      readSlotCommentsService(admin, "other-test-cup", poolA.id, "NM", 1),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      readSlotCommentsService(tester, slug, poolA.id, "NM", 9),
    ).rejects.toMatchObject({ status: 404 });

    routeActor = pooler;
    const slotUrl = `${origin}/api/admin/tournaments/${slug}/mappools/pools/${poolA.id}/slots/NM/1/comments`;
    const slotContext = {
      params: Promise.resolve({
        edition: slug,
        poolId: poolA.id,
        category: "NM",
        position: "1",
      }),
    };
    const badOrigin = await slotDiscussionPost(
      new Request(slotUrl, {
        method: "POST",
        headers: {
          origin: "https://wrong.example",
          "content-type": "application/json",
        },
        body: JSON.stringify(postSlot),
      }),
      slotContext,
    );
    expect(badOrigin.status).toBe(403);

    const createdSlot = await slotDiscussionPost(
      new Request(slotUrl, {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(postSlot),
      }),
      slotContext,
    );
    expect(createdSlot.status).toBe(200);
    expect(await createdSlot.json()).toEqual({ added: 1, skipped: 0 });
    // Idempotent retry & conflicting body on same requestId
    expect(
      await changeMappoolSlotComments(pooler, slug, poolA.id, "NM", 1, postSlot),
    ).toEqual({ added: 0, skipped: 1 });
    await expect(
      changeMappoolSlotComments(pooler, slug, poolA.id, "NM", 1, {
        ...postSlot,
        body: "Different text with reused requestId",
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Separate Slot comments for FM1 in Pool A and NM1 in Pool B, same BID 75
    await changeMappoolSlotComments(tester, slug, poolA.id, "FM", 1, {
      action: "comment",
      requestId: randomUUID(),
      body: "Pool A FM1 should allow comfortable HR",
    });
    await changeMappoolSlotComments(tester, slug, poolB.id, "NM", 1, {
      action: "comment",
      requestId: randomUUID(),
      body: "Pool B NM1 alternative slot note",
    });
    // Shared Map comment on BID 75
    await changeDraftMapComments(tester, slug, entryANm1.id, 75, {
      action: "comment",
      requestId: randomUUID(),
      body: "Shared beatmap 75 feedback",
    });

    // Verify independent Slot comments and shared Map comments across slots
    expect(
      await readSlotCommentsService(tester, slug, poolA.id, "NM", 1),
    ).toMatchObject([{ body: postSlot.body }]);
    expect(
      await readSlotCommentsService(tester, slug, poolA.id, "FM", 1),
    ).toMatchObject([{ body: "Pool A FM1 should allow comfortable HR" }]);
    expect(
      await readSlotCommentsService(tester, slug, poolB.id, "NM", 1),
    ).toMatchObject([{ body: "Pool B NM1 alternative slot note" }]);
    const counts = await mappoolSlotCommentCounts(slug, [poolA.id, poolB.id]);
    expect(counts).toEqual({
      [slotDiscussionKey(poolA.id, "NM", 1)]: 1,
      [slotDiscussionKey(poolA.id, "FM", 1)]: 1,
      [slotDiscussionKey(poolB.id, "NM", 1)]: 1,
    });
    const recent = await mappoolSlotRecentComments(slug, [poolA.id, poolB.id]);
    expect(recent[slotDiscussionKey(poolA.id, "NM", 1)]).toMatchObject([
      { body: postSlot.body },
    ]);
    expect(await draftMapComments(tester, slug, entryANm1.id, 75)).toMatchObject(
      [{ body: "Shared beatmap 75 feedback" }],
    );
    expect(await draftMapComments(tester, slug, entryAFm1.id, 75)).toMatchObject(
      [{ body: "Shared beatmap 75 feedback" }],
    );
    expect(await draftMapComments(tester, slug, entryBNm1.id, 75)).toMatchObject(
      [{ body: "Shared beatmap 75 feedback" }],
    );

    // Replace NM1 beatmap in-place (75 -> 76): Slot comments stay on Pool A NM1, Map comments switch to 76
    await db()
      .update(mappoolEntries)
      .set({ beatmapId: 76 })
      .where(eq(mappoolEntries.id, entryANm1.id));
    await changeDraftMapComments(tester, slug, entryANm1.id, 76, {
      action: "comment",
      requestId: randomUUID(),
      body: "New beatmap 76 feedback",
    });
    expect(
      await readSlotCommentsService(tester, slug, poolA.id, "NM", 1),
    ).toMatchObject([{ body: postSlot.body }]);
    expect(await draftMapComments(tester, slug, entryANm1.id, 76)).toMatchObject(
      [{ body: "New beatmap 76 feedback" }],
    );

    // Remove and re-add NM1 with beatmap 77: Slot comments still remain attached to Pool A NM1
    await db()
      .delete(mappoolEntries)
      .where(eq(mappoolEntries.id, entryANm1.id));
    const [readdedNm1] = await db()
      .insert(mappoolEntries)
      .values({
        poolId: poolA.id,
        beatmapId: 77,
        category: "NM",
        position: 1,
        metadata,
      })
      .returning();
    expect(
      await readSlotCommentsService(tester, slug, poolA.id, "NM", 1),
    ).toMatchObject([{ body: postSlot.body }]);
    expect(await draftMapComments(tester, slug, readdedNm1.id, 77)).toEqual([]);

    // Author-only edit/delete, version check, replay prevention after delete, and audit without body leak
    const [nm1Comment] = await readSlotCommentsService(
      pooler,
      slug,
      poolA.id,
      "NM",
      1,
    );
    const editSlot = {
      action: "comment_edit",
      commentId: nm1Comment.id,
      version: nm1Comment.version,
      body: "Updated NM1 slot note",
    };
    await expect(
      changeMappoolSlotComments(tester, slug, poolA.id, "NM", 1, editSlot),
    ).rejects.toMatchObject({ status: 404 });
    await changeMappoolSlotComments(pooler, slug, poolA.id, "NM", 1, editSlot);
    await expect(
      changeMappoolSlotComments(pooler, slug, poolA.id, "NM", 1, editSlot),
    ).rejects.toMatchObject({ status: 409 });
    const [editedComment] = await readSlotCommentsService(
      pooler,
      slug,
      poolA.id,
      "NM",
      1,
    );
    expect(editedComment.body).toBe("Updated NM1 slot note");

    await changeMappoolSlotComments(pooler, slug, poolA.id, "NM", 1, {
      action: "comment_delete",
      commentId: editedComment.id,
      version: editedComment.version,
    });
    expect(
      await readSlotCommentsService(pooler, slug, poolA.id, "NM", 1),
    ).toEqual([]);
    await expect(
      changeMappoolSlotComments(pooler, slug, poolA.id, "NM", 1, postSlot),
    ).rejects.toMatchObject({ status: 409 });

    const slotEvents = await db()
      .select()
      .from(mappoolEvents)
      .where(eq(mappoolEvents.poolId, poolA.id));
    expect(slotEvents.map((e) => e.action)).toEqual([
      "slot_comment",
      "slot_comment",
      "slot_comment_edit",
      "slot_comment_delete",
    ]);
    expect(JSON.stringify(slotEvents)).not.toContain("Updated NM1 slot note");
    expect(
      await db()
        .select()
        .from(mappoolSlotComments)
        .where(eq(mappoolSlotComments.poolId, poolA.id)),
    ).toHaveLength(1);

    // Route GET returns Pool A FM1 comments
    routeActor = developer;
    const getRes = await slotDiscussionGet(
      new Request(
        `${origin}/api/admin/tournaments/${slug}/mappools/pools/${poolA.id}/slots/FM/1/comments`,
      ),
      {
        params: Promise.resolve({
          edition: slug,
          poolId: poolA.id,
          category: "FM",
          position: "1",
        }),
      },
    );
    expect(getRes.status).toBe(200);
    expect(await getRes.json()).toMatchObject([
      { body: "Pool A FM1 should allow comfortable HR" },
    ]);
  });

  it("promotes a specific slot backup and retains the former official map in the same transaction", async () => {
    vi.mocked(fetchBeatmap).mockImplementation(async (id) => snapshot(id));
    const [stage] = await db()
      .insert(tournamentStages)
      .values({ editionSlug: slug, kind: "group" })
      .returning();
    const [round] = await db()
      .insert(tournamentRounds)
      .values({ editionSlug: slug, stageId: stage.id, name: "Final", position: 1 })
      .returning();
    const [pool] = await db()
      .insert(mappools)
      .values({
        editionSlug: slug,
        roundId: round.id,
        name: "Swap Pool",
        plannedSlotCounts: { NM: 2 },
      })
      .returning();
    const formerMetadata = { ...metadata, title: "Former Official Map" };
    const metadataFetchedAt = new Date("2026-11-25T02:00:00Z");
    const [official] = await db()
      .insert(mappoolEntries)
      .values({
        poolId: pool.id,
        category: "NM",
        position: 1,
        beatmapId: 75,
        metadata: formerMetadata,
        metadataFetchedAt,
      })
      .returning();

    const backupList = await changeMappoolSlotBackups(pooler, slug, pool.id, "NM", 1, {
      action: "add_batch",
      beatmaps: ["76", "77"],
    });
    const backup = backupList.backups.find(({ beatmapId }) => beatmapId === 76)!;
    const other = backupList.backups.find(({ beatmapId }) => beatmapId === 77)!;
    const command = {
      action: "entry_save",
      confirmed: true,
      poolId: pool.id,
      entryId: official.id,
      expectedVersion: pool.version,
      category: "NM",
      position: 1,
      beatmap: "76",
      promoteBackupId: backup.id,
    };
    await expect(
      mappoolCommand(pooler, slug, { ...command, promoteBackupId: other.id }),
    ).rejects.toMatchObject({ status: 409 });
    expect(await readSlotBackupsService(tester, slug, pool.id, "NM", 1)).toEqual(
      backupList.backups,
    );

    const attempts = await Promise.allSettled([
      mappoolCommand(pooler, slug, command),
      mappoolCommand(pooler, slug, command),
    ]);
    const completed = attempts.find(
      (attempt) => attempt.status === "fulfilled",
    )?.value;
    expect(completed?.entries).toMatchObject([{ id: official.id, beatmapId: 76 }]);
    expect(
      attempts.find((attempt) => attempt.status === "rejected")?.reason,
    ).toMatchObject({ status: 409 });
    const backups = await readSlotBackupsService(tester, slug, pool.id, "NM", 1);
    expect(backups.map(({ beatmapId }) => beatmapId)).toEqual([75, 77]);
    expect(backups[0]).toMatchObject({
      metadata: formerMetadata,
      metadataFetchedAt,
      addedById: pooler.osuId,
    });
    expect(backups[1]).toEqual(other);

    const empty = await changeMappoolSlotBackups(pooler, slug, pool.id, "NM", 2, {
      action: "add",
      beatmap: "78",
    });
    const filled = await mappoolCommand(pooler, slug, {
      ...command,
      expectedVersion: pool.version + 1,
      entryId: null,
      position: 2,
      beatmap: "78",
      promoteBackupId: empty.backups[0].id,
    });
    expect(filled.entries.map(({ beatmapId }) => beatmapId)).toEqual([76, 78]);
    expect(await readSlotBackupsService(tester, slug, pool.id, "NM", 2)).toEqual([]);
    expect(await readSlotBackupsService(tester, slug, pool.id, "NM", 1)).toEqual(backups);
  });

  it("supports per-pool planned slot counts, empty-slot comments, and isolated slot backups (#2163, #2164)", async () => {
    const [stage] = await db()
      .insert(tournamentStages)
      .values({ editionSlug: slug, kind: "group" })
      .returning();
    const [round] = await db()
      .insert(tournamentRounds)
      .values({ editionSlug: slug, stageId: stage.id, name: "Group", position: 1 })
      .returning();
    const [pool] = await db()
      .insert(mappools)
      .values({ editionSlug: slug, roundId: round.id, name: "Planned Pool" })
      .returning();

    // #2163: save per-pool mod slot counts and verify persistence in staff workspace
    const afterPlan = await mappoolCommand(pooler, slug, {
      action: "pool_slot_counts",
      poolId: pool.id,
      expectedVersion: pool.version,
      plannedSlotCounts: { NM: 6, HD: 0, TB: 1 },
      confirmed: true,
    });
    const plannedPool = afterPlan.pools.find((p) => p.id === pool.id)!;
    expect(plannedPool.plannedSlotCounts).toEqual({ NM: 6, TB: 1 });
    expect(afterPlan.entries).toHaveLength(0);

    // #2163: allow Slot comments on planned empty slots (NM2, TB1) and reject out-of-range slots (NM7)
    await expect(
      changeMappoolSlotComments(tester, slug, pool.id, "NM", 7, {
        action: "comment",
        requestId: randomUUID(),
        body: "Out of planned range",
      }),
    ).rejects.toMatchObject({ status: 404 });

    await changeMappoolSlotComments(tester, slug, pool.id, "NM", 2, {
      action: "comment",
      requestId: randomUUID(),
      body: "Planned empty NM2 note mentioning #76",
    });
    expect(
      await readSlotCommentsService(tester, slug, pool.id, "NM", 2),
    ).toMatchObject([{ body: "Planned empty NM2 note mentioning #76" }]);

    // #2164: enforce manage_mappools write permission on slot backups (tester/developer read-only)
    await expect(
      changeMappoolSlotBackups(tester, slug, pool.id, "NM", 2, {
        action: "add",
        beatmap: "76",
      }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      changeMappoolSlotBackups(developer, slug, pool.id, "NM", 2, {
        action: "add",
        beatmap: "76",
      }),
    ).rejects.toMatchObject({ status: 403 });

    // #2164: pooler adds backup to planned empty slot NM2, rejects duplicates, keeps official entries untouched
    const addEmptyResult = await changeMappoolSlotBackups(
      pooler,
      slug,
      pool.id,
      "NM",
      2,
      { action: "add", beatmap: "#76" },
    );
    expect(addEmptyResult.added).toBe(1);
    expect(addEmptyResult.backups).toMatchObject([{ beatmapId: 76 }]);
    expect(
      await db()
        .select()
        .from(mappoolEntries)
        .where(eq(mappoolEntries.poolId, pool.id)),
    ).toHaveLength(0);

    await expect(
      changeMappoolSlotBackups(pooler, slug, pool.id, "NM", 2, {
        action: "add",
        beatmap: "76",
      }),
    ).rejects.toMatchObject({ status: 409 });

    // #2164: batch direct add adds new BID and skips duplicate cleanly
    const batchResult = await changeMappoolSlotBackups(
      pooler,
      slug,
      pool.id,
      "NM",
      2,
      { action: "add_batch", beatmaps: ["76", "https://osu.ppy.sh/beatmaps/77"] },
    );
    expect(batchResult.added).toBe(1);
    expect(batchResult.skipped).toBe(1);
    expect(batchResult.backups.map((b) => b.beatmapId).sort()).toEqual([76, 77]);

    // #2163 + #2164: fill NM2 with official beatmap 75; existing Slot comments and backups stay attached
    const [nm2Entry] = await db()
      .insert(mappoolEntries)
      .values({
        poolId: pool.id,
        beatmapId: 75,
        category: "NM",
        position: 2,
        metadata,
      })
      .returning();
    expect(
      await readSlotCommentsService(tester, slug, pool.id, "NM", 2),
    ).toMatchObject([{ body: "Planned empty NM2 note mentioning #76" }]);
    expect(
      (await readSlotBackupsService(tester, slug, pool.id, "NM", 2))
        .map((b) => b.beatmapId)
        .sort(),
    ).toEqual([76, 77]);
    expect(await mappoolSlotBackupBeatmapIds(slug, [pool.id])).toEqual({
      [slotDiscussionKey(pool.id, "NM", 2)]: expect.arrayContaining([76, 77]),
    });

    // Public mappool publishes ONLY official entries (never empty planned slots or backups)
    await db()
      .update(mappools)
      .set({ publishedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    await db()
      .update(editionState)
      .set({ configuration: sql`jsonb_set(configuration, '{published}', 'true'::jsonb)` })
      .where(eq(editionState.slug, slug));
    const publicList = await publicMappools(slug);
    expect(publicList).toHaveLength(1);
    expect(publicList[0].entries.map((e) => `${e.category}${e.position}`)).toEqual([
      "NM2",
    ]);
    expect(JSON.stringify(publicList)).not.toContain("plannedSlotCounts");
    expect(nm2Entry.beatmapId).toBe(75);

    // Route GET and POST for backups
    routeActor = pooler;
    const postBackupRes = await slotBackupsPost(
      new Request(
        `${origin}/api/admin/tournaments/${slug}/mappools/pools/${pool.id}/slots/NM/2/backups`,
        {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({ action: "add", beatmap: "78" }),
        },
      ),
      {
        params: Promise.resolve({
          edition: slug,
          poolId: pool.id,
          category: "NM",
          position: "2",
        }),
      },
    );
    expect(postBackupRes.status).toBe(200);
    const postedBody = await postBackupRes.json();
    expect(postedBody.added).toBe(1);

    routeActor = developer;
    const getBackupRes = await slotBackupsGet(
      new Request(
        `${origin}/api/admin/tournaments/${slug}/mappools/pools/${pool.id}/slots/NM/2/backups`,
      ),
      {
        params: Promise.resolve({
          edition: slug,
          poolId: pool.id,
          category: "NM",
          position: "2",
        }),
      },
    );
    expect(getBackupRes.status).toBe(200);
    expect((await getBackupRes.json()).map((b: { beatmapId: number }) => b.beatmapId).sort()).toEqual([
      76, 77, 78,
    ]);

    // Remove one backup and verify selection-locked pool rejects backup writes
    const targetBackupId = postedBody.backups.find(
      (b: { beatmapId: number }) => b.beatmapId === 78,
    ).id;
    await changeMappoolSlotBackups(pooler, slug, pool.id, "NM", 2, {
      action: "remove",
      backupId: targetBackupId,
    });
    expect(
      await db()
        .select()
        .from(mappoolSlotBackups)
        .where(eq(mappoolSlotBackups.poolId, pool.id)),
    ).toHaveLength(2);

    await db()
      .update(mappools)
      .set({ selectionLockedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    await expect(
      changeMappoolSlotBackups(pooler, slug, pool.id, "NM", 2, {
        action: "add",
        beatmap: "79",
      }),
    ).rejects.toMatchObject({ status: 409 });

    const workspace = await mappoolWorkspace(pooler, slug);
    expect(workspace.pools.find((p) => p.id === pool.id)?.plannedSlotCounts).toEqual({
      NM: 6,
      TB: 1,
    });
  });
});
