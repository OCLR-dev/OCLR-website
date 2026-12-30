let fixtureEditions: unknown[];
import { randomUUID } from "node:crypto";
import { seedEditions } from "../fixtures/editions";
import { assertTestDatabase } from "../database";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  captainDiscordBindings,
  captains,
  discordMappoolDeliveries,
  editionEvents,
  editionState,
  fixtures,
  teams,
  users,
  staffRoles,
  mappoolCandidates,
  mappoolEntries,
  mappoolEvents,
  mappoolReplays,
  mappoolSlotBackups,
  mappoolSlotComments,
  mappools,
  matchResults,
  resultRevisions,
  tournamentRounds,
} from "../../src/db/schema";
import {
  previewBeatmap,
  previewMappoolBatch,
} from "../../src/lib/mappool-preview";
import { readPoolTemplates, savePoolTemplates } from "../../src/lib/copy-pools";
import { mappoolCommand } from "../../src/lib/mappools";
import { drainDiscordMappools } from "../../src/lib/discord-mappool-delivery";
import { saveDiscordResultSettings } from "../../src/lib/discord-result-settings";
import { tournamentCommand } from "../../src/lib/tournaments";
import { readTournament } from "../../src/lib/tournament-reads";
import {
  changeMappoolReview,
  postMappoolReview,
  publicMappoolReviews,
  publicMappoolReviewSummaries,
} from "../../src/lib/mappool-reviews";
import { POST as postReviewRoute } from "../../src/app/api/tournaments/[edition]/mappools/entries/[entryId]/beatmaps/[beatmapId]/reviews/route";
import { mappoolWorkspace, publicMappools } from "../../src/lib/mappool-reads";
import { mappoolSuggesterEditorData } from "../../src/lib/mappool-suggesters";
import { fetchBeatmap, fetchBeatmaps } from "../../src/lib/osu-beatmaps";
import { osuApi } from "../../src/lib/osu-api";
import { syntheticScoringRules } from "../fixtures/match";
vi.mock("../../src/lib/osu-api", () => ({ osuApi: vi.fn() }));
import { HttpError } from "../../src/lib/http";
import { edition } from "../fixtures/edition";
vi.mock("../../src/lib/osu-beatmaps", async (original) => ({
  ...(await original<typeof import("../../src/lib/osu-beatmaps")>()),
  fetchBeatmap: vi.fn(),
  fetchBeatmaps: vi.fn(),
}));
import { POST as changeRoute } from "../../src/app/api/admin/tournaments/[edition]/mappools/route";
import { POST as previewRoute } from "../../src/app/api/admin/tournaments/[edition]/mappools/preview/route";
import {
  beatmapPreviewResponse,
  changeMappoolWrite,
  mappoolBatchPreviewResponse,
  previewMappoolWrite,
} from "../../src/lib/mappool-write-contracts";
import { extendedSchemas } from "../../src/lib/extended-read-resources";
const origin = "https://oclr.example.test";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => mapper,
}));
function post(
  route: (...args: Parameters<typeof previewRoute>) => Promise<Response>,
  path: string,
  input: unknown,
) {
  return route(
    new Request(origin + path.replace("{edition}", edition.slug), {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify(input),
    }),
    { params: Promise.resolve({ edition: edition.slug }) },
  );
}
const metadata = {
  setId: 1,
  artist: "Synthetic Artist",
  title: "Synthetic Song",
  difficulty: "Synthetic Difficulty",
  mapper: "Synthetic Mapper",
  stars: 4.5,
  bpm: 180,
  duration: 123,
  mode: "osu" as const,
};
const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 190001, username: "Synthetic Admin" };
const mapper = { osuId: 190002, username: "Synthetic Mappooler" };
const referee = { osuId: 190003, username: "Synthetic Referee" };
const player = { osuId: 190004, username: "Synthetic Player" };
const confirm = { confirmed: true };
const auditEvents = () =>
  db()
    .select()
    .from(mappoolEvents)
    .orderBy(mappoolEvents.createdAt, mappoolEvents.id);
describe.skipIf(!url)("edition mappool integrity and publication", () => {
  beforeAll(() => {
    assertTestDatabase(url);
    fixtureEditions = [
      edition,
      { ...edition, slug: "other-test-cup" },
      { ...edition, slug: "private-test-cup", published: false },
    ];
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    vi.mocked(osuApi)
      .mockReset()
      .mockResolvedValue({
        attributes: { star_rating: 6.75, max_combo: 1234 },
      });
    vi.mocked(fetchBeatmap)
      .mockReset()
      .mockImplementation(async (id) => ({
        beatmapId: id,
        metadata,
        fetchedAt: "2026-01-01T00:00:00.000Z",
        fingerprint: "a".repeat(64),
      }));
    vi.mocked(fetchBeatmaps)
      .mockReset()
      .mockImplementation(
        async (ids) =>
          new Map(
            await Promise.all(
              [...new Set(ids)].map(
                async (id) => [id, await fetchBeatmap(id)] as const,
              ),
            ),
          ),
      );
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedEditions(fixtureEditions);
    await db().insert(users).values([admin, mapper, referee, player]);
    await db()
      .insert(editionState)
      .values({ slug: edition.slug })
      .onConflictDoNothing();
    await db()
      .insert(staffRoles)
      .values([
        {
          userId: mapper.osuId,
          role: "mappooler",
          editionSlug: edition.slug,
          grantedBy: admin.osuId,
        },
        {
          userId: referee.osuId,
          role: "referee",
          editionSlug: edition.slug,
          grantedBy: admin.osuId,
        },
      ]);
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  async function create(
    stage = "group",
    slug = edition.slug,
    roundName = "Synthetic Round",
  ) {
    let data = await mappoolCommand(admin, slug, {
      ...confirm,
      action: "round_create",
      stage,
      name: roundName,
      position: 1,
    });
    data = await mappoolCommand(admin, slug, {
      ...confirm,
      action: "pool_create",
      roundId: data.rounds.find(
        (r) => r.name === roundName && r.stage === stage,
      )!.id,
      name: "Synthetic Pool",
    });
    return data.pools.find(
      (p) =>
        p.roundId ===
        data.rounds.find((r) => r.name === roundName && r.stage === stage)!.id,
    )!;
  }
  it("copies only pool planning fields into a new round and checks edition permissions", async () => {
    const source = await create();
    await mappoolCommand(mapper, edition.slug, add(source.id, 0));
    const template = {
      name: source.name,
      referenceSr: 5.3,
      plannedSlotCounts: { NM: 4, HD: 2, TB: 1 },
    };
    await db()
      .update(mappools)
      .set({
        ...template,
        mappackUrl: "https://example.test/private.zip",
        lockedAt: new Date(),
        publishedAt: new Date(),
        selectionLockedAt: new Date(),
        showcaseAt: new Date(),
      })
      .where(eq(mappools.id, source.id));
    const target = "other-test-cup";
    const { rounds } = await mappoolCommand(admin, target, {
      ...confirm,
      action: "round_create",
      stage: "group",
      name: "New round",
      position: 1,
    });
    const templates = await db().transaction((tx) =>
      readPoolTemplates(tx, admin, edition.slug),
    );
    const pools = templates.get(source.roundId)!;
    expect(pools).toEqual([template]);
    const copy = (actor: typeof admin) =>
      db().transaction((tx) =>
        savePoolTemplates(tx, actor, target, rounds[0].id, pools),
      );
    await expect(copy(mapper)).rejects.toMatchObject({ status: 403 });
    await copy(admin);
    const workspace = await mappoolWorkspace(admin, target);
    expect(workspace.entries).toHaveLength(0);
    expect(workspace.pools).toMatchObject([{
      ...template, roundId: rounds[0].id, version: 0, mappackUrl: null,
      publishedAt: null, lockedAt: null, selectionLockedAt: null, showcaseAt: null,
    }]);
    expect(workspace.pools[0].id).not.toBe(source.id);
    const events = await db().select().from(mappoolEvents)
      .where(eq(mappoolEvents.poolId, workspace.pools[0].id));
    expect(events).toMatchObject([
      { editionSlug: target, actorId: admin.osuId, action: "pool_create" },
    ]);
  });

  async function fmSetting(actor: typeof admin, restrictions: string) {
    const { revision, edition: current } = (await readTournament(
      edition.slug,
    ))!;
    return tournamentCommand(actor, edition.slug, {
      ...confirm,
      action: "general",
      expectedRevision: revision,
      name: current.name,
      season: current.season,
      summary: current.summary,
      status: current.status,
      timeZone: current.timeZone,
      branding: current.branding,
      fmPolicy: { fmMode: "force_mod", fmRestrictions: restrictions },
    });
  }

  const add = (
    poolId: string,
    expectedVersion: number,
    position = 1,
    category = "NM",
    beatmap = "123",
  ) => ({
    ...confirm,
    action: "entry_save",
    poolId,
    expectedVersion,
    entryId: null,
    category,
    position,
    beatmap,
  });
  const captainHook =
    "https://discord.com/api/webhooks/123456789012345678/captains";
  function captainNotifications(slug = edition.slug, enabled = true) {
    vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
    return saveDiscordResultSettings(admin, slug, {
      enabled: false,
      proposalsEnabled: enabled,
      locale: "en",
      expectedRevision: 0,
      proposalWebhookUrl: captainHook,
    });
  }
  const captureDiscord = () =>
    vi.fn<typeof fetch>(async () =>
      Response.json({ id: "123456789012345679" }),
    );
  function useLegacyPublicationAudits(poolId: string) {
    // Before captain notices, the pool snapshots omitted edition visibility.
    return db()
      .update(mappoolEvents)
      .set({ before: sql`${mappoolEvents.before} - 'editionPublished'` })
      .where(
        and(
          eq(mappoolEvents.poolId, poolId),
          eq(mappoolEvents.action, "pool_publish"),
        ),
      );
  }
  async function seedCaptainTeams(people: (typeof player)[], uids: string[]) {
    await db()
      .insert(captains)
      .values(
        people.map((person, i) => ({
          editionSlug: edition.slug,
          userId: person.osuId,
          position: i + 1,
          published: true,
        })),
      );
    const sides = await db()
      .insert(teams)
      .values(
        people.map((person) => ({
          editionSlug: edition.slug,
          captainId: person.osuId,
          name: person.username,
          identityPublished: true,
          rosterPublished: true,
          finalizedAt: new Date(),
        })),
      )
      .returning();
    await db()
      .insert(captainDiscordBindings)
      .values(
        uids.map((uid, i) => ({
          editionSlug: edition.slug,
          captainId: people[i].osuId,
          discordUserId: uid,
        })),
      );
    return sides;
  }
  function publishPool(
    poolId: string,
    expectedVersion: number,
    published = true,
  ) {
    return mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId,
      expectedVersion,
      published,
    });
  }
  it("saves suggester attribution from scoped staff, a matching candidate or manual input, exposes only the name on published pools, and clears it on map replacement", async () => {
    const pool = await create();
    const initial = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    const [entry] = initial.entries;
    const [candidate, wrongMap, wrongEdition] = await db()
      .insert(mappoolCandidates)
      .values(
        [
          { editionSlug: edition.slug, beatmapId: 123 },
          { editionSlug: edition.slug, beatmapId: 124 },
          { editionSlug: "other-test-cup", beatmapId: 123 },
        ].map((scope) => ({
          ...scope,
          authorId: player.osuId,
          authorName: player.username,
          metadata,
          metadataFetchedAt: new Date(),
        })),
      )
      .returning();
    const change = {
      ...confirm,
      poolId: pool.id,
      entryId: entry.id,
      expectedVersion: 1,
      action: "entry_suggester_set",
    };
    const editor = () =>
      mappoolSuggesterEditorData(mapper, edition.slug, [entry]);
    expect(await editor()).toMatchObject({
      mappoolers: [mapper],
      candidates: [{ candidateId: candidate.id }],
      saved: [],
    });
    const manual = {
      ...change,
      suggester: { source: "mappooler", osuId: mapper.osuId },
    };
    await expect(
      mappoolCommand(referee, edition.slug, manual),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...change,
        suggester: { source: "mappooler", osuId: referee.osuId },
      }),
    ).rejects.toMatchObject({ status: 409 });
    for (const invalid of [wrongMap, wrongEdition])
      await expect(
        mappoolCommand(mapper, edition.slug, {
          ...change,
          suggester: { source: "workbench", candidateId: invalid.id },
        }),
      ).rejects.toMatchObject({ status: 409 });
    await expect(
      post(changeRoute, changeMappoolWrite.path, manual),
    ).resolves.toHaveProperty("status", 200);
    expect((await editor())?.saved).toMatchObject([
      { ...mapper, candidateId: null },
    ]);
    const inherit = {
      ...change,
      suggester: { source: "workbench", candidateId: candidate.id },
    };
    await expect(
      mappoolCommand(mapper, edition.slug, inherit),
    ).rejects.toMatchObject({ status: 409 });
    await mappoolCommand(mapper, edition.slug, {
      ...inherit,
      expectedVersion: 2,
    });
    expect((await auditEvents()).at(-1)).toMatchObject({
      action: "entry_suggester_set",
      before: { suggester: mapper },
      after: { suggester: { ...player, candidateId: candidate.id } },
    });
    await db()
      .delete(mappoolCandidates)
      .where(eq(mappoolCandidates.id, candidate.id));
    expect((await editor())?.saved).toMatchObject([
      { ...player, candidateId: candidate.id },
    ]);
    await mappoolCommand(mapper, edition.slug, {
      ...change,
      expectedVersion: 3,
      suggester: { source: "manual", username: "  Guest Mapper  " },
    });
    expect((await editor())?.saved).toMatchObject([
      { osuId: null, username: "Guest Mapper", candidateId: null },
    ]);
    expect((await auditEvents()).at(-1)).toMatchObject({
      action: "entry_suggester_set",
      before: { suggester: { ...player, candidateId: candidate.id } },
      after: {
        suggester: { osuId: null, username: "Guest Mapper", candidateId: null },
      },
    });
    expect(await publicMappools(edition.slug)).toEqual([]);
    await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: 4,
      published: true,
    });
    const [publishedPool] = await publicMappools(edition.slug);
    expect(publishedPool.entries[0].suggester).toBe("Guest Mapper");
    const publicJson = JSON.stringify(publishedPool);
    expect(publicJson).not.toContain(player.username);
    expect(publicJson).not.toContain(candidate.id);
    expect(
      await mappoolSuggesterEditorData(referee, edition.slug, [entry]),
    ).toBeNull();
    const replacement = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 5, 1, "NM", "124"),
      entryId: entry.id,
    });
    expect(
      (
        await mappoolSuggesterEditorData(
          mapper,
          edition.slug,
          replacement.entries,
        )
      )?.saved,
    ).toEqual([]);
    expect(
      (await publicMappools(edition.slug))[0].entries[0].suggester,
    ).toBeNull();
  });
  it("persists and audits a mirror, serves it publicly, retains it on refresh and clears it when replacing the map", async () => {
    const pool = await create();
    const mirror =
      "https://github.com/OCLR-dev/OCLR-website/raw/reviewed/map.osz";
    let data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 0),
      downloadMirror: mirror,
    });
    const entryId = data.entries[0].id;
    expect(data.entries[0].downloadMirror).toBe(mirror);
    expect((await auditEvents()).at(-1)?.after).toMatchObject({
      entries: [{ downloadMirror: mirror }],
    });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...add(pool.id, 0),
        entryId,
        downloadMirror: null,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...add(pool.id, 1),
        entryId,
        downloadMirror: "javascript:alert(1)",
      }),
    ).rejects.toMatchObject({ status: 400 });
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "entry_refresh",
      poolId: pool.id,
      expectedVersion: 1,
      entryId,
    });
    expect(data.entries[0].downloadMirror).toBe(mirror);
    data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 2),
      entryId,
    });
    expect(data.entries[0].downloadMirror).toBe(mirror);
    await mappoolCommand(admin, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: 3,
      published: true,
    });
    vi.mocked(fetchBeatmap).mockClear();
    expect(
      (await publicMappools(edition.slug))[0].entries[0].downloadMirror,
    ).toBe(mirror);
    expect(fetchBeatmap).not.toHaveBeenCalled();
    data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 4, 1, "NM", "456"),
      entryId,
    });
    expect(data.entries[0].downloadMirror).toBeNull();
    data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 5, 1, "NM", "456"),
      entryId,
      downloadMirror: mirror,
    });
    data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 6, 1, "NM", "456"),
      entryId,
      downloadMirror: null,
    });
    expect(data.entries[0].downloadMirror).toBeNull();
  });
  it("protects preview lookups by role and edition without writing an audit event", async () => {
    for (const actor of [referee, player])
      await expect(
        previewBeatmap(actor, edition.slug, { beatmap: "123" }),
      ).rejects.toMatchObject({ status: 403 });
    await expect(
      previewBeatmap(mapper, "other-test-cup", { beatmap: "123" }),
    ).rejects.toMatchObject({ status: 403 });
    for (const input of [
      { beatmap: "https://evil.example/123" },
      { beatmap: "123", actorId: admin.osuId },
      { beatmap: "" },
    ])
      await expect(
        previewBeatmap(mapper, edition.slug, input),
      ).rejects.toMatchObject({ status: 400 });
    expect(fetchBeatmap).not.toHaveBeenCalled();
    const response = await post(previewRoute, previewMappoolWrite.path, {
      beatmap: "https://osu.ppy.sh/beatmapsets/42#osu/123",
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(beatmapPreviewResponse.parse(body)).toEqual(body);
    expect(body).toMatchObject({ beatmapId: 123, metadata });
    expect(
      await previewBeatmap(admin, edition.slug, { beatmap: "123" }),
    ).toMatchObject({ beatmapId: 123 });
    expect(await db().select().from(mappoolEvents)).toEqual([]);
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.userId, mapper.osuId));
    await expect(
      previewBeatmap(mapper, edition.slug, { beatmap: "123" }),
    ).rejects.toMatchObject({ status: 403 });
  });
  it("saves complete FM preview variants through authorized refresh and serves them without provider calls", async () => {
    const pool = await create();
    await fmSetting(admin, "Synthetic HR-only competition policy");
    let data = await mappoolCommand(
      mapper,
      edition.slug,
      add(pool.id, pool.version, 1, "FM", "85175"),
    );
    const entry = data.entries[0];
    vi.mocked(fetchBeatmap).mockResolvedValue({
      beatmapId: 85175,
      metadata: { ...metadata, mode: "osu", ar: 9, od: 8, cs: 4, hp: 6 },
      fetchedAt: "2026-01-01T00:00:00.000Z",
      fingerprint: "851".repeat(21),
    });
    vi.mocked(osuApi)
      .mockReset()
      .mockResolvedValue({
        attributes: { star_rating: 6.123, max_combo: 1000 },
      });
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "entry_refresh",
      poolId: pool.id,
      expectedVersion: data.pools[0].version,
      entryId: entry.id,
    });
    const saved = data.entries[0].metadata;
    expect(Object.keys(saved.difficultySnapshot!.variants).sort()).toEqual([
      "EZ",
      "HD",
      "HR",
    ]);
    expect(saved).toMatchObject({
      stars: 4.5,
      bpm: 180,
      difficultySnapshot: { beatmapId: 85175, base: { stars: 4.5, hp: 6 } },
    });
    expect(osuApi).toHaveBeenCalledTimes(3);
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: data.pools[0].version,
      published: true,
    });
    vi.mocked(osuApi).mockClear();
    vi.mocked(fetchBeatmap).mockClear();
    const events = await auditEvents();
    expect(
      (await publicMappools(edition.slug, pool.id))[0].entries[0].metadata,
    ).toEqual(saved);
    expect(osuApi).not.toHaveBeenCalled();
    expect(fetchBeatmap).not.toHaveBeenCalled();
    expect(await auditEvents()).toEqual(events);
    // A later failed refresh keeps the whole prior snapshot, revision and audit.
    vi.mocked(fetchBeatmap).mockResolvedValue({
      beatmapId: 85175,
      metadata: { ...metadata, mode: "osu" },
      fetchedAt: "2026-01-01T00:00:00.000Z",
      fingerprint: "new-851-fingerprint",
    });
    vi.mocked(osuApi).mockRejectedValue(
      new HttpError(502, "Synthetic provider failure"),
    );
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "entry_refresh",
        poolId: pool.id,
        expectedVersion: data.pools[0].version,
        entryId: entry.id,
      }),
    ).rejects.toMatchObject({ status: 502 });
    const after = await mappoolWorkspace(mapper, edition.slug);
    expect(after.entries[0].metadata).toEqual(saved);
    expect(after.pools[0].version).toBe(data.pools[0].version);
    expect(await auditEvents()).toEqual(events);
  });
  it("verifies metadata on Save and refuses a changed preview or browser-supplied metadata", async () => {
    const pool = await create();
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...add(pool.id, 0),
        metadata: { title: "Forged" },
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...add(pool.id, 0),
        expectedMetadataFingerprint: "b".repeat(64),
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect((await mappoolWorkspace(mapper, edition.slug)).entries).toEqual([]);
    const preview = await previewBeatmap(mapper, edition.slug, {
      beatmap: "123",
    });
    let data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 0),
      expectedMetadataFingerprint: preview.fingerprint,
    });
    expect(data.entries[0]).toMatchObject({
      metadata: preview.metadata,
      metadataFetchedAt: new Date(preview.fetchedAt),
    });
    vi.mocked(fetchBeatmap).mockResolvedValue({
      ...preview,
      metadata: { ...metadata, title: "Changed upstream" },
      fetchedAt: "2026-01-02T00:00:00.000Z",
      fingerprint: "c".repeat(64),
    });
    data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 1),
      entryId: data.entries[0].id,
    });
    expect(data.entries[0].metadata.title).toBe("Changed upstream");
    expect(
      (await auditEvents()).filter((e) => e.action === "entry_save"),
    ).toHaveLength(2);
  });
  it("automatically records actor, target, versions and map changes without a reason", async () => {
    const pool = await create();
    let data = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    const entry = data.entries[0];
    data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 1, 1, "NM", "456"),
      entryId: entry.id,
    });
    const event = (await auditEvents()).find(
      (e) =>
        e.action === "entry_save" &&
        (e.after.pool as { version: number } | undefined)?.version === 2,
    )!;
    expect(event).toMatchObject({
      actorId: mapper.osuId,
      editionSlug: edition.slug,
      poolId: pool.id,
      reason: null,
    });
    expect(event.createdAt).toBeInstanceOf(Date);
    expect(event.before).toMatchObject({
      pool: { version: 1 },
      entries: [{ id: entry.id, beatmapId: 123 }],
    });
    expect(event.after).toMatchObject({
      pool: { version: 2 },
      entries: [{ id: entry.id, beatmapId: 456 }],
    });
    const count = (await auditEvents()).length;
    for (const forged of [
      { actorId: admin.osuId },
      { createdAt: new Date().toISOString() },
      { reason: "Client-supplied generic audit explanation" },
    ])
      await expect(
        mappoolCommand(mapper, edition.slug, {
          ...add(pool.id, 2, 2),
          ...forged,
        }),
      ).rejects.toMatchObject({ status: 400 });
    await expect(
      mappoolCommand(mapper, edition.slug, add(pool.id, 0, 2)),
    ).rejects.toMatchObject({ status: 409 });
    expect(await auditEvents()).toHaveLength(count);
  });
  it("rolls back the mutation when its transactional audit write fails and retains historical notes", async () => {
    const pool = await create();
    await db()
      .insert(mappoolEvents)
      .values({
        editionSlug: edition.slug,
        poolId: pool.id,
        actorId: admin.osuId,
        action: "historical_review",
        reason: "Historical organizer explanation",
        after: { id: pool.id },
      });
    const before = await mappoolWorkspace(mapper, edition.slug);
    const beforeEvents = await auditEvents();
    await db().execute(
      sql`CREATE FUNCTION oclr_test_fail_audit() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic unavailable audit sink'; END $$`,
    );
    try {
      await db().execute(
        sql`CREATE TRIGGER oclr_test_fail_audit BEFORE INSERT ON mappool_events FOR EACH ROW EXECUTE FUNCTION oclr_test_fail_audit()`,
      );
      await expect(
        mappoolCommand(mapper, edition.slug, add(pool.id, 0)),
      ).rejects.toThrow();
      const after = await mappoolWorkspace(mapper, edition.slug);
      expect(after.pools).toEqual(before.pools);
      expect(after.entries).toEqual(before.entries);
      expect(await auditEvents()).toEqual(beforeEvents);
      expect(
        (await auditEvents()).some(
          (e) => e.reason === "Historical organizer explanation",
        ),
      ).toBe(true);
    } finally {
      await db().execute(sql`DROP FUNCTION oclr_test_fail_audit() CASCADE`);
    }
  });
  it("allows scoped Mappoolers and Admins while denying Referees, players and cross-edition access", async () => {
    expect((await mappoolWorkspace(mapper, edition.slug)).pools).toEqual([]);
    for (const user of [referee, player]) {
      await expect(mappoolWorkspace(user, edition.slug)).rejects.toMatchObject({
        status: 403,
      });
      await expect(
        mappoolCommand(user, edition.slug, {}),
      ).rejects.toMatchObject({ status: 403 });
    }
    await expect(
      mappoolWorkspace(mapper, "other-test-cup"),
    ).rejects.toMatchObject({ status: 403 });
    await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "round_create",
      stage: "group",
      name: "Synthetic Round",
      position: 1,
    });
  });
  it("isolates group/knockout rounds and editions, rejecting cross-edition references", async () => {
    const group = await create();
    const knockout = await create("knockout");
    const other = await create("group", "other-test-cup");
    const data = await mappoolWorkspace(mapper, edition.slug);
    expect(data.rounds.map((r) => r.stage)).toEqual(["group", "knockout"]);
    expect(data.pools.map((p) => p.id).sort()).toEqual(
      [group.id, knockout.id].sort(),
    );
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_create",
        roundId: other.roundId,
        name: "Wrong scope",
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      mappoolCommand(mapper, edition.slug, add(other.id, 0)),
    ).rejects.toMatchObject({ status: 404 });
    expect(fetchBeatmap).not.toHaveBeenCalled();
  });
  it("rejects duplicate slots in both commands and database constraints and commits one concurrent version", async () => {
    const pool = await create();
    const results = await Promise.allSettled([
      mappoolCommand(mapper, edition.slug, add(pool.id, 0)),
      mappoolCommand(mapper, edition.slug, add(pool.id, 0, 2)),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(results.find((r) => r.status === "rejected")).toMatchObject({
      reason: { status: 409 },
    });
    const [entry] = await db().select().from(mappoolEntries);
    await expect(
      mappoolCommand(mapper, edition.slug, add(pool.id, 1, entry.position)),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      db().insert(mappoolEntries).values({
        poolId: pool.id,
        category: entry.category,
        position: entry.position,
        beatmapId: 456,
        metadata,
      }),
    ).rejects.toThrow();
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).pools[0].version,
    ).toBe(1);
  });
  it("sets and clears the optional reference SR through versioned pool settings", async () => {
    const pool = await create();
    expect(pool.referenceSr).toBeNull();
    const settings = {
      ...confirm,
      action: "pool_settings",
      poolId: pool.id,
      expectedVersion: pool.version,
      name: pool.name,
    };
    await expect(
      mappoolCommand(mapper, edition.slug, { ...settings, referenceSr: -0.1 }),
    ).rejects.toMatchObject({ status: 400 });
    const saved = await mappoolCommand(mapper, edition.slug, {
      ...settings,
      referenceSr: 6.45,
    });
    expect(saved.pools[0].referenceSr).toBe(6.45);
    await expect(
      mappoolCommand(mapper, edition.slug, { ...settings, referenceSr: null }),
    ).rejects.toMatchObject({ status: 409 });
    const renamed = await mappoolCommand(mapper, edition.slug, {
      ...settings,
      expectedVersion: saved.pools[0].version,
      name: "Synthetic SR pool",
    });
    expect(renamed.pools[0].referenceSr).toBe(6.45);
    await mappoolCommand(mapper, edition.slug, {
      ...settings,
      expectedVersion: renamed.pools[0].version,
      name: renamed.pools[0].name,
      referenceSr: null,
    });
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).pools[0].referenceSr,
    ).toBeNull();
    expect(await auditEvents()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "pool_settings",
          before: expect.objectContaining({
            pool: expect.objectContaining({ referenceSr: 6.45 }),
          }),
          after: expect.objectContaining({
            pool: expect.objectContaining({ referenceSr: null }),
          }),
        }),
      ]),
    );
  });
  it("inherits the audited edition FM policy and supports replacement, ordering and publication", async () => {
    const pool = await create();
    expect(pool.fmMode).toBe("free_mod");
    await expect(
      fmSetting(mapper, "No tournament settings access"),
    ).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_settings",
        poolId: pool.id,
        expectedVersion: pool.version,
        name: pool.name,
        fmMode: "force_mod",
        fmRestrictions: "",
      }),
    ).rejects.toMatchObject({ status: 400 });
    let data = await mappoolCommand(
      mapper,
      edition.slug,
      add(pool.id, pool.version, 1, "FM"),
    );
    data = await mappoolCommand(
      mapper,
      edition.slug,
      add(pool.id, data.pools[0].version, 1),
    );
    data = await mappoolCommand(
      mapper,
      edition.slug,
      add(pool.id, data.pools[0].version, 2),
    );
    let nm = data.entries.filter((e) => e.category === "NM");
    const order = nm.map((e) => e.id).reverse();
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "reorder",
      poolId: pool.id,
      expectedVersion: data.pools[0].version,
      category: "NM",
      entryIds: order,
    });
    nm = data.entries.filter((e) => e.category === "NM");
    expect(nm.map((e) => e.id)).toEqual(order);
    data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, data.pools[0].version),
      entryId: nm[0].id,
      beatmap: "https://osu.ppy.sh/beatmapsets/1#osu/456",
    });
    expect(data.entries.find((e) => e.id === nm[0].id)?.beatmapId).toBe(456);
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: data.pools[0].version,
      published: true,
    });
    const second = await create(
      "knockout",
      edition.slug,
      "Synthetic Second Round",
    );
    await expect(
      fmSetting(admin, "Synthetic test policy only"),
    ).resolves.toMatchObject({
      revision: 1,
      fmPolicy: {
        fmMode: "force_mod",
        fmRestrictions: "Synthetic test policy only",
      },
    });
    const inherited = await mappoolWorkspace(mapper, edition.slug);
    expect(inherited.pools).toHaveLength(2);
    for (const item of inherited.pools) {
      expect(item).toMatchObject({
        fmMode: "force_mod",
        fmRestrictions: "Synthetic test policy only",
      });
    }
    expect(inherited.pools.find(({ id }) => id === second.id)?.version).toBe(
      second.version,
    );
    expect(
      await db()
        .select()
        .from(editionEvents)
        .where(eq(editionEvents.kind, "tournament_general")),
    ).toMatchObject([
      {
        detail: {
          before: { fmPolicy: { fmMode: "free_mod", fmRestrictions: "" } },
          after: {
            fmPolicy: {
              fmMode: "force_mod",
              fmRestrictions: "Synthetic test policy only",
            },
          },
        },
      },
    ]);
    const [published] = await publicMappools(edition.slug, pool.id);
    expect(published.fmMode).toBe("force_mod");
    expect(published.fmRestrictions).toBe("Synthetic test policy only");
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "entry_remove",
      poolId: pool.id,
      expectedVersion: data.pools.find(({ id }) => id === pool.id)!.version,
      entryId: nm[0].id,
    });
    expect(
      (await publicMappools(edition.slug, pool.id))[0].entries.some(
        (e) => e.id === nm[0].id,
      ),
    ).toBe(false);
    expect(
      data.pools.find(({ id }) => id === pool.id)!.publishedAt,
    ).not.toBeNull();
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: data.pools.find(({ id }) => id === pool.id)!.version,
      published: false,
    });
    expect(await publicMappools(edition.slug, pool.id)).toEqual([]);
    const fm = data.entries.find((e) => e.category === "FM")!;
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "entry_remove",
      poolId: pool.id,
      expectedVersion: data.pools.find(({ id }) => id === pool.id)!.version,
      entryId: fm.id,
    });
    const events = await db()
      .select()
      .from(mappoolEvents)
      .where(eq(mappoolEvents.poolId, pool.id));
    expect(
      events.some((e) => e.action === "pool_publish" && e.before && e.after),
    ).toBe(true);
    expect(
      events.every(
        (e) => e.actorId === admin.osuId || e.actorId === mapper.osuId,
      ),
    ).toBe(true);
  });
  it("hides private pools and announces their first public release even after a private edition rehearsal", async () => {
    const privateSlug = "private-test-cup";
    await captainNotifications(privateSlug);
    const pool = await create();
    await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    expect(await publicMappools(edition.slug)).toEqual([]);
    expect(await publicMappools(edition.slug, pool.id)).toEqual([]);
    expect(await publicMappools("other-test-cup", pool.id)).toEqual([]);
    const privatePool = await create("group", privateSlug);
    const prepared = await mappoolCommand(
      admin,
      privateSlug,
      add(privatePool.id, 0),
    );
    const publish = (expectedVersion: number, published: boolean) =>
      mappoolCommand(admin, privateSlug, {
        ...confirm,
        action: "pool_publish",
        poolId: privatePool.id,
        expectedVersion,
        published,
      });
    await publish(1, true);
    expect(await publicMappools(privateSlug, privatePool.id)).toEqual([]);
    expect(await publicMappools(edition.slug, "not-a-uuid")).toEqual([]);
    const send = captureDiscord();
    await drainDiscordMappools(send);
    expect(send).not.toHaveBeenCalled();
    await publish(2, false);
    await useLegacyPublicationAudits(privatePool.id);
    await mappoolCommand(admin, privateSlug, {
      ...add(privatePool.id, 3, 1, "NM", "456"),
      entryId: prepared.entries[0].id,
    });
    await tournamentCommand(admin, privateSlug, {
      ...confirm,
      action: "publication",
      expectedRevision: 0,
      published: true,
    });
    await publish(4, true);
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(1);
    const card = JSON.parse(String(send.mock.calls[0][1]?.body));
    expect(card.embeds[0].title).toBe("Mappool published");
    expect(card.embeds[0].description).not.toContain("/beatmaps/123");
    expect(card.allowed_mentions).toEqual({ parse: [] });
  });
  it("retains existing metadata and versions when official API refresh or replacement fails", async () => {
    const pool = await create();
    const data = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    const entry = data.entries[0];
    await db()
      .update(mappoolEntries)
      .set({ metadataFetchedAt: new Date(0) })
      .where(eq(mappoolEntries.id, entry.id));
    vi.mocked(fetchBeatmap).mockRejectedValue(
      new HttpError(404, "Synthetic deleted map"),
    );
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "entry_refresh",
        poolId: pool.id,
        expectedVersion: 1,
        entryId: entry.id,
      }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...add(pool.id, 1),
        entryId: entry.id,
        beatmap: "789",
      }),
    ).rejects.toMatchObject({ status: 404 });
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).entries[0],
    ).toMatchObject({ beatmapId: 123, metadata });
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).pools[0].version,
    ).toBe(1);
  });
  it("protects completed-fixture pools and their round labels even after unpublishing", async () => {
    const pool = await create();
    const data = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    await db()
      .update(mappools)
      .set({ lockedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_publish",
        poolId: pool.id,
        expectedVersion: 1,
        published: true,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "entry_remove",
        poolId: pool.id,
        expectedVersion: 1,
        entryId: data.entries[0].id,
      }),
    ).rejects.toMatchObject({ status: 409 });
    const [round] = await db()
      .select()
      .from(tournamentRounds)
      .where(eq(tournamentRounds.id, pool.roundId));
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "round_edit",
        roundId: round.id,
        expectedVersion: round.version,
        name: "Changed",
        position: 2,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("accepts one signed, versioned review for the current published beatmap", async () => {
    const pool = await create("exhibition");
    const added = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    const entry = added.entries[0];
    const target = {
      edition: edition.slug,
      entryId: entry.id,
      beatmapId: String(entry.beatmapId),
    };
    const review = {
      requestId: randomUUID(),
      rating: 4,
      text: "Synthetic review",
    };
    const submit = (originHeader: string) =>
      postReviewRoute(
        new Request(`${origin}/reviews`, {
          method: "POST",
          headers: { origin: originHeader, "content-type": "application/json" },
          body: JSON.stringify(review),
        }),
        { params: Promise.resolve(target) },
      );
    await expect(publicMappoolReviews(target)).rejects.toMatchObject({
      status: 404,
    });
    expect((await submit(origin)).status).toBe(404);
    await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: added.pools[0].version,
      published: true,
    });
    expect((await submit("https://elsewhere.example.test")).status).toBe(403);
    await expect(
      postMappoolReview(mapper, target, { ...review, rating: 6 }),
    ).rejects.toMatchObject({ status: 400 });
    const response = await submit(origin);
    expect(response.status).toBe(201);
    const saved = await response.json();
    expect(saved).toMatchObject({
      authorId: mapper.osuId,
      rating: 4,
      text: review.text,
    });
    expect(await postMappoolReview(mapper, target, review)).toEqual(saved);
    await expect(
      postMappoolReview(mapper, target, { ...review, requestId: randomUUID() }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      changeMappoolReview(player, target, saved.id, "delete", {
        version: saved.version,
      }),
    ).rejects.toMatchObject({ status: 404 });
    const updated = await changeMappoolReview(
      mapper,
      target,
      saved.id,
      "edit",
      {
        version: saved.version,
        rating: 5,
        text: "Updated review",
      },
    );
    expect(await publicMappoolReviews(target)).toEqual([updated]);
    const second = await postMappoolReview(player, target, {
      ...review,
      requestId: randomUUID(),
      rating: 2,
    });
    expect(await publicMappoolReviewSummaries(edition.slug, pool.id)).toEqual({
      [entry.id]: { beatmapId: entry.beatmapId, average: 3.5, count: 2 },
    });
    await expect(
      changeMappoolReview(mapper, target, saved.id, "delete", {
        version: saved.version,
      }),
    ).rejects.toMatchObject({ status: 409 });
    const otherBeatmap = entry.beatmapId + 1;
    await db()
      .update(mappoolEntries)
      .set({ beatmapId: otherBeatmap })
      .where(eq(mappoolEntries.id, entry.id));
    await expect(publicMappoolReviews(target)).rejects.toMatchObject({
      status: 404,
    });
    expect(
      await publicMappoolReviews({
        ...target,
        beatmapId: String(otherBeatmap),
      }),
    ).toEqual([]);
    expect(await publicMappoolReviewSummaries(edition.slug, pool.id)).toEqual(
      {},
    );
    await db()
      .update(mappoolEntries)
      .set({ beatmapId: entry.beatmapId })
      .where(eq(mappoolEntries.id, entry.id));
    await db()
      .update(mappools)
      .set({ publishedAt: null })
      .where(eq(mappools.id, pool.id));
    await expect(publicMappoolReviews(target)).rejects.toMatchObject({
      status: 404,
    });
    expect(await publicMappoolReviewSummaries(edition.slug, pool.id)).toEqual(
      {},
    );
    await db()
      .update(mappools)
      .set({ publishedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    await changeMappoolReview(mapper, target, saved.id, "delete", {
      version: updated!.version,
    });
    expect(await publicMappoolReviewSummaries(edition.slug, pool.id)).toEqual({
      [entry.id]: { beatmapId: entry.beatmapId, average: 2, count: 1 },
    });
    await changeMappoolReview(player, target, second.id, "delete", {
      version: second.version,
    });
    expect(await publicMappoolReviewSummaries(edition.slug, pool.id)).toEqual(
      {},
    );
    expect(await publicMappoolReviews(target)).toEqual([]);
    await expect(
      postMappoolReview(mapper, target, review),
    ).rejects.toMatchObject({ status: 409 });
  });

  it.each([
    {
      action: "pool_showcase_recording",
      input: "vodUrl",
      field: "showcaseVodUrl",
      url: "https://video.example.test/showcase",
    },
    {
      action: "pool_mappack",
      input: "mappackUrl",
      field: "mappackUrl",
      url: "https://files.example.test/pool.osz",
    },
  ] as const)(
    "can update and clear $action on a published pool, independently of map locks",
    async ({ action, input, field, url }) => {
      const pool = await create("exhibition");
      const added = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
      const save = (expectedVersion: number, value: string | null) =>
        mappoolCommand(mapper, edition.slug, {
          ...confirm,
          action,
          poolId: pool.id,
          expectedVersion,
          [input]: value,
        });
      const publish = (expectedVersion: number, published: boolean) =>
        mappoolCommand(mapper, edition.slug, {
          ...confirm,
          action: "pool_publish",
          poolId: pool.id,
          expectedVersion,
          published,
        });
      if (action === "pool_showcase_recording")
        await expect(save(added.pools[0].version, url)).rejects.toMatchObject({
          status: 409,
        });
      const published = await publish(added.pools[0].version, true);
      const lockedAt = new Date();
      await db()
        .update(mappools)
        .set({ lockedAt, selectionLockedAt: lockedAt })
        .where(eq(mappools.id, pool.id));
      await expect(
        save(published.pools[0].version, url.replace("https:", "http:")),
      ).rejects.toMatchObject({ status: 400 });
      const updated = await save(published.pools[0].version, url);
      expect(updated.pools[0]).toMatchObject({
        [field]: url,
        publishedAt: published.pools[0].publishedAt,
        lockedAt,
      });
      expect(updated.entries).toEqual(added.entries);
      expect((await publicMappools(edition.slug, pool.id))[0][field]).toBe(url);
      await expect(
        save(published.pools[0].version, null),
      ).rejects.toMatchObject({
        status: 409,
      });
      const hidden = await publish(updated.pools[0].version, false);
      expect(await publicMappools(edition.slug, pool.id)).toEqual([]);
      const restored = await publish(hidden.pools[0].version, true);
      await save(restored.pools[0].version, null);
      expect(
        (await publicMappools(edition.slug, pool.id))[0],
      ).not.toHaveProperty(field);
      expect(
        (await auditEvents()).filter((event) => event.action === action),
      ).toHaveLength(2);
    },
  );
  it("hides and republishes a locked exhibition pool while preserving its maps", async () => {
    const pool = await create("exhibition");
    const added = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    const publish = (published: boolean, expectedVersion: number) => ({
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion,
      published,
    });
    await mappoolCommand(
      mapper,
      edition.slug,
      publish(true, added.pools[0].version),
    );
    const [before] = await publicMappools(edition.slug, pool.id);
    const lockedAt = new Date("2026-10-01T00:00:00Z");
    await db()
      .update(mappools)
      .set({ lockedAt })
      .where(eq(mappools.id, pool.id));
    const hidden = await mappoolCommand(
      mapper,
      edition.slug,
      publish(false, 2),
    );
    expect(hidden.pools[0]).toMatchObject({
      version: 3,
      publishedAt: null,
      lockedAt,
    });
    expect(hidden.entries).toEqual(added.entries);
    expect(await publicMappools(edition.slug, pool.id)).toEqual([]);
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "entry_remove",
        poolId: pool.id,
        expectedVersion: 3,
        entryId: added.entries[0].id,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      mappoolCommand(mapper, edition.slug, publish(true, 2)),
    ).rejects.toMatchObject({ status: 409 });
    const restored = await mappoolCommand(
      mapper,
      edition.slug,
      publish(true, 3),
    );
    expect(restored.pools[0]).toMatchObject({ version: 4, lockedAt });
    expect((await publicMappools(edition.slug, pool.id))[0].entries).toEqual(
      before.entries,
    );
    const events = await auditEvents();
    expect(
      events.filter((event) => event.action === "pool_publish"),
    ).toHaveLength(3);
  });
  it("previews mixed formats, conflicts and duplicate entries without changing saved maps", async () => {
    const pool = await create();
    const response = await post(previewRoute, previewMappoolWrite.path, {
      poolId: pool.id,
      expectedVersion: 0,
      text: "NM1 123\nHD1 https://osu.ppy.sh/beatmaps/456\nDT1 https://osu.ppy.sh/beatmapsets/42#osu/123\nNM1 789\nNM2 123\nTB https://osu.ppy.sh/beatmapsets/42",
    });
    expect(response.status).toBe(200);
    const body = await response.json();
    const preview = mappoolBatchPreviewResponse.parse(body);
    expect(preview).toEqual(body);
    expect(preview.rows.slice(0, 3).every((r) => r.snapshot && !r.error)).toBe(
      true,
    );
    expect(preview.rows[2].warning).toContain("reused");
    expect(preview.rows.slice(3).every((r) => r.error)).toBe(true);
    expect((await mappoolWorkspace(mapper, edition.slug)).entries).toHaveLength(
      0,
    );
    // Replay roles can read the workspace but must not spend batch lookups.
    const tester = { osuId: 190005, username: "Synthetic Tester" };
    await db().insert(users).values(tester);
    await db().insert(staffRoles).values({
      userId: tester.osuId,
      role: "tester",
      editionSlug: edition.slug,
      grantedBy: admin.osuId,
    });
    vi.mocked(fetchBeatmaps).mockClear();
    for (const actor of [referee, player, tester])
      await expect(
        previewMappoolBatch(actor, edition.slug, {
          poolId: pool.id,
          expectedVersion: 0,
          text: "NM1 123",
        }),
      ).rejects.toMatchObject({ status: 403 });
    expect(fetchBeatmaps).not.toHaveBeenCalled();
  });
  async function batch(
    poolId: string,
    expectedVersion = 0,
    text = "NM1 123\nHD1 456",
  ) {
    const p = await previewMappoolBatch(mapper, edition.slug, {
      poolId,
      expectedVersion,
      text,
    });
    return {
      ...confirm,
      action: "batch_import",
      text,
      category: "NM",
      poolId,
      expectedVersion,
      rows: p.rows.map((r) => ({
        category: r.category,
        position: r.position,
        beatmap: String(r.beatmapId),
        expectedMetadataFingerprint: r.snapshot?.fingerprint,
      })),
    };
  }
  it("announces each publication with its saved links and only public slot changes", async () => {
    await captainNotifications();
    const send = captureDiscord();
    const pool = await create();
    const pack = "https://files.example.test/round-one.zip";
    await mappoolCommand(mapper, edition.slug, await batch(pool.id, 0));
    const draft = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_mappack",
      poolId: pool.id,
      expectedVersion: 1,
      mappackUrl: pack,
    });
    expect(draft.pools[0].mappackUrl).toBe(pack);
    expect(await publicMappools(edition.slug, pool.id)).toEqual([]);
    await drainDiscordMappools(send);
    expect(send).not.toHaveBeenCalled();

    await publishPool(pool.id, 2);
    await Promise.all([drainDiscordMappools(send), drainDiscordMappools(send)]);
    expect(send).toHaveBeenCalledTimes(1);
    const [hook, init] = send.mock.calls[0];
    expect(hook).toBe(
      "https://discord.com/api/v10/webhooks/123456789012345678/captains?wait=true",
    );
    const card = JSON.parse(String(init?.body));
    expect(card.embeds[0]).toMatchObject({
      title: "Mappool published",
      url: `${origin}/tournaments/${edition.slug}/mappools?pool=${pool.id}`,
      thumbnail: { url: "https://assets.ppy.sh/beatmaps/1/covers/list@2x.jpg" },
    });
    expect(JSON.stringify(card.embeds)).toContain(pack);
    expect(card.allowed_mentions).toEqual({ parse: [] });
    expect(card).not.toHaveProperty("username");
    expect(card).not.toHaveProperty("avatar_url");

    const nm = draft.entries.find((entry) => entry.category === "NM")!;
    await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 3, 1, "NM", "456"),
      entryId: nm.id,
    });
    await publishPool(pool.id, 4, false);
    await drainDiscordMappools(send);
    await publishPool(pool.id, 5);
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(2);

    expect(send.mock.calls[1][1]?.method).toBe("POST");
    expect(JSON.parse(String(send.mock.calls[1][1]?.body)).embeds[0]).toEqual(
      card.embeds[0],
    );
    await publishPool(pool.id, 6, false);
    await useLegacyPublicationAudits(pool.id);
    await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 7, 1, "NM", "998"),
      entryId: nm.id,
    });
    await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 8, 1, "NM", "654"),
      entryId: nm.id,
    });
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(2);
    await publishPool(pool.id, 9);
    const latest = "123456789012345681";
    send.mockImplementation(async () => Response.json({ id: latest }));
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(3);
    const delta = JSON.parse(String(send.mock.calls[2][1]?.body));
    expect(delta.embeds[0].title).toBe("Mappool updated");
    const text = delta.embeds[0].description;
    expect(text).toContain("NM1");
    expect(text).toContain("/beatmaps/456");
    expect(text).toContain("/beatmaps/654");
    expect(text).not.toContain("998");
    expect(text).not.toContain("HD1");
    expect(text).toContain(pack);
    await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_showcase_recording",
      poolId: pool.id,
      expectedVersion: 10,
      vodUrl: "https://video.example.test/final",
    });
    await drainDiscordMappools(send);
    const edit = JSON.parse(String(send.mock.calls[3][1]?.body));
    expect(send.mock.calls[3][1]?.method).toBe("PATCH");
    expect(send.mock.calls[3][0]).toContain(`/messages/${latest}`);
    expect(edit.embeds[0].description).toContain("/beatmaps/654");
    expect(edit.embeds[0].description).toContain(
      "https://video.example.test/final",
    );
    expect(edit.allowed_mentions).toEqual({ parse: [] });
  });
  it("edits the latest publication across link changes, replacing a deleted announcement once", async () => {
    await captainNotifications();
    const pool = await create();
    const send = captureDiscord();
    const pack = "https://files.example.test/final.zip";
    const video = "https://video.example.test/final";
    const save = (
      expectedVersion: number,
      link: { mappackUrl: string | null } | { vodUrl: string | null },
    ) =>
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        poolId: pool.id,
        expectedVersion,
        action: "vodUrl" in link ? "pool_showcase_recording" : "pool_mappack",
        ...link,
      });
    await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    await publishPool(pool.id, 1);
    await save(2, { mappackUrl: pack });
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(1);
    const first = "123456789012345679";
    const replacement = "123456789012345680";
    expect(send.mock.calls[0][1]?.method).toBe("POST");
    expect(String(send.mock.calls[0][1]?.body)).toContain(pack);
    send.mockClear();
    await save(3, { vodUrl: video });
    await save(4, { vodUrl: video });
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(url).toMatch(new RegExp("/messages/" + first + "$"));
    expect(init?.method).toBe("PATCH");
    const edit = JSON.parse(String(init?.body));
    expect(edit.embeds[0].description).toContain(pack);
    expect(edit.embeds[0].description).toContain(video);
    expect(edit.allowed_mentions).toEqual({ parse: [] });
    expect(edit.attachments).toEqual([]);

    await save(4, { mappackUrl: null });
    send
      .mockResolvedValueOnce(new Response(null, { status: 404 }))
      .mockImplementation(async () => Response.json({ id: replacement }));
    await drainDiscordMappools(send);
    expect(send.mock.calls.map(([, request]) => request?.method)).toEqual([
      "PATCH",
      "PATCH",
      "POST",
    ]);
    expect(String(send.mock.calls[2][1]?.body)).not.toContain(pack);
    expect(String(send.mock.calls[2][1]?.body)).toContain(video);
    await save(5, { vodUrl: null });
    await drainDiscordMappools(send);
    expect(send.mock.calls[3][0]).toBe(String(url).replace(first, replacement));
    expect(String(send.mock.calls[3][1]?.body)).not.toContain(video);
    await save(6, { mappackUrl: pack });
    await publishPool(pool.id, 7, false);
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(4);
  });
  it("sends one update per slot edit and mentions only linked captains of imminent confirmed fixtures using the pool", async () => {
    await captainNotifications();
    const send = captureDiscord();
    const pool = await create();
    const maps = await mappoolCommand(
      mapper,
      edition.slug,
      await batch(pool.id, 0, "NM1 123\nNM2 456\nHD1 789"),
    );
    const people = [player, referee, admin, mapper];
    const uids = [
      "1234567890123456781",
      "1234567890123456782",
      "1234567890123456783",
    ];
    const sides = await seedCaptainTeams(people, uids);
    const imminent = new Date(Date.now() + 3_600_000);
    const tomorrow = new Date(Date.now() + 25 * 3_600_000);
    const base = {
      editionSlug: edition.slug,
      roundId: pool.roundId,
      timeZone: "UTC",
      label: "Synthetic match",
      homeTeamId: sides[0].id,
      awayTeamId: sides[2].id,
      mappoolId: pool.id,
      publishedAt: new Date(),
      scheduledAt: imminent,
    };
    await db()
      .insert(fixtures)
      .values([
        { ...base, position: 1, awayTeamId: sides[1].id },
        { ...base, position: 2, awayTeamId: sides[3].id },
        { ...base, position: 3, scheduledAt: tomorrow },
        { ...base, position: 4, publishedAt: null },
        { ...base, position: 5, status: "cancelled" },
        { ...base, position: 6, mappoolId: null },
        { ...base, position: 7, homeTeamId: null },
        { ...base, position: 8, scheduledAt: new Date(Date.now() - 60_000) },
      ]);
    await publishPool(pool.id, 1);
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(
      JSON.parse(String(send.mock.calls[0][1]?.body)).allowed_mentions,
    ).toEqual({ parse: [] });
    send.mockClear();

    const nm = maps.entries.filter((entry) => entry.category === "NM");
    await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "reorder",
      poolId: pool.id,
      expectedVersion: 2,
      category: "NM",
      entryIds: nm.map((e) => e.id).reverse(),
    });
    await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "entry_refresh",
      poolId: pool.id,
      expectedVersion: 3,
      entryId: nm[0].id,
    });
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(1);
    const change = JSON.parse(String(send.mock.calls[0][1]?.body));
    expect(change.embeds[0].title).toBe("Mappool updated");
    const detail = JSON.stringify(change.embeds);
    expect(detail).toContain("NM1");
    expect(detail).toContain("NM2");
    expect(detail).not.toContain("HD1");
    expect(change.allowed_mentions.parse).toEqual([]);
    expect(change.allowed_mentions.users.sort()).toEqual(uids.slice(0, 2));
    expect(change.content.split(" ").sort()).toEqual(
      uids.slice(0, 2).map((uid) => `<@${uid}>`),
    );

    await db()
      .update(fixtures)
      .set({ scheduledAt: tomorrow })
      .where(eq(fixtures.roundId, pool.roundId));
    await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 4, 2, "NM", "321"),
      entryId: nm[0].id,
    });
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(2);
    const distant = JSON.parse(String(send.mock.calls[1][1]?.body));
    expect(distant.allowed_mentions).toEqual({ parse: [] });
    expect(JSON.stringify(distant.embeds)).toContain("NM2");
  });
  it("does not backfill publications or changes made while captain notifications are disabled", async () => {
    await captainNotifications(edition.slug, false);
    const pool = await create();
    await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    await publishPool(pool.id, 1);
    await mappoolCommand(mapper, edition.slug, add(pool.id, 2, 2, "NM", "456"));
    await saveDiscordResultSettings(admin, edition.slug, {
      enabled: false,
      proposalsEnabled: true,
      locale: "en",
      expectedRevision: 1,
    });
    const send = captureDiscord();
    await drainDiscordMappools(send);
    expect(send).not.toHaveBeenCalled();
  });
  it("resumes a large set of captain mentions without repeating the first page after a 429", async () => {
    await captainNotifications();
    const pool = await create();
    const maps = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    await publishPool(pool.id, 1);
    const send = captureDiscord();
    await drainDiscordMappools(send);
    send.mockClear();

    const people = Array.from({ length: 82 }, (_, i) => ({
      osuId: 195000 + i,
      username: `Synthetic captain ${i}`,
    }));
    const uids = people.map(
      (_, i) => "15000000000000000" + String(i).padStart(3, "0"),
    );
    await db().insert(users).values(people);
    const sides = await seedCaptainTeams(people, uids);
    const kickoff = new Date(Date.now() + 3_600_000);
    await db()
      .insert(fixtures)
      .values(
        Array.from({ length: sides.length / 2 }, (_, i) => ({
          editionSlug: edition.slug,
          roundId: pool.roundId,
          mappoolId: pool.id,
          position: i + 1,
          label: `Synthetic match ${i + 1}`,
          timeZone: "UTC",
          homeTeamId: sides[2 * i].id,
          awayTeamId: sides[2 * i + 1].id,
          publishedAt: new Date(),
          scheduledAt: kickoff,
        })),
      );
    await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 2, 1, "NM", "456"),
      entryId: maps.entries[0].id,
    });
    send
      .mockResolvedValueOnce(Response.json({ id: "123456789012345679" }))
      .mockResolvedValueOnce(
        Response.json({ retry_after: 3600 }, { status: 429 }),
      );
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(2);
    await db()
      .update(discordMappoolDeliveries)
      .set({ nextAttemptAt: new Date(0) })
      .where(eq(discordMappoolDeliveries.poolId, pool.id));
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(3);
    const [first, limited, retried] = send.mock.calls.map(([, init]) =>
      JSON.parse(String(init?.body)),
    );
    expect(limited).toEqual(retried);
    for (const page of [first, retried]) {
      expect(page.content.length).toBeLessThanOrEqual(2000);
      expect(page.allowed_mentions.parse).toEqual([]);
      expect(page.content.split(" ")).toEqual(
        page.allowed_mentions.users.map((uid: string) => `<@${uid}>`),
      );
    }
    expect(
      [
        ...first.allowed_mentions.users,
        ...retried.allowed_mentions.users,
      ].sort(),
    ).toEqual(uids);
    expect(first.embeds[0].description).toContain("NM1");
    expect(retried.embeds[0].description).not.toContain("NM1");
  });
  it("drops a superseded slot replacement when a rate-limited delivery becomes due again", async () => {
    await captainNotifications();
    const pool = await create();
    const maps = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    await publishPool(pool.id, 1);
    const send = captureDiscord();
    await drainDiscordMappools(send);
    send.mockClear();

    const replace = (version: number, beatmap: string) =>
      mappoolCommand(mapper, edition.slug, {
        ...add(pool.id, version, 1, "NM", beatmap),
        entryId: maps.entries[0].id,
      });
    await replace(2, "456");
    send.mockResolvedValueOnce(
      Response.json({ retry_after: 3600 }, { status: 429 }),
    );
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(1);
    await replace(3, "789");
    await db()
      .update(discordMappoolDeliveries)
      .set({ nextAttemptAt: new Date(0) })
      .where(eq(discordMappoolDeliveries.poolId, pool.id));
    await drainDiscordMappools(send);
    await drainDiscordMappools(send);
    expect(send).toHaveBeenCalledTimes(2);
    const latest = JSON.parse(String(send.mock.calls[1][1]?.body));
    expect(JSON.stringify(latest.embeds)).toContain("789");
  });
  it("imports directly from explicit slots and saves official mod snapshots", async () => {
    const pool = await create();
    const payload = {
      ...confirm,
      action: "batch_import",
      poolId: pool.id,
      expectedVersion: 0,
      category: null,
      text: "NM6\nFM1\nHR1 456\nDT1 789",
    };
    await expect(
      mappoolCommand(mapper, edition.slug, { ...payload, text: "456" }),
    ).rejects.toThrow("Choose a destination category");
    expect(fetchBeatmaps).not.toHaveBeenCalled();
    const { entries, pools } = await mappoolCommand(
      mapper,
      edition.slug,
      payload,
    );
    expect(pools[0].version).toBe(1);
    expect(entries).toHaveLength(2);
    expect(fetchBeatmaps).toHaveBeenCalledWith([456, 789]);
    for (const entry of entries) {
      expect(entry.metadata.attributes).toMatchObject({
        configuration: entry.category,
        stars: 6.75,
        maxCombo: 1234,
      });
      expect(entry.metadata.difficultySnapshot).toMatchObject({
        beatmapId: entry.beatmapId,
        base: { stars: 4.5 },
        variants: { [entry.category]: { stars: 6.75 } },
      });
    }
    expect(
      (await auditEvents()).filter((event) => event.action === "batch_import"),
    ).toHaveLength(1);
  });
  it("saves one atomic batch revision and audit, rejects stale/colliding/forged requests", async () => {
    const pool = await create();
    const payload = await batch(
      pool.id,
      0,
      "NM1\nFM1\n123\nHD1 123\nHR1 123\nDT1 123\nTB 123",
    );
    expect(payload.rows[0]).toMatchObject({
      category: "NM",
      position: 1,
      beatmap: "123",
    });
    expect(
      new Set(payload.rows.map((row) => row.expectedMetadataFingerprint)).size,
    ).toBe(4);
    const save = async () => {
      const response = await post(
        changeRoute,
        changeMappoolWrite.path,
        payload,
      );
      if (response.ok) {
        const body = await response.json();
        expect(
          extendedSchemas[changeMappoolWrite.response.readResource].parse(body),
        ).toEqual(body);
      }
      return response.status;
    };
    const outcomes = await Promise.all([save(), save()]);
    expect(outcomes.sort()).toEqual([200, 409]);
    const { entries } = await mappoolWorkspace(mapper, edition.slug);
    expect(entries).toHaveLength(5);
    for (const entry of entries) {
      expect(entry.metadata.stars).toBe(4.5);
      if (
        entry.category === "HD" ||
        entry.category === "HR" ||
        entry.category === "DT"
      )
        expect(entry.metadata.attributes).toMatchObject({
          configuration: entry.category,
          mods: [entry.category],
          stars: 6.75,
          maxCombo: 1234,
        });
      else expect(entry.metadata.attributes).toBeUndefined();
    }
    expect(
      (await auditEvents()).filter((e) => e.action === "batch_import"),
    ).toHaveLength(1);
    await expect(
      mappoolCommand(mapper, edition.slug, { ...payload, expectedVersion: 1 }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...payload,
        expectedVersion: 1,
        rows: [
          {
            ...payload.rows[0],
            position: 2,
            expectedMetadataFingerprint: "b".repeat(64),
          },
        ],
      }),
    ).rejects.toMatchObject({ status: 409 });
    const p = await previewMappoolBatch(mapper, edition.slug, {
      poolId: pool.id,
      expectedVersion: 1,
      text: "NM1 789",
    });
    expect(p.rows[0].error).toContain("exists");
  });
  it("rechecks a selection lock after lookup and permits settings updates once published", async () => {
    const pool = await create();
    const saved = await mappoolCommand(mapper, edition.slug, add(pool.id, 0));
    const payload = await batch(pool.id, 1, "HD1 456");
    const before = await auditEvents();
    const selectionLockedAt = new Date();
    const lookup = vi.mocked(fetchBeatmaps).getMockImplementation()!;
    vi.mocked(fetchBeatmaps).mockImplementationOnce(async (ids) => {
      const snapshots = await lookup(ids);
      await db().transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL lock_timeout = '1s'`);
        await tx
          .update(mappools)
          .set({ selectionLockedAt })
          .where(eq(mappools.id, pool.id));
      });
      return snapshots;
    });

    await expect(
      mappoolCommand(mapper, edition.slug, payload),
    ).rejects.toMatchObject({ status: 409 });
    const stored = await mappoolWorkspace(mapper, edition.slug);
    expect(stored.pools[0]).toMatchObject({ version: 1, selectionLockedAt });
    expect(stored.entries).toEqual(saved.entries);
    expect(await auditEvents()).toEqual(before);
    expect(await publicMappools(edition.slug, pool.id)).toEqual([]);

    const settings = {
      ...confirm,
      action: "pool_settings",
      poolId: pool.id,
      expectedVersion: 1,
      name: "Synthetic published settings",
    };
    await expect(
      mappoolCommand(mapper, edition.slug, settings),
    ).rejects.toMatchObject({ status: 409 });
    const released = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: 1,
      published: true,
    });
    const updated = await mappoolCommand(mapper, edition.slug, {
      ...settings,
      expectedVersion: released.pools[0].version,
    });
    const [published] = await publicMappools(edition.slug, pool.id);
    expect(published).toMatchObject({
      name: settings.name,
      fmMode: "free_mod",
      fmRestrictions: "",
    });
    expect(updated.pools[0]).toMatchObject({
      publishedAt: released.pools[0].publishedAt,
      selectionLockedAt,
    });
    expect(published.entries.map((entry) => entry.id)).toEqual(
      saved.entries.map((entry) => entry.id),
    );
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "entry_remove",
        poolId: pool.id,
        expectedVersion: updated.pools[0].version,
        entryId: saved.entries[0].id,
      }),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("resolves plain imports on the server, rejects forged slots before lookup and protects stale previews", async () => {
    const pool = await create();
    const first = await batch(
      pool.id,
      0,
      "123\nhttps://osu.ppy.sh/beatmaps/456\nhttps://osu.ppy.sh/beatmapsets/42#osu/789",
    );
    expect(first.rows.map((r) => r.position)).toEqual([1, 2, 3]);
    await mappoolCommand(mapper, edition.slug, first);
    const next = await batch(pool.id, 1, "42\n43\n44");
    expect(next.rows.map((r) => r.position)).toEqual([4, 5, 6]);
    vi.mocked(fetchBeatmaps).mockClear();
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...next,
        rows: next.rows.map((r, i) => ({ ...r, position: i + 7 })),
      }),
    ).rejects.toMatchObject({ status: 409 });
    expect(fetchBeatmaps).not.toHaveBeenCalled();
    await mappoolCommand(mapper, edition.slug, next);
    await expect(
      mappoolCommand(mapper, edition.slug, next),
    ).rejects.toMatchObject({ status: 409 });
    const bad = await previewMappoolBatch(mapper, edition.slug, {
      poolId: pool.id,
      expectedVersion: 2,
      category: "NM",
      text: "123\nhttps://osu.ppy.sh/beatmaps/123",
    });
    expect(bad.rows.every((r) => r.error && !r.snapshot)).toBe(true);
    expect((await mappoolWorkspace(mapper, edition.slug)).entries).toHaveLength(
      6,
    );
  });
  it("inserts into occupied slots atomically, normalizes only the destination and preserves metadata", async () => {
    const pool = await create();
    await db()
      .insert(mappoolEntries)
      .values([
        ...[1, 2, 3, 4, 5].map((i) => ({
          poolId: pool.id,
          category: "NM" as const,
          position: i * 2,
          beatmapId: i,
          metadata,
        })),
        {
          poolId: pool.id,
          category: "HD" as const,
          position: 7,
          beatmapId: 99,
          metadata,
        },
      ]);
    const original = (await mappoolWorkspace(mapper, edition.slug)).entries;
    const nm = original.filter((e) => e.category === "NM");
    const payload = {
      ...confirm,
      action: "batch_move",
      poolId: pool.id,
      expectedVersion: 0,
      category: "NM",
      position: 2,
      entryIds: [nm[4].id],
    };
    const outcomes = await Promise.allSettled([
      mappoolCommand(mapper, edition.slug, payload),
      mappoolCommand(admin, edition.slug, { ...payload, position: 1 }),
    ]);
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.find((r) => r.status === "rejected")).toMatchObject({
      reason: { status: 409 },
    });
    const winner = outcomes.find(
      (r) => r.status === "fulfilled",
    )! as PromiseFulfilledResult<Awaited<ReturnType<typeof mappoolCommand>>>;
    let data = winner.value;
    expect(data.entries.find((e) => e.category === "HD")).toEqual(
      original.find((e) => e.category === "HD"),
    );
    expect(
      data.entries.filter((e) => e.category === "NM").map((e) => e.position),
    ).toEqual([1, 2, 3, 4, 5]);
    const resultIds = data.entries
      .filter((e) => e.category === "NM")
      .map((e) => e.id);
    expect(resultIds).toEqual(
      outcomes[0].status === "fulfilled"
        ? [nm[0].id, nm[4].id, nm[1].id, nm[2].id, nm[3].id]
        : [nm[4].id, ...nm.slice(0, 4).map((e) => e.id)],
    );
    for (const entry of data.entries)
      expect(entry.metadata).toEqual(
        original.find((e) => e.id === entry.id)!.metadata,
      );
    const events = (await auditEvents()).filter(
      (e) => e.action === "batch_move",
    );
    expect(events).toHaveLength(1);
    expect(events[0].actorId).toBe(
      outcomes[0].status === "fulfilled" ? mapper.osuId : admin.osuId,
    );
    data = await mappoolCommand(mapper, edition.slug, {
      ...payload,
      expectedVersion: 1,
      category: "HD",
      position: 1,
      entryIds: [nm[4].id],
    });
    expect(
      data.entries.filter((e) => e.category === "HD").map((e) => e.beatmapId),
    ).toEqual([5, 99]);
    expect(
      data.entries.filter((e) => e.category === "HD").map((e) => e.position),
    ).toEqual([1, 2]);
    await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: 2,
      published: true,
    });
    expect(
      (await publicMappools(edition.slug, pool.id))[0].entries
        .filter((e) => e.category === "HD")
        .map((e) => e.beatmapId),
    ).toEqual([5, 99]);
    await mappoolCommand(mapper, edition.slug, {
      ...payload,
      expectedVersion: 3,
    });
    expect(
      (await publicMappools(edition.slug, pool.id))[0].publishedAt,
    ).not.toBeNull();
  });
  it("rolls back an occupied insertion when its audit fails and rejects locked/cross-edition reorder", async () => {
    const pool = await create();
    await mappoolCommand(
      mapper,
      edition.slug,
      await batch(pool.id, 0, "NM1 123\nNM2 456"),
    );
    const original = (await mappoolWorkspace(mapper, edition.slug)).entries;
    const payload = {
      ...confirm,
      action: "batch_move",
      poolId: pool.id,
      expectedVersion: 1,
      category: "NM",
      position: 1,
      entryIds: [original[1].id],
    };
    await db().execute(
      sql`CREATE FUNCTION oclr_test_fail_move() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic reorder audit failure'; END $$`,
    );
    try {
      await db().execute(
        sql`CREATE TRIGGER oclr_test_fail_move BEFORE INSERT ON mappool_events FOR EACH ROW EXECUTE FUNCTION oclr_test_fail_move()`,
      );
      await expect(
        mappoolCommand(mapper, edition.slug, payload),
      ).rejects.toThrow();
      const current = await mappoolWorkspace(mapper, edition.slug);
      expect(current.entries).toEqual(original);
      expect(current.pools[0].version).toBe(1);
    } finally {
      await db().execute(sql`DROP FUNCTION oclr_test_fail_move() CASCADE`);
    }
    const reorder = {
      ...confirm,
      action: "reorder",
      poolId: pool.id,
      expectedVersion: 1,
      category: "NM",
      entryIds: original.map((e) => e.id).reverse(),
    };
    for (const actor of [referee, player])
      await expect(
        mappoolCommand(actor, edition.slug, reorder),
      ).rejects.toMatchObject({ status: 403 });
    await expect(
      mappoolCommand(admin, "other-test-cup", reorder),
    ).rejects.toMatchObject({ status: 404 });
    await db()
      .update(mappools)
      .set({ lockedAt: new Date() })
      .where(eq(mappools.id, pool.id));
    await expect(
      mappoolCommand(mapper, edition.slug, reorder),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (await auditEvents()).filter(
        (e) => e.action === "batch_move" || e.action === "reorder",
      ),
    ).toHaveLength(0);
  });
  it("rolls back every row and its audit on lookup, collision or audit failure", async () => {
    const pool = await create();
    const payload = await batch(pool.id);
    vi.mocked(fetchBeatmaps).mockResolvedValueOnce(
      new Map([[123, new HttpError(502, "Synthetic outage")]]),
    );
    await expect(
      mappoolCommand(mapper, edition.slug, payload),
    ).rejects.toMatchObject({ status: 502 });
    vi.mocked(osuApi).mockRejectedValueOnce(
      new HttpError(502, "Synthetic attributes outage"),
    );
    const preview = await previewMappoolBatch(mapper, edition.slug, {
      poolId: pool.id,
      expectedVersion: 0,
      category: "DT",
      // Avoid maps enriched earlier in this file so the mocked failure runs.
      text: "790",
    });
    expect(preview.rows[0]).toMatchObject({
      category: "DT",
      error: "Synthetic attributes outage",
    });
    expect(preview.rows[0].snapshot?.metadata.attributes).toBeUndefined();
    const lookup = vi.mocked(fetchBeatmaps).getMockImplementation()!;
    vi.mocked(fetchBeatmaps).mockImplementationOnce(async (ids) => {
      const snapshots = await lookup(ids);
      const snapshot = snapshots.get(456);
      if (snapshot && !(snapshot instanceof HttpError))
        snapshots.set(456, { ...snapshot, fingerprint: "b".repeat(64) });
      return snapshots;
    });
    vi.mocked(osuApi).mockRejectedValueOnce(
      new HttpError(502, "Synthetic attributes outage"),
    );
    await expect(
      mappoolCommand(mapper, edition.slug, payload),
    ).rejects.toMatchObject({
      status: 502,
      message: "Synthetic attributes outage",
    });
    expect((await mappoolWorkspace(mapper, edition.slug)).entries).toEqual([]);
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).pools[0].version,
    ).toBe(0);
    await db().execute(
      sql`CREATE FUNCTION oclr_test_fail_batch() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic batch audit failure'; END $$`,
    );
    try {
      await db().execute(
        sql`CREATE TRIGGER oclr_test_fail_batch BEFORE INSERT ON mappool_events FOR EACH ROW EXECUTE FUNCTION oclr_test_fail_batch()`,
      );
      await expect(
        mappoolCommand(mapper, edition.slug, payload),
      ).rejects.toThrow();
      expect((await mappoolWorkspace(mapper, edition.slug)).entries).toEqual(
        [],
      );
      expect(
        (await auditEvents()).filter((e) => e.action === "batch_import"),
      ).toHaveLength(0);
    } finally {
      await db().execute(sql`DROP FUNCTION oclr_test_fail_batch() CASCADE`);
    }
  });
  it("moves, renumbers, refreshes and removes selected maps atomically while protecting published pools", async () => {
    const pool = await create();
    let data = await mappoolCommand(mapper, edition.slug, await batch(pool.id));
    const ids = data.entries.map((e) => e.id);
    const command = (action: string, extra: object = {}) =>
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action,
        poolId: pool.id,
        expectedVersion: data.pools[0].version,
        entryIds: ids,
        ...extra,
      });
    data = await command("batch_move", { category: "DT", position: 1 });
    expect(data.entries.map((e) => e.position)).toEqual([1, 2]);
    expect(data.entries.every((e) => e.category === "DT")).toBe(true);
    await db()
      .update(mappoolEntries)
      .set({ metadataFetchedAt: new Date() })
      .where(eq(mappoolEntries.poolId, pool.id));
    await expect(command("batch_refresh")).rejects.toMatchObject({
      status: 429,
    });
    await db()
      .update(mappoolEntries)
      .set({ metadataFetchedAt: new Date(0) })
      .where(eq(mappoolEntries.poolId, pool.id));
    data = await command("batch_refresh");
    expect(data.pools[0].version).toBe(3);
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: 3,
      published: true,
    });
    await expect(command("batch_remove")).rejects.toMatchObject({
      status: 409,
    });
    expect(
      (await publicMappools(edition.slug, pool.id))[0].entries,
    ).toHaveLength(2);
    data = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: pool.id,
      expectedVersion: data.pools[0].version,
      published: false,
    });
    data = await command("batch_remove");
    expect(data.entries).toEqual([]);
  });
  it("persists explicit attributes, preserves them on refresh failure and leaves FM/TB unconfigured", async () => {
    vi.mocked(fetchBeatmap).mockImplementation(async (id) => ({
      beatmapId: id,
      metadata: { ...metadata, mode: "osu", ar: 9, od: 8, cs: 4, hp: null },
      fetchedAt: new Date().toISOString(),
      fingerprint: "d".repeat(64),
    }));
    vi.mocked(osuApi)
      .mockReset()
      .mockResolvedValue({
        attributes: { star_rating: 6.75, max_combo: 1234, approach_rate: 10.3 },
      });
    const pool = await create();
    const preview = await previewBeatmap(mapper, edition.slug, {
      beatmap: "123",
      difficultyConfiguration: "DT",
    });
    let data = await mappoolCommand(mapper, edition.slug, {
      ...add(pool.id, 0),
      difficultyConfiguration: "DT",
      expectedMetadataFingerprint: preview.fingerprint,
    });
    expect(data.entries[0].metadata).toEqual(preview.metadata);
    expect(data.entries[0].metadata).toMatchObject({
      stars: 4.5,
      bpm: 180,
      attributes: { configuration: "DT", stars: 6.75 },
    });
    const entry = data.entries[0];
    data = await mappoolCommand(
      mapper,
      edition.slug,
      add(pool.id, 1, 1, "TB", "456"),
    );
    expect(
      data.entries.find((e) => e.category === "TB")?.metadata.attributes,
    ).toBeUndefined();
    await db()
      .update(mappoolEntries)
      .set({ metadataFetchedAt: new Date(0) })
      .where(eq(mappoolEntries.id, entry.id));
    vi.mocked(fetchBeatmap).mockResolvedValue({
      beatmapId: 123,
      metadata: { ...metadata, mode: "osu", title: "Changed provider map" },
      fetchedAt: new Date().toISOString(),
      fingerprint: "e".repeat(64),
    });
    vi.mocked(osuApi).mockRejectedValue(
      new HttpError(502, "Synthetic attributes outage"),
    );
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "entry_refresh",
        poolId: pool.id,
        expectedVersion: 2,
        entryId: entry.id,
      }),
    ).rejects.toMatchObject({ status: 502 });
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).entries.find(
        (e) => e.id === entry.id,
      )?.metadata,
    ).toEqual(entry.metadata);
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).pools[0].version,
    ).toBe(2);
  });
  it("rejects maps from another ruleset only when the round explicitly configures one", async () => {
    const pool = await create();
    await db()
      .update(tournamentRounds)
      .set({ scoringRules: syntheticScoringRules })
      .where(eq(tournamentRounds.id, pool.roundId));
    vi.mocked(fetchBeatmap).mockResolvedValue({
      beatmapId: 123,
      metadata: { ...metadata, mode: "taiko" },
      fetchedAt: new Date().toISOString(),
      fingerprint: "a".repeat(64),
    });
    expect(
      (
        await previewMappoolBatch(mapper, edition.slug, {
          poolId: pool.id,
          expectedVersion: 0,
          text: "NM1 123",
        })
      ).rows[0].error,
    ).toContain("ruleset");
    await expect(
      mappoolCommand(mapper, edition.slug, add(pool.id, 0)),
    ).rejects.toMatchObject({ status: 400 });
    expect((await mappoolWorkspace(mapper, edition.slug)).entries).toEqual([]);
  });

  it("deletes empty and populated draft pools while preserving round, workbench candidates, and audit history", async () => {
    const emptyPool = await create();
    const afterEmptyDelete = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_delete",
      poolId: emptyPool.id,
      expectedVersion: emptyPool.version,
    });
    expect(afterEmptyDelete.pools.some((p) => p.id === emptyPool.id)).toBe(
      false,
    );
    expect(
      afterEmptyDelete.rounds.some((r) => r.id === emptyPool.roundId),
    ).toBe(true);

    const populatedWorkspace = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_create",
      roundId: emptyPool.roundId,
      name: "Populated Draft",
    });
    const populatedPool = populatedWorkspace.pools.find(
      (p) => p.name === "Populated Draft",
    )!;
    const withMap = await mappoolCommand(
      mapper,
      edition.slug,
      add(populatedPool.id, populatedPool.version, 1, "NM", "123"),
    );
    const updatedPool = withMap.pools.find((p) => p.id === populatedPool.id)!;

    const [candidate] = await db()
      .insert(mappoolCandidates)
      .values({
        editionSlug: edition.slug,
        beatmapId: 123,
        category: "NM",
        authorId: mapper.osuId,
        authorName: mapper.username,
        metadata,
        metadataFetchedAt: new Date(),
      })
      .returning();
    await db().insert(mappoolSlotComments).values({
      editionSlug: edition.slug,
      poolId: updatedPool.id,
      category: "NM",
      position: 1,
      requestId: randomUUID(),
      authorId: mapper.osuId,
      authorName: mapper.username,
      body: "Slot note before draft deletion",
    });
    await db().insert(mappoolSlotBackups).values({
      editionSlug: edition.slug,
      poolId: updatedPool.id,
      category: "NM",
      position: 1,
      beatmapId: 456,
      metadata,
      addedById: mapper.osuId,
      addedByName: mapper.username,
    });

    const eventsBefore = await auditEvents();
    const afterPopulatedDelete = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_delete",
      poolId: updatedPool.id,
      expectedVersion: updatedPool.version,
    });

    expect(
      afterPopulatedDelete.pools.some((p) => p.id === updatedPool.id),
    ).toBe(false);
    expect(
      afterPopulatedDelete.entries.some((e) => e.poolId === updatedPool.id),
    ).toBe(false);
    expect(
      afterPopulatedDelete.rounds.some((r) => r.id === updatedPool.roundId),
    ).toBe(true);
    expect(
      await db()
        .select()
        .from(mappoolCandidates)
        .where(eq(mappoolCandidates.id, candidate.id)),
    ).toHaveLength(1);

    const eventsAfter = await auditEvents();
    expect(eventsAfter.length).toBe(eventsBefore.length + 1);
    const deleteEvent = eventsAfter.at(-1)!;
    expect(deleteEvent.action).toBe("pool_delete");
    expect(deleteEvent.poolId).toBeNull();
    expect(deleteEvent.after).toEqual({ id: updatedPool.id, deleted: true });
    expect(
      (deleteEvent.before as { entries: unknown[]; slotCommentCount: number; slotBackupCount: number })
        .entries,
    ).toHaveLength(1);
    expect(
      (deleteEvent.before as { slotCommentCount: number; slotBackupCount: number })
        .slotCommentCount,
    ).toBe(1);
    expect(
      (deleteEvent.before as { slotCommentCount: number; slotBackupCount: number })
        .slotBackupCount,
    ).toBe(1);
  });

  it("enforces permissions, version, state, fixture, result, and replay guards when deleting a draft pool", async () => {
    const pool = await create();
    const withMap = await mappoolCommand(
      mapper,
      edition.slug,
      add(pool.id, pool.version, 1, "NM", "123"),
    );
    const current = withMap.pools.find((p) => p.id === pool.id)!;
    const entry = withMap.entries.find((e) => e.poolId === pool.id)!;

    // Permission check (edition-scoped manage_mappools required)
    await expect(
      mappoolCommand(referee, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: current.id,
        expectedVersion: current.version,
      }),
    ).rejects.toMatchObject({ status: 403 });

    // Stale version rejected
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: current.id,
        expectedVersion: 0,
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Published pool rejected
    const published = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: current.id,
      expectedVersion: current.version,
      published: true,
    });
    const publishedPool = published.pools.find((p) => p.id === current.id)!;
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: publishedPool.id,
        expectedVersion: publishedPool.version,
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Unpublish, then test selection lock and completed-fixture lock
    const unpublished = await mappoolCommand(mapper, edition.slug, {
      ...confirm,
      action: "pool_publish",
      poolId: publishedPool.id,
      expectedVersion: publishedPool.version,
      published: false,
    });
    const draftAgain = unpublished.pools.find((p) => p.id === current.id)!;
    const selectionLocked = await mappoolCommand(admin, edition.slug, {
      ...confirm,
      action: "pool_selection_lock",
      poolId: draftAgain.id,
      expectedVersion: draftAgain.version,
      locked: true,
    });
    const selectionLockedPool = selectionLocked.pools.find(
      (p) => p.id === current.id,
    )!;
    await expect(
      mappoolCommand(admin, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: selectionLockedPool.id,
        expectedVersion: selectionLockedPool.version,
      }),
    ).rejects.toMatchObject({ status: 409 });

    const unlocked = await mappoolCommand(admin, edition.slug, {
      ...confirm,
      action: "pool_selection_lock",
      poolId: selectionLockedPool.id,
      expectedVersion: selectionLockedPool.version,
      locked: false,
    });
    const unlockedPool = unlocked.pools.find((p) => p.id === current.id)!;

    await db()
      .update(mappools)
      .set({ lockedAt: new Date() })
      .where(eq(mappools.id, unlockedPool.id));
    await expect(
      mappoolCommand(admin, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: unlockedPool.id,
        expectedVersion: unlockedPool.version,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await db()
      .update(mappools)
      .set({ lockedAt: null })
      .where(eq(mappools.id, unlockedPool.id));

    // Fixture reference rejected
    const [fixtureRow] = await db()
      .insert(fixtures)
      .values({
        editionSlug: edition.slug,
        roundId: unlockedPool.roundId,
        label: "GS-1",
        timeZone: "UTC",
        position: 1,
        mappoolId: unlockedPool.id,
      })
      .returning();
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: unlockedPool.id,
        expectedVersion: unlockedPool.version,
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Result revision reference rejected even after fixture detaches mappoolId
    await db()
      .insert(matchResults)
      .values({
        fixtureId: fixtureRow.id,
        state: "draft",
        version: 1,
        currentRevision: 1,
      });
    await db()
      .insert(resultRevisions)
      .values({
        fixtureId: fixtureRow.id,
        revision: 1,
        createdBy: admin.osuId,
        proposal: {
          poolSnapshot: { poolId: unlockedPool.id },
        },
      });
    await db()
      .update(fixtures)
      .set({ mappoolId: null })
      .where(eq(fixtures.id, fixtureRow.id));
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: unlockedPool.id,
        expectedVersion: unlockedPool.version,
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Replay attachment rejected once fixture/result references are gone
    await db()
      .delete(resultRevisions)
      .where(eq(resultRevisions.fixtureId, fixtureRow.id));
    await db()
      .delete(matchResults)
      .where(eq(matchResults.fixtureId, fixtureRow.id));
    await db().delete(fixtures).where(eq(fixtures.id, fixtureRow.id));
    await db().insert(mappoolReplays).values({
      entryId: entry.id,
      sha256: "b".repeat(64),
      filename: "test.osr",
      size: 128,
      uploaderId: admin.osuId,
      uploaderName: admin.username,
      summary: {
        format: "stable",
        mode: "osu",
        version: 20240101,
        beatmapMd5: "a".repeat(32),
        playerName: "Synthetic Player",
        mods: 0,
      },
    });
    await expect(
      mappoolCommand(mapper, edition.slug, {
        ...confirm,
        action: "pool_delete",
        poolId: unlockedPool.id,
        expectedVersion: unlockedPool.version,
      }),
    ).rejects.toMatchObject({ status: 409 });

    // Still intact in workspace after every rejected attempt
    expect(
      (await mappoolWorkspace(mapper, edition.slug)).pools.some(
        (p) => p.id === unlockedPool.id,
      ),
    ).toBe(true);
  });
});
