import { publicFixture } from "../../src/lib/public-competition";
import { readApiRoute } from "../../src/lib/read-api";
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
import { users, fixtures, matchResults, teams } from "../../src/db/schema";
import {
  publicMatchRating,
  matchRatingWorkspace,
  publicSeasonSeries,
} from "../../src/lib/ratings";
import { ratingReadContracts } from "../../src/lib/rating-read-contracts";
import { calculateRatingV4, maxComboFor } from "../../src/lib/rating-v4";
import { MRA_V4_POLICY } from "../../src/lib/mra-v4";
import { seedEditions } from "../fixtures/editions";
import { seedAwardReview } from "../fixtures/awards";
import { assertTestDatabase } from "../database";
const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 192001, username: "Synthetic Rating Admin" };
describe.skipIf(!url)("approved fixture ratings", () => {
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", "https://oclr.example.test");
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
    await seedEditions();
    await db()
      .insert(users)
      .values([admin, { osuId: 192002, username: "Synthetic Referee" }]);
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  it("uses published pointers and withholds unapproved, private or withdrawn sources", async () => {
    const s = await seedAwardReview(admin.osuId, 192002, 192100, {
      publish: false,
    });
    const seriesUrl =
      "https://oclr.example.test/api/v1/tournaments/test-cup/statistics/series";
    const statisticsUrl = seriesUrl + "?statistics=1";
    const pendingWire = await readApiRoute(new Request(statisticsUrl));
    expect(pendingWire.status).toBe(200);
    expect((await pendingWire.json()).data).toMatchObject({
      games: [],
      players: [],
      statisticsScores: [],
    });

    await s.approveAndPublish();
    const r = await publicMatchRating("test-cup", s.fixtureId);
    expect(r?.gameCount).toBe(6);
    expect(r?.players).toHaveLength(4);
    expect(r?.issues).toEqual([]);
    const series = ratingReadContracts.publicSeasonSeries.parse(
      await publicSeasonSeries("test-cup"),
    );
    const games =
      series?.games.filter((g) => g.fixtureId === s.fixtureId) ?? [];
    expect(games).toHaveLength(6);
    expect(r?.policy).toBe(MRA_V4_POLICY);
    // The Series reader aggregates the same approved games with MRA v4.
    const seasonRating = calculateRatingV4(
      games.map((game) => ({
        gameId: game.gameId,
        teamIds: game.teamIds,
        winnerTeamId: game.winnerTeamId,
        maxCombo: maxComboFor(game.beatmapId),
        scoringType: game.scoringType ?? null,
        ezScoreMultiplier: game.ezScoreMultiplier ?? 1.5,
        storedEzMultiplier:
          game.storedEzMultiplier ?? game.ezScoreMultiplier ?? 1,
        scores: game.scores.map((score) => ({
          userId: score.userId,
          teamId: score.teamId,
          total: score.total,
          rawTotal: score.rawTotal ?? null,
          accuracy: score.accuracy ?? null,
          combo: score.combo ?? null,
          mods: score.mods ?? [],
        })),
      })),
    );
    expect(seasonRating.report.mapCount).toBe(r!.gameCount);
    expect(
      seasonRating.players
        .map((player) => player.userId)
        .sort((a, b) => a - b),
    ).toEqual(r!.players.map((player) => player.userId).sort((a, b) => a - b));
    expect(series?.fixtures.find((f) => f.id === s.fixtureId)?.complete).toBe(
      true,
    );
    const wire = await readApiRoute(new Request(seriesUrl));
    expect(wire.status).toBe(200);
    expect((await wire.json()).data).toEqual(series);
    expect(series).not.toHaveProperty("statisticsScores");

    const statisticsWire = await readApiRoute(new Request(statisticsUrl));
    expect(statisticsWire.status).toBe(200);
    const { statisticsScores, ...publishedSeries } =
      (await statisticsWire.json()).data;
    expect(publishedSeries).toEqual(series);
    expect(statisticsScores).toHaveLength(24);
    expect(statisticsScores).toContainEqual(
      expect.objectContaining({
        fixture: s.fixtureId,
        roundId: s.context.round.id,
        teamId: s.home.teamId,
        game: String(s.source.games[0].id),
        mapId: s.source.games[0].beatmapId,
        title: expect.stringContaining("Synthetic Difficulty"),
        mp: s.source.match.id,
        accuracy: 0.98,
        combo: 100,
      }),
    );
    expect(
      (await readApiRoute(new Request(seriesUrl + "?statistics=invalid"))).status,
    ).toBe(400);
    const fixture = await publicFixture("test-cup", s.fixtureId);
    expect(fixture?.details?.games).toHaveLength(6);
    expect(fixture?.details?.games[0].scores).toHaveLength(4);
    expect(fixture?.details?.rating).toEqual(r);
    expect(JSON.stringify(fixture?.details)).not.toContain(
      "Synthetic fixture-only review",
    );
    expect(await publicFixture("private-test-cup", s.fixtureId)).toBeNull();
    expect(
      await matchRatingWorkspace(admin, "test-cup", s.fixtureId),
    ).toMatchObject({ fingerprint: r!.fingerprint });
    await db()
      .update(matchResults)
      .set({ currentRevision: 2 })
      .where(eq(matchResults.fixtureId, s.fixtureId));
    expect(
      (await publicMatchRating("test-cup", s.fixtureId))?.fingerprint,
    ).toBe(r!.fingerprint);
    expect(await publicSeasonSeries("test-cup", true)).toEqual({
      ...series,
      statisticsScores,
    });
    expect(await publicSeasonSeries("private-test-cup", true)).toBeNull();
    expect(await publicMatchRating("private-test-cup", s.fixtureId)).toBeNull();
    await db()
      .update(matchResults)
      .set({ publishedRevision: null, publishedAt: null })
      .where(eq(matchResults.fixtureId, s.fixtureId));
    const withdrawnWire = await readApiRoute(new Request(statisticsUrl));
    expect(withdrawnWire.status).toBe(200);
    expect((await withdrawnWire.json()).data).toMatchObject({
      games: [],
      players: [],
      statisticsScores: [],
    });
    expect(await publicMatchRating("test-cup", s.fixtureId)).toBeNull();
    expect(
      (await publicFixture("test-cup", s.fixtureId))?.details ?? null,
    ).toBeNull();
  });
  it("keeps role and team release boundaries even for direct service callers", async () => {
    const s = await seedAwardReview(admin.osuId, 192002, 192100);
    await expect(
      matchRatingWorkspace(
        { osuId: 192002, username: "Referee" },
        "test-cup",
        s.fixtureId,
      ),
    ).rejects.toMatchObject({ status: 403 });
    await db()
      .update(teams)
      .set({ rosterPublished: false })
      .where(eq(teams.id, s.home.teamId));
    const hidden = await publicSeasonSeries("test-cup", true);
    expect(hidden).toMatchObject({
      games: [],
      players: [],
      statisticsScores: [],
    });
    expect(await publicMatchRating("test-cup", s.fixtureId)).toBeNull();
    expect(
      (await publicFixture("test-cup", s.fixtureId))?.details ?? null,
    ).toBeNull();
    await db()
      .update(teams)
      .set({ rosterPublished: true })
      .where(eq(teams.id, s.home.teamId));
    await db()
      .update(fixtures)
      .set({ status: "cancelled" })
      .where(eq(fixtures.id, s.fixtureId));
    expect(await publicMatchRating("test-cup", s.fixtureId)).toBeNull();
    expect(
      (await publicFixture("test-cup", s.fixtureId))?.details ?? null,
    ).toBeNull();
    expect(await publicMatchRating("test-cup", "unknown-fixture")).toBeNull();
    // Accepted registration metadata never enters the public rating projection.
    const serialized = JSON.stringify(
      await matchRatingWorkspace(admin, "test-cup", s.fixtureId),
    );
    expect(serialized).not.toContain("SYNTHETIC_PRIVATE_CONTACT");
    expect(serialized).not.toContain("SYNTHETIC_INTERNAL_REASON");
  });
});
