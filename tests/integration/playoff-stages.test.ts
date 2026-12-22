import { extendedSchemas } from "../../src/lib/extended-read-resources";
import { playoffPlacements } from "../../src/lib/playoff-placements";
import { liveTeamPlacements } from "../../src/lib/team-placement";
import { playoffCalendar } from "../../src/lib/playoff-calendar";
import { zonedInstants } from "../../src/lib/edition-time";
import { seedStoredReview } from "../fixtures/results";
import { resultCommand } from "../../src/lib/results";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  editionEvents,
  fixtures,
  fixtureStreams,
  mappools,
  mappoolEntries,
  staffRoles,
  tournamentStages,
  tournamentRounds,
  users,
} from "../../src/db/schema";
import { assertTestDatabase } from "../database";
import { edition } from "../fixtures/edition";
import { seedEditions } from "../fixtures/editions";
import { tournamentCommand } from "../../src/lib/tournaments";
import { seedPublicDirectory } from "../fixtures/players";
import { previewKnockout } from "../../src/lib/knockout-schedule";
import { fixtureCommand } from "../../src/lib/fixtures";
import { readTournament } from "../../src/lib/tournament-reads";
import { requirePlayoffSources } from "../../src/lib/playoff-operations";
import { playoffFormat, playoffStandings } from "../../src/lib/playoff-format";
import { publicCompetition } from "../../src/lib/public-competition";
import { publicBracket } from "../../src/lib/brackets";
import { publicMappools } from "../../src/lib/mappool-reads";
import { nextStreamingRead } from "../../src/lib/streaming-read";
import {
  savePickemSettings,
  commandPickemFixture,
  pickemRead,
  savePickemPick,
} from "../../src/lib/pickem";
import { doubleBracketMatches } from "../../src/lib/double-bracket-adapter";
const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 951001, username: "Synthetic playoff organizer" },
  viewer = { osuId: 951002, username: "Synthetic viewer" };
const rules = {
  version: "test-1",
  mode: "osu",
  teamType: "team-vs",
  scoringType: "score",
  aggregation: "sum",
  playersPerTeam: 2,
  series: { type: "first_to", wins: 2 },
  allowSubstitutions: false,
  allowShortHanded: false,
  failedScorePolicy: "include",
  tiedMapPolicy: "require_replay",
} as const;
const format = playoffFormat("s11")!;
describe.skipIf(!url)("configured playoffs", () => {
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  it.each(["home", "away"] as const)(
    "finishes on the single GF with the %s winner",
    async (side) => {
      await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
      const slug = side === "home" ? "s11" : "another-cup";
      const configured = {
        playoffs: "four-groups-v1",
        playoffWeeks: 4,
      } as const;
      if (side === "away")
        await seedEditions([{ ...edition, slug, seasonSettings: configured }]);
      const teams: string[] = [];
      for (let index = 0; index < 12; index++)
        teams.push(
          (await seedPublicDirectory(952000 + 10 * index, slug)).teamId,
        );
      await db().insert(users).values([admin, viewer]);
      const groups = ["a", "b", "c", "d"].map((key, i) => ({
        key,
        name: key,
        teamIds: teams.slice(i * 3, i * 3 + 3),
      }));
      const [stage, knockout] = await db()
        .insert(tournamentStages)
        .values([
          {
            editionSlug: slug,
            kind: "group",
            groupConfiguration: { version: "test", groups },
            groupsPublishedAt: new Date(),
          },
          { editionSlug: slug, kind: "knockout" },
        ])
        .returning();
      const rounds = await db()
        .insert(tournamentRounds)
        .values(
          format.pools.map((name, i) => ({
            editionSlug: slug,
            stageId: knockout.id,
            name,
            position: i + 1,
            scoringRules: rules,
          })),
        )
        .returning();
      const pools = await db()
        .insert(mappools)
        .values(
          rounds.map((r) => ({
            roundId: r.id,
            editionSlug: slug,
            name: r.name,
            publishedAt: new Date(),
          })),
        )
        .returning();
      await db()
        .insert(mappoolEntries)
        .values(
          pools.flatMap((pool) =>
            [1, 2, 3].map((position) => ({
              poolId: pool.id,
              category: "NM" as const,
              position,
              beatmapId: 10000 + position,
              metadata: {
                setId: 42,
                title: `Synthetic Map ${position}`,
                artist: "Synthetic Artist",
                difficulty: "Synthetic Difficulty",
                mapper: "Synthetic Mapper",
                stars: 4,
                bpm: 180,
                duration: 90,
              },
            })),
          ),
        );
      const fields = {
        stageId: stage.id,
        pairs: [
          ["a", "b"],
          ["c", "d"],
        ],
        roundIds: rounds.map((r) => r.id),
        poolIds: pools.map((p) => p.id),
      };
      const preview = { action: "preview_knockout", ...fields };
      await expect(
        previewKnockout(admin, slug, {
          ...preview,
          poolIds: fields.poolIds.toReversed(),
        }),
      ).rejects.toMatchObject({ status: 400 });
      const calendar = playoffCalendar(
        format.schedules[side === "home" ? 1 : 0],
        "2099-01-01",
        "19:00",
        60,
      );
      const timeZone = (await readTournament(slug))!.edition.timeZone;
      const schedule = {
        timeZone,
        matches: [...calendar].map(([label, local]) => ({
          label,
          scheduledAt: zonedInstants(local, timeZone)[0],
        })),
      };
      const timing = side === "home" ? { schedule } : {};
      const plan = await previewKnockout(admin, slug, {
        ...preview,
        ...timing,
      });
      if (side === "home") {
        expect(plan.matches.find((m) => m.label === "GF")?.scheduledAt).toBe(
          "2099-01-25T11:00:00.000Z",
        );
        await expect(
          fixtureCommand(admin, slug, {
            ...fields,
            action: "create_knockout",
            confirmed: true,
            expectedFingerprint: plan.fingerprint,
          }),
        ).rejects.toMatchObject({ status: 409 });
        await expect(
          previewKnockout(admin, slug, {
            ...preview,
            schedule: { timeZone, matches: schedule.matches.slice(1) },
          }),
        ).rejects.toMatchObject({ status: 400 });
      }
      const create = {
        ...fields,
        ...timing,
        action: "create_knockout",
        confirmed: true,
        expectedFingerprint: plan.fingerprint,
      };
      const made = await fixtureCommand(admin, slug, create);
      expect(made.fixtures).toHaveLength(14);
      if (side === "away") {
        const serialized = JSON.parse(JSON.stringify(made));
        expect(extendedSchemas.staffFixtures.parse(serialized)).toMatchObject(
          configured,
        );
        await expect(
          tournamentCommand(admin, slug, {
            action: "general",
            confirmed: true,
            expectedRevision: (await readTournament(slug))!.revision,
            name: edition.name,
            season: edition.season,
            status: edition.status,
            summary: edition.summary,
            branding: edition.branding,
            timeZone: edition.timeZone,
            seasonSettings: { playoffs: "standard" },
          }),
        ).rejects.toThrow("playoff format is locked");
      }
      // An explicit AB/CD draw overrides the default, still splitting the
      // two directions of each pairing between the lower halves.
      for (const [label, home, away] of [
        ["L2", "c", "d"],
        ["L3", "b", "a"],
      ]) {
        const seeds = {
          home: { groupKey: home, rank: 2 },
          away: { groupKey: away, rank: 3 },
        };
        expect(plan.matches.find((m) => m.label === label)).toMatchObject(
          seeds,
        );
        expect(
          made.fixtures.find((f) => f.label === label)?.groupSeeds,
        ).toMatchObject(seeds);
      }
      expect(
        made.fixtures.every(
          (f) => !f.publishedAt && !!f.scheduledAt === (side === "home"),
        ),
      ).toBe(true);
      if (side === "away") {
        const targets = made.fixtures.map((f) => ({
          fixtureId: f.id,
          expectedVersion: f.version,
          scheduledAt: schedule.matches.find((m) => m.label === f.label)!
            .scheduledAt,
        }));
        const batch = {
          action: "schedule_knockout",
          confirmed: true,
          timeZone,
          targets,
        };
        const gf = made.fixtures.find((f) => f.label === "GF")!;
        const invalid = targets.map((row) =>
          row.fixtureId === gf.id
            ? { ...row, scheduledAt: "2099-01-01T00:00:00Z" }
            : row,
        );
        await expect(
          fixtureCommand(admin, slug, { ...batch, targets: invalid }),
        ).rejects.toMatchObject({ status: 409 });
        await expect(
          fixtureCommand(admin, slug, {
            ...batch,
            targets: targets.map((t, i) =>
              i ? t : { ...t, scheduledAt: targets[1].scheduledAt },
            ),
          }),
        ).rejects.toMatchObject({ status: 409 });
        expect(
          (await db().select().from(fixtures)).every((f) => !f.scheduledAt),
        ).toBe(true);
        const result = await fixtureCommand(admin, slug, batch);
        expect(
          result.fixtures
            .find((f) => f.id === gf.id)
            ?.scheduledAt?.toISOString(),
        ).toBe("2099-01-18T11:00:00.000Z");
        await expect(fixtureCommand(admin, slug, batch)).rejects.toMatchObject({
          status: 409,
        });
      }
      const stored = await db().select().from(fixtures);
      for (const f of made.fixtures) {
        const after = stored.find((r) => r.id === f.id)!;
        expect(after.scheduledAt?.toISOString()).toBe(
          schedule.matches.find((m) => m.label === f.label)!.scheduledAt,
        );
        expect(after).toMatchObject({
          mappoolId: f.mappoolId,
          roundId: f.roundId,
          homeSourceId: f.homeSourceId,
          awaySourceId: f.awaySourceId,
          publishedAt: null,
        });
      }
      expect(
        pools.map(
          (p) => made.fixtures.filter((f) => f.mappoolId === p.id).length,
        ),
      ).toEqual([8, 4, 2]);
      // Resolve synthetic qualifiers as if entered manually. Progression writes only empty downstream slots.
      for (const f of made.fixtures) {
        const seed = (s: "home" | "away") => {
          const slot = f.groupSeeds?.[s];
          return slot
            ? groups.find((g) => g.key === slot.groupKey)!.teamIds[
                slot.rank - 1
              ]
            : null;
        };
        await db()
          .update(fixtures)
          .set({
            publishedAt: new Date(),
            homeTeamId: seed("home"),
            awayTeamId: seed("away"),
          })
          .where(eq(fixtures.id, f.id));
      }
      async function row(label: string) {
        const [f] = await db()
          .select()
          .from(fixtures)
          .where(eq(fixtures.label, label));
        return f;
      }
      async function move(label: string, day: number, override?: string) {
        const f = await row(label);
        return fixtureCommand(admin, slug, {
          action: "edit",
          confirmed: true,
          fixtureId: f.id,
          expectedVersion: f.version,
          roundId: f.roundId,
          label,
          homeTeamId: f.homeTeamId,
          awayTeamId: f.awayTeamId,
          homeSourceId: f.homeSourceId,
          awaySourceId: f.awaySourceId,
          homeSourceOutcome: f.homeSourceOutcome,
          awaySourceOutcome: f.awaySourceOutcome,
          timeZone: f.timeZone,
          status: f.status,
          position: f.position,
          mappoolId: override ?? f.mappoolId,
          scheduledAt: new Date(Date.UTC(2099, 0, day)).toISOString(),
        });
      }
      await move("L1", 2);
      await move("L5", 10);
      await move("L1", 5);
      await expect(move("L5", 4)).rejects.toMatchObject({ status: 409 });
      await expect(move("L1", 11)).rejects.toMatchObject({ status: 409 });
      const l1 = await row("L1");
      expect(l1.mappoolId).toBe((await row("L5")).mappoolId);
      await expect(fixtureCommand(admin, slug, create)).rejects.toMatchObject({
        status: 409,
      });
      expect(await row("L1")).toEqual(l1);
      const gfId = (await row("GF")).id;
      await expect(
        db().transaction(async (tx) =>
          requirePlayoffSources(tx, slug, await row("GF")),
        ),
      ).rejects.toMatchObject({ status: 409 });
      await db().insert(staffRoles).values({
        userId: viewer.osuId,
        role: "streamer",
        editionSlug: slug,
        grantedBy: admin.osuId,
      });
      await db().insert(fixtureStreams).values({
        fixtureId: l1.id,
        userId: viewer.osuId,
        assignedBy: admin.osuId,
        source: "staff",
        confirmedTimeZone: "Asia/Taipei",
      });
      const stream = await nextStreamingRead(viewer, slug);
      expect(stream.nextFixture?.id).toBe(l1.id);
      expect(stream.mappools.map((p) => p.id)).toEqual([pools[0].id]);
      expect((await publicMappools(slug)).map((p) => p.id)).toEqual(
        fields.poolIds,
      );
      // Simulate a previously published, unused conditional fixture.
      // The organizer can still inspect the row, but it is not playable.
      const legacy =
        side === "away"
          ? (
              await db()
                .insert(fixtures)
                .values({
                  editionSlug: slug,
                  roundId: rounds[2].id,
                  mappoolId: pools[2].id,
                  label: "GF2",
                  position: 3,
                  timeZone: "Asia/Taipei",
                  publishedAt: new Date(),
                  homeSourceId: gfId,
                  homeSourceOutcome: "winner",
                  awaySourceId: gfId,
                  awaySourceOutcome: "loser",
                })
                .returning()
            )[0]
          : null;
      if (legacy) {
        await expect(move("GF2", 31)).rejects.toMatchObject({ status: 409 });
        await expect(
          db().transaction((tx) =>
            requirePlayoffSources(tx, slug, {
              ...legacy,
              homeSourceId: null,
              awaySourceId: null,
              homeTeamId: teams[0],
              awayTeamId: teams[1],
            }),
          ),
        ).rejects.toMatchObject({ status: 409 });
      }
      const graph = doubleBracketMatches(
        (await publicBracket(slug))!.groups[0],
      );
      expect(graph?.upper).toHaveLength(4);
      expect(graph?.lower).toHaveLength(10);
      await move("GF", 30);
      for (const [index, game] of format.games.entries()) {
        const f = await row(game.label);
        expect(f.mappoolId).toBe(pools[game.pool].id);
        expect(f.homeTeamId).toBeTruthy();
        expect(f.awayTeamId).toBeTruthy();
        const home = f.id !== gfId || side === "home";

        if (f.id === gfId) {
          expect((await readTournament(slug))!.edition.status).not.toBe(
            "completed",
          );
          await savePickemSettings(slug, admin, {
            enabled: true,
            expectedVersion: 0,
          });
          const window = await commandPickemFixture(slug, admin, f.id, {
            action: "open",
            fixtureVersion: f.version,
            closesAt: new Date(Date.now() + 3600000).toISOString(),
            scoreEnabled: false,
          });
          await savePickemPick(
            slug,
            viewer,
            f.id,
            {
              windowId: window.id,
              expectedVersion: null,
              outcomeKey: side,
              publishAfterMatch: true,
              score: null,
            },
            randomUUID(),
          );
        }
        const { source, importId } = await seedStoredReview(
          admin,
          slug,
          f.id,
          admin.osuId,
          { matchIndex: index, awayWins: !home },
        );
        const common = { confirmed: true, expectedFixtureVersion: f.version };
        const submitted = await resultCommand(admin, slug, f.id, {
          ...common,
          action: "submit",
          requestKey: randomUUID(),
          expectedVersion: 1,
          importId,
          rulesConfirmed: true,
          sourceChangesConfirmed: true,
          publicNote: "",
          decisions: source.games.map((g) => ({
            gameId: g.id,
            included: true,
            complianceConfirmed: true,
            reason: "Synthetic reviewed game",
            substitutions: [],
          })),
        });
        if (f.id === gfId)
          expect((await readTournament(slug))!.edition.status).not.toBe(
            "completed",
          );
        await resultCommand(admin, slug, f.id, {
          ...common,
          action: "approve_publish",
          requestKey: randomUUID(),
          expectedVersion: submitted.review.context.result!.version,
          revision: 1,
          progressionAcknowledged: true,
        });
      }
      expect((await readTournament(slug))!.edition).toMatchObject({
        status: "completed",
        registration: { enabled: false },
      });
      const competition = (await publicCompetition(slug))!;
      if (side === "away") {
        const serialized = JSON.parse(JSON.stringify(competition));
        expect(extendedSchemas.publicCompetition.parse(serialized)).toMatchObject({
          playoffs: configured.playoffs,
        });
      }
      const { fixtures: publicRows, playoffs } = competition;
      const final = await row("GF");
      const places = playoffStandings(slug, publicRows, playoffs);
      expect(playoffPlacements(slug, playoffs)).toHaveLength(7);
      expect(liveTeamPlacements(publicRows, teams, slug, playoffs).size).toBe(
        12,
      );
      expect(
        playoffStandings(
          slug,
          publicRows.filter((f) => f.label !== "L5"),
          playoffs,
        ),
      ).toEqual([]);
      expect(places[0].teamId).toBe(
        side === "home" ? final.homeTeamId : final.awayTeamId,
      );
      expect(new Set(places.map((p) => p.teamId)).size).toBe(12);
      expect(places.map((p) => p.start)).toEqual([
        1, 2, 3, 4, 5, 5, 7, 7, 9, 9, 9, 9,
      ]);
      expect(
        (await pickemRead(slug, viewer)).cards.find(
          (c) => c.fixtureId === gfId,
        ),
      ).toMatchObject({ status: "settled", result: { outcomeKey: side } });
      expect(publicRows).toHaveLength(14);
      expect(
        await db()
          .select()
          .from(editionEvents)
          .where(eq(editionEvents.kind, "tournament_playoff_completed")),
      ).toHaveLength(1);
      expect(await db().select().from(fixtures)).toHaveLength(legacy ? 15 : 14);
      if (legacy) expect(await row("GF2")).toEqual(legacy);
    },
  );
});
