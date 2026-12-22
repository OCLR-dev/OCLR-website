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
  matchResults,
  editionEvents,
  fixtures,
  registrations,
  teams,
  mappools,
} from "../../src/db/schema";
import {
  seasonArchivePreview,
  seasonArchiveDifferences,
} from "../../src/lib/season-archive";
import {
  publicPlayerDirectoryModel,
  publicTournamentModel,
} from "../../src/lib/public-read-models";
import {
  publicCompetition,
  publicFixtureForPage,
} from "../../src/lib/public-competition";
import { publicNews } from "../../src/lib/public-news";
import { publicMappools } from "../../src/lib/mappool-reads";
import { publicAwards } from "../../src/lib/award-reads";
import { publicSeasonPerformance } from "../../src/lib/public-season-performance";
import { publishedTeams } from "../../src/lib/team-reads";
import { switchSeasonArchive } from "../../src/lib/season-archive-switch";
import { assertOperationalEdition } from "../../src/lib/archive-guard";
import { ratingDirectory } from "../../src/lib/rating-directory";
import { publicPlayerIdGroups } from "../../src/lib/public-player-ids";
import { readApiRoute } from "../../src/lib/read-api";
import { apiError } from "../../src/lib/http";
import { withReadChannel } from "../../src/lib/read-channel";
import { assertTestDatabase } from "../database";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { seedAwardReview } from "../fixtures/awards";

const url = process.env.TEST_DATABASE_URL;
const slug = edition.slug;
describe.skipIf(!url)("operational season archive", () => {
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", "https://example.test");
    vi.stubEnv("ADMIN_OSU_IDS", "113001");
  });
  beforeEach(async () => {
    await db().execute(sql`TRUNCATE edition_state,users CASCADE`);
    await seedEditions();
    await db()
      .insert(users)
      .values([
        { osuId: 113001, username: "Synthetic Admin" },
        { osuId: 113002, username: "Synthetic Referee" },
      ]);
    await seedAwardReview(113001, 113002);
    await seedEditions([
      {
        ...edition,
        status: "completed",
        registration: null,
        seasonSettings: { ratingRefresh: true },
      },
    ]);
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  it("pins the approved publication, keeping pending registrations and private answers out of the release", async () => {
    const audit = await db().select().from(editionEvents);
    const first = await seasonArchivePreview(slug, 0);
    expect(first.issues).toEqual([]);
    expect(first.manifest).toMatchObject({
      players: { count: 6 },
      teams: { count: 2 },
      games: { count: 6 },
      scores: { count: 24 },
      results: { count: 1 },
    });
    expect(first.links.players.map((p) => p.osuId)).not.toContain(1130002);
    expect(JSON.stringify(first)).not.toMatch(
      /SYNTHETIC_PRIVATE_CONTACT|SYNTHETIC_INTERNAL_REASON/,
    );
    expect(await seasonArchivePreview(slug, 0)).toEqual(first);
    await expect(seasonArchivePreview(slug, 1)).rejects.toThrow(
      /specified revision/,
    );
    expect(await db().select().from(editionEvents)).toHaveLength(audit.length);
    await db()
      .update(matchResults)
      .set({ publishedAt: null, publishedRevision: null });
    const changed = await seasonArchivePreview(slug, 0);
    expect(changed.ready).toBe(false);
    expect(changed.digest).not.toBe(first.digest);
    expect(changed.links.results).toEqual([]);
    expect(changed.links.games).toEqual([]);
    expect(seasonArchiveDifferences(first, first)).toEqual([]);
    expect(seasonArchiveDifferences(changed, first)).toContainEqual({
      section: "games",
      before: first.manifest.games,
      after: changed.manifest.games,
    });
    expect(() =>
      seasonArchiveDifferences(first, { ...first, revision: 1 }),
    ).toThrow(/digest/);
  });
  it("seals once, preserves public reads and releases the same source on audited restore", async () => {
    const preview = await seasonArchivePreview(slug, 0);
    const id = preview.links.fixtures[0].id;
    const getPlayers = async () => {
      const response = await readApiRoute(
        new Request(`https://example.test/api/v1/tournaments/${slug}/players`),
      );
      expect(response.status).toBe(200);
      return (await response.json()).data;
    };
    const current = async () => ({
      api: await getPlayers(),
      edition: await publicTournamentModel(slug),
      directory: await publicPlayerDirectoryModel(slug),
      teams: await publishedTeams(slug),
      pools: await publicMappools(slug),
      schedule: await publicCompetition(slug),
      match: await publicFixtureForPage(slug, id),
      scores: await publicSeasonPerformance(slug, db()),
      awards: await publicAwards(slug),
      news: await publicNews(new Date("2026-12-21T00:00:00Z")),
    });
    const before = await current();
    const people = preview.links.players.map((p) => p.osuId);
    expect([...(await ratingDirectory()).current]).toEqual(people);
    expect(before.match?.result?.revision).toBe(1);
    const seal = () => switchSeasonArchive("seal", slug, 0, preview.digest);
    await expect(withReadChannel(seal)).rejects.toThrow(/read-only/);
    await expect(
      switchSeasonArchive("seal", slug, 0, "0".repeat(64)),
    ).rejects.toThrow(/differs/);
    const changes = await Promise.all([seal(), seal()]);
    expect(changes.filter((c) => c.changed)).toHaveLength(1);
    await expect(assertOperationalEdition(slug, db())).rejects.toMatchObject({
      status: 409,
    });
    const error = await db()
      .update(fixtures)
      .set({ publishedAt: null })
      .catch((e) => apiError(e));
    expect(error).toMatchObject({ status: 409 });
    await expect(
      db().update(matchResults).set({ publishedAt: null }),
    ).rejects.toThrow();
    await expect(
      db().update(teams).set({ rosterPublished: false }),
    ).rejects.toThrow();
    await expect(
      db().update(registrations).set({ status: "withdrawn" }),
    ).rejects.toThrow();
    const [f] = await db().select().from(fixtures);
    await expect(
      db().insert(mappools).values({
        roundId: f.roundId,
        editionSlug: slug,
        name: "Blocked draft",
      }),
    ).rejects.toThrow();
    await expect(
      switchSeasonArchive("restore", slug, 0, "0".repeat(64)),
    ).rejects.toThrow(/different/);
    await seedEditions([
      { ...edition, slug: "unrelated-cup", published: false },
    ]);
    expect(await current()).toEqual(before);
    expect(await ratingDirectory()).toMatchObject({
      current: new Set(),
      historicalIds: people,
    });
    expect((await publicPlayerIdGroups()).historicalIds).toEqual(people);
    expect(
      await switchSeasonArchive("restore", slug, 0, preview.digest),
    ).toMatchObject({ changed: true });
    expect(await seasonArchivePreview(slug, 0)).toEqual(preview);
    await assertOperationalEdition(slug, db());
    expect([...(await ratingDirectory()).current]).toEqual(people);
    const audit = await db()
      .select()
      .from(editionEvents)
      .where(sql`kind like 'season_archive_%'`);
    expect(audit.map((a) => a.kind).sort()).toEqual([
      "season_archive_restored",
      "season_archive_sealed",
    ]);
    await db()
      .update(fixtures)
      .set({ label: "Changed after restore" })
      .where(eq(fixtures.id, id));
    await expect(seal()).rejects.toThrow(/differs/);
  });
});
