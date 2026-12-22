import {
  beforeAll,
  beforeEach,
  afterAll,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import { users, matchResults, editionEvents } from "../../src/db/schema";
import { seasonArchivePreview } from "../../src/lib/season-archive";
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
      { ...edition, status: "completed", registration: null },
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
  });
});
