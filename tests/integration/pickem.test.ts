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
import { and, eq, sql } from "drizzle-orm";
import { closeDb, db } from "../../src/db";
import {
  editionEvents,
  fixtures,
  matchResults,
  pickemPicks,
  pickemVisibility,
  pickemWindows,
  resultRevisions,
  tournamentRounds,
  tournamentStages,
  users,
} from "../../src/db/schema";
import type { ScoringRules } from "../../src/lib/competition-model";
import {
  bulkOpenPickemFixtures,
  commandPickemFixture,
  pickemAdminRead,
  pickemRead,
  savePickemPick,
  savePickemSettings,
  pickemNamedPredictions,
} from "../../src/lib/pickem";
import { assertTestDatabase } from "../database";
import { seedPublicDirectory } from "../fixtures/players";

import { GET as namedPredictionsRoute } from "../../src/app/api/tournaments/[edition]/pickem/fixtures/[fixtureId]/predictions/route";
const dbUrl = process.env.TEST_DATABASE_URL;
const slug = "test-cup";
const admin = { osuId: 281090, username: "Synthetic Prediction Admin" };
const alice = { osuId: 281091, username: "Synthetic Prediction Alice" };
const bob = { osuId: 281092, username: "Synthetic Prediction Bob" };
const rules: ScoringRules = {
  version: "synthetic-v1",
  mode: "osu",
  teamType: "team-vs",
  scoringType: "scorev2",
  aggregation: "sum",
  playersPerTeam: 2,
  series: { type: "first_to", wins: 5 },
  allowSubstitutions: false,
  allowShortHanded: false,
  failedScorePolicy: "include",
  tiedMapPolicy: "require_replay",
};
const future = (hours: number) => new Date(Date.now() + hours * 3600000);

describe.skipIf(!dbUrl)(
  "Pick’em publication, submissions and settlement",
  () => {
    let fixture: typeof fixtures.$inferSelect;
    let homeId: string;
    let awayId: string;
    beforeAll(() => {
      assertTestDatabase(dbUrl);
      vi.stubEnv("DATABASE_URL", dbUrl);
      vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
    });
    beforeEach(async () => {
      await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
      homeId = (await seedPublicDirectory(281100)).teamId;
      awayId = (await seedPublicDirectory(281200)).teamId;
      await db().insert(users).values([admin, alice, bob]);
      const [stage] = await db()
        .insert(tournamentStages)
        .values({ editionSlug: slug, kind: "group" })
        .returning();
      const [round] = await db()
        .insert(tournamentRounds)
        .values({
          editionSlug: slug,
          stageId: stage.id,
          position: 1,
          name: "Synthetic BO9",
          scoringRules: rules,
        })
        .returning();
      [fixture] = await db()
        .insert(fixtures)
        .values({
          editionSlug: slug,
          roundId: round.id,
          label: "Synthetic match",
          homeTeamId: homeId,
          awayTeamId: awayId,
          position: 1,
          scheduledAt: future(3),
          publishedAt: new Date(),
          timeZone: "Asia/Taipei",
        })
        .returning();
    });
    afterAll(async () => {
      await closeDb();
      vi.unstubAllEnvs();
    });

    async function opened() {
      await savePickemSettings(slug, admin, {
        enabled: true,
        expectedVersion: 0,
      });
      return commandPickemFixture(slug, admin, fixture.id, {
        action: "open",
        closesAt: future(2).toISOString(),
        fixtureVersion: fixture.version,
        scoreEnabled: true,
      });
    }

    it("opens a batch at the match times and moves only open linked deadlines on reschedule", async () => {
      await savePickemSettings(slug, admin, {
        enabled: true,
        expectedVersion: 0,
      });
      const [second] = await db()
        .insert(fixtures)
        .values({
          ...fixture,
          id: randomUUID(),
          label: "Synthetic second match",
          position: 2,
          scheduledAt: future(4),
        })
        .returning();
      const batch = {
        fixtures: [fixture, second].map(({ id, version }) => ({
          fixtureId: id,
          fixtureVersion: version,
        })),
        scoreEnabled: true,
      };
      await expect(
        bulkOpenPickemFixtures(slug, bob, batch),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        bulkOpenPickemFixtures(slug, admin, {
          ...batch,
          fixtures: [
            batch.fixtures[0],
            { ...batch.fixtures[1], fixtureVersion: second.version + 1 },
          ],
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(await db().select().from(pickemWindows)).toHaveLength(0);
      const audits = () =>
        db()
          .select()
          .from(editionEvents)
          .where(
            and(
              eq(editionEvents.editionSlug, slug),
              eq(editionEvents.kind, "pickem_open"),
            ),
          );
      expect(await audits()).toHaveLength(0);
      const attempts = await Promise.allSettled([
        bulkOpenPickemFixtures(slug, admin, batch),
        bulkOpenPickemFixtures(slug, admin, batch),
      ]);
      expect(attempts).toEqual(
        expect.arrayContaining([
          { status: "fulfilled", value: { opened: 2 } },
          {
            status: "rejected",
            reason: expect.objectContaining({ status: 409 }),
          },
        ]),
      );
      expect(await db().select().from(pickemWindows)).toEqual(
        expect.arrayContaining(
          [fixture, second].map(({ id, scheduledAt }) =>
            expect.objectContaining({
              fixtureId: id,
              closesAt: scheduledAt,
              scoreEnabled: true,
            }),
          ),
        ),
      );
      expect(await audits()).toHaveLength(2);
      const [firstWindow] = await db()
        .select()
        .from(pickemWindows)
        .where(eq(pickemWindows.fixtureId, fixture.id));
      const closed = await commandPickemFixture(slug, admin, fixture.id, {
        action: "close",
        windowId: firstWindow.id,
        expectedVersion: firstWindow.version,
      });
      const earlier = future(1);
      const later = future(5);
      await db()
        .update(fixtures)
        .set({ scheduledAt: earlier })
        .where(eq(fixtures.id, second.id));
      const cards = async () =>
        new Map(
          (await pickemRead(slug, alice)).cards.map((c) => [c.fixtureId, c]),
        );
      expect((await cards()).get(second.id)?.closesAt).toBe(
        earlier.toISOString(),
      );
      await db().update(fixtures).set({ scheduledAt: later });
      const postponed = await cards();
      expect(postponed.get(second.id)).toMatchObject({
        scheduledAt: later.toISOString(),
        closesAt: later.toISOString(),
        status: "open",
      });
      expect(postponed.get(fixture.id)?.closesAt).toBe(
        closed.closesAt.toISOString(),
      );

      const past = new Date("2000-01-01T00:00:00.000Z");
      await db()
        .update(fixtures)
        .set({ scheduledAt: past })
        .where(eq(fixtures.id, second.id));
      await db()
        .update(fixtures)
        .set({ scheduledAt: later })
        .where(eq(fixtures.id, second.id));
      expect((await cards()).get(second.id)?.closesAt).toBe(past.toISOString());
    });

    it("omits exhibition matches from administration and rejects opening predictions for them", async () => {
      const [stage] = await db()
        .insert(tournamentStages)
        .values({ editionSlug: slug, kind: "exhibition" })
        .returning();
      const [round] = await db()
        .insert(tournamentRounds)
        .values({
          editionSlug: slug,
          stageId: stage.id,
          position: 1,
          name: "Synthetic Exhibition",
          scoringRules: rules,
        })
        .returning();
      const [exhibition] = await db()
        .insert(fixtures)
        .values({
          editionSlug: slug,
          roundId: round.id,
          label: "Exhibition match",
          homeTeamId: homeId,
          awayTeamId: awayId,
          position: 1,
          scheduledAt: future(3),
          publishedAt: new Date(),
          timeZone: "Asia/Taipei",
        })
        .returning();
      await opened();

      expect(
        (await pickemAdminRead(slug, admin)).rows.map(({ id }) => id),
      ).toEqual([fixture.id]);
      await expect(
        commandPickemFixture(slug, admin, exhibition.id, {
          action: "open",
          closesAt: future(2).toISOString(),
          fixtureVersion: exhibition.version,
          scoreEnabled: true,
        }),
      ).rejects.toMatchObject({ code: "pickem_cannot_open" });
      await db()
        .update(fixtures)
        .set({ publishedAt: null })
        .where(eq(fixtures.id, exhibition.id));
      expect(
        (await pickemAdminRead(slug, admin)).rows.map(({ id }) => id),
      ).toEqual([fixture.id]);
    });

    async function publish(
      revision: number,
      homeWins: number,
      awayWins: number,
      approved = true,
    ) {
      const winners = [
        ...Array<string>(homeWins).fill(homeId),
        ...Array<string>(awayWins).fill(awayId),
      ];
      await db()
        .insert(resultRevisions)
        .values({
          fixtureId: fixture.id,
          revision,
          createdBy: admin.osuId,
          approvedBy: approved ? admin.osuId : null,
          approvedAt: approved ? new Date() : null,
          proposal: {
            schemaVersion: 1,
            fixtureVersion: fixture.version,
            roundId: fixture.roundId,
            poolVersion: null,
            poolSnapshot: null,
            teamIds: [homeId, awayId],
            rosterSnapshot: [
              { teamId: homeId, osuIds: [] },
              { teamId: awayId, osuIds: [] },
            ],
            rulesSnapshot: rules,
            sourceFingerprint: "a".repeat(64),
            decisions: [],
            publicNote: "",
            games: [],
            referee: {
              revision,
              games: winners.map((winnerTeamId, index) => ({
                attemptId: randomUUID(),
                beatmapId: index + 1,
                category: "NM",
                winnerTeamId,
              })),
            },
            series: {
              homeWins,
              awayWins,
              tiedMaps: 0,
              includedGames: winners.length,
              winnerTeamId: homeWins > awayWins ? homeId : awayId,
              draw: false,
              complete: true,
            },
          },
        });
      await db()
        .update(matchResults)
        .set({ publishedAt: new Date(), publishedRevision: revision })
        .where(eq(matchResults.fixtureId, fixture.id));
    }

    it("reveals picks only after the match ends and recalculates when the official revision changes", async () => {
      await expect(pickemRead(slug, null)).rejects.toMatchObject({
        status: 404,
      });
      await expect(
        savePickemSettings(slug, bob, { enabled: true, expectedVersion: 0 }),
      ).rejects.toMatchObject({ status: 403 });
      const window = await opened();
      expect((await pickemRead(slug, null)).cards[0].predictionCount).toBe(0);
      const body = {
        windowId: window.id,
        expectedVersion: null,
        outcomeKey: "home" as const,
        publishAfterMatch: true as const,
        score: { homeWins: 5, awayWins: 3 },
      };
      const requestId = randomUUID();
      const first = await savePickemPick(
        slug,
        alice,
        fixture.id,
        body,
        requestId,
      );
      expect(
        await savePickemPick(slug, alice, fixture.id, body, requestId),
      ).toEqual(expect.objectContaining({ saved: first.saved }));
      expect((await pickemRead(slug, null)).cards[0].predictionCount).toBe(1);
      await expect(
        savePickemPick(
          slug,
          alice,
          fixture.id,
          { ...body, score: null },
          requestId,
        ),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        savePickemPick(
          slug,
          bob,
          fixture.id,
          { ...body, score: { homeWins: 4, awayWins: 3 } },
          randomUUID(),
        ),
      ).rejects.toMatchObject({ status: 400 });
      const competing = await Promise.allSettled(
        [1, 2].map(() =>
          savePickemPick(
            slug,
            bob,
            fixture.id,
            { ...body, score: null },
            randomUUID(),
          ),
        ),
      );
      expect(
        competing.filter((result) => result.status === "fulfilled"),
      ).toHaveLength(1);
      await savePickemPick(
        slug,
        bob,
        fixture.id,
        { ...body, expectedVersion: 1, score: { homeWins: 5, awayWins: 4 } },
        randomUUID(),
      );
      const memberCard = (await pickemRead(slug, bob)).cards[0];
      expect(memberCard.predictionCount).toBe(2);
      expect(memberCard).not.toHaveProperty("distribution");
      const publicCard = (await pickemRead(slug, null)).cards[0];
      expect(publicCard).toMatchObject({ predictionCount: 2, mine: null });
      expect(publicCard).not.toHaveProperty("distribution");
      await expect(
        pickemNamedPredictions(slug, fixture.id, window.id),
      ).rejects.toMatchObject({ status: 409 });
      await db()
        .update(pickemPicks)
        .set({ namedAfterMatch: false })
        .where(
          and(
            eq(pickemPicks.windowId, window.id),
            eq(pickemPicks.userId, bob.osuId),
          ),
        );
      await db().insert(pickemVisibility).values({
        editionSlug: slug,
        userId: bob.osuId,
        listed: false,
        version: 1,
      });

      const close = await commandPickemFixture(slug, admin, fixture.id, {
        action: "close",
        windowId: window.id,
        expectedVersion: window.version,
      });
      await expect(
        savePickemPick(
          slug,
          alice,
          fixture.id,
          { ...body, expectedVersion: 1 },
          randomUUID(),
        ),
      ).rejects.toMatchObject({ code: "prediction_closed" });
      const reveal = new Request(
        `http://localhost/api/tournaments/${slug}/pickem/fixtures/${fixture.id}/predictions?window=${window.id}`,
      );
      const context = {
        params: Promise.resolve({ edition: slug, fixtureId: fixture.id }),
      };
      expect((await pickemRead(slug, null)).cards).toHaveLength(0);
      expect((await pickemRead(slug, bob)).cards[0]).not.toHaveProperty(
        "distribution",
      );
      expect((await namedPredictionsRoute(reveal, context)).status).toBe(409);
      expect(close.closesAt.getTime()).toBeLessThan(window.closesAt.getTime());

      await db()
        .update(fixtures)
        .set({ status: "in_progress" })
        .where(eq(fixtures.id, fixture.id));
      expect((await pickemRead(slug, alice)).cards[0]).not.toHaveProperty(
        "distribution",
      );
      expect((await namedPredictionsRoute(reveal, context)).status).toBe(409);

      await db()
        .update(fixtures)
        .set({ status: "ended" })
        .where(eq(fixtures.id, fixture.id));
      const revealed = await namedPredictionsRoute(reveal, context);
      expect(revealed.status).toBe(200);
      expect(revealed.headers.get("Cache-Control")).toBe("private, no-store");
      expect(await revealed.json()).toEqual({
        rows: [
          {
            osuId: alice.osuId,
            username: alice.username,
            outcomeKey: "home",
            score: { homeWins: 5, awayWins: 3 },
          },
        ],
        nextCursor: null,
      });
      const guest = await pickemRead(slug, null);
      expect(guest.cards[0].distribution).toContainEqual({
        outcomeKey: "home",
        count: 2,
      });
      expect(guest.cards[0].mine).toBeNull();
      expect(guest.cards[0].predictionCount).toBe(2);
      expect(guest.seasonLeaderboard).toHaveLength(0);
      await db().insert(matchResults).values({ fixtureId: fixture.id });
      await publish(1, 5, 3, false);
      expect((await pickemRead(slug, alice)).cards[0]).toMatchObject({
        status: "pending",
        points: null,
      });
      await publish(2, 5, 3);
      const exact = await pickemRead(slug, alice, fixture.roundId);
      expect(exact.cards[0].points).toEqual({
        outcomePoints: 1,
        scorePoints: 1,
        points: 2,
      });
      expect(
        exact.leaderboard.map(({ username, points, position }) => [
          username,
          points,
          position,
        ]),
      ).toEqual([
        [alice.username, 2, 1],
        [bob.username, 1, 2],
      ]);

      await publish(3, 5, 1);
      const corrected = await pickemRead(slug, alice, fixture.roundId);
      expect(corrected.cards[0].points).toEqual({
        outcomePoints: 1,
        scorePoints: 0,
        points: 1,
      });
      expect(
        corrected.leaderboard.map(({ position, tied }) => [position, tied]),
      ).toEqual([
        [1, true],
        [1, true],
      ]);
      expect(corrected.seasonLeaderboard).toHaveLength(2);
      await publish(4, 3, 5);
      expect((await pickemRead(slug, alice)).cards[0]).toMatchObject({
        result: {
          outcomeKey: "away",
          officialScore: { homeWins: 3, awayWins: 5 },
          score: { homeWins: 3, awayWins: 5 },
        },
        points: { outcomePoints: 0, scorePoints: 0, points: 0 },
      });
      await db()
        .update(matchResults)
        .set({ publishedAt: null, publishedRevision: null })
        .where(eq(matchResults.fixtureId, fixture.id));
      const withdrawn = await pickemRead(slug, alice);
      expect(withdrawn.cards[0]).toMatchObject({
        status: "pending",
        points: null,
      });
      expect(withdrawn.seasonLeaderboard).toHaveLength(0);
    });

    it("keeps the earlier cutoff when rescheduled again and voids changed rules", async () => {
      const window = await opened();
      const earlier = future(1);
      await db()
        .update(fixtures)
        .set({ scheduledAt: earlier })
        .where(eq(fixtures.id, fixture.id));
      await db()
        .update(fixtures)
        .set({ scheduledAt: future(4) })
        .where(eq(fixtures.id, fixture.id));
      expect((await pickemRead(slug, alice)).cards[0].closesAt).toBe(
        earlier.toISOString(),
      );
      await savePickemPick(
        slug,
        alice,
        fixture.id,
        {
          windowId: window.id,
          expectedVersion: null,
          outcomeKey: "home",
          publishAfterMatch: true,
        },
        randomUUID(),
      );
      await db()
        .update(tournamentRounds)
        .set({
          scoringRules: { ...rules, series: { type: "first_to", wins: 4 } },
        })
        .where(eq(tournamentRounds.id, fixture.roundId));
      expect((await pickemRead(slug, alice)).cards[0]).toMatchObject({
        status: "void",
        voidReason: "round_changed",
        points: null,
        predictionCount: null,
      });
      await expect(
        pickemNamedPredictions(slug, fixture.id, window.id),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        pickemNamedPredictions("private-test-cup", fixture.id, window.id),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        savePickemPick(
          "private-test-cup",
          alice,
          fixture.id,
          {
            windowId: window.id,
            expectedVersion: 1,
            outcomeKey: "away",
            publishAfterMatch: true,
          },
          randomUUID(),
        ),
      ).rejects.toMatchObject({ status: 404 });
    });
  },
);
