import { refereeCommand } from "../../src/lib/referee";
import { drainRefereeAutoReviews } from "../../src/lib/referee-auto-review";
import { refereeWorkspace } from "../../src/lib/referee-workspace";
let fixtureEditions: unknown[];
import { seedEditions } from "../fixtures/editions";
import { assertTestDatabase } from "../database";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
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
  discordNextMatches,
  discordResultDeliveries,
  discordResultSettings,
  editionEvents,
  mappoolEntries,
  mappools,
  matchGames,
  matchImports,
  matchResults,
  pickemWindows,
  refereeAutoReviews,
  refereeIrcConnections,
  refereeMpBindings,
  refereeMpScores,
  resultAuditEvents,
  resultGameClaims,
  resultRevisions,
  staffRoles,
  users,
  fixtureReferees,
  fixtureRecordings,
  fixtureStreams,
  fixtures,
  tournamentRounds,
  tournamentStages,
  teams,
} from "../../src/db/schema";
import {
  publicCompetition,
  publicFixture,
} from "../../src/lib/public-competition";
import { chatTechnicalAnalysis } from "@/lib/chat-technical-analysis";
import { approvedRatingGames } from "../../src/lib/approved-rating-games";
import { ratingIdentities, staffRoundRatings } from "../../src/lib/rating-data";
import {
  publicMatchRating,
  publicRoundRatings,
  publicSeasonSeries,
} from "../../src/lib/ratings";
import { playGradeFor } from "../../src/lib/match-standouts-model";
import { publicPlayer } from "../../src/lib/players";
import { playerCompetitionRecord } from "../../src/lib/player-competition";
import { playerMapPerformance } from "../../src/lib/player-map-performance";
import { readTournament } from "../../src/lib/tournament-reads";
import { tournamentCommand } from "../../src/lib/tournaments";
import { publicBracket } from "../../src/lib/brackets";
import { commandPickemFixture } from "../../src/lib/pickem";
import { fixtureCommand } from "../../src/lib/fixtures";
import { fixtureForReview } from "../../src/lib/fixture-reads";
import { mappoolCommand } from "../../src/lib/mappools";
import { resultCommand } from "../../src/lib/results";
import {
  discordResultSettingsForAdmin,
  discordResultRepostStatus,
  saveDiscordResultSettings,
} from "../../src/lib/discord-result-settings";
import { drainDiscordNextMatches } from "../../src/lib/discord-next-matches";
import { drainDiscordResults } from "../../src/lib/discord-result-delivery";
import { sendDiscordResultTest } from "../../src/lib/discord-result-test";
import { publicConfigurationModel } from "../../src/lib/frontend-read-models";
import {
  PATCH as discordSettingsRoute,
  POST as discordTestRoute,
} from "../../src/app/api/admin/tournaments/[edition]/discord-results/route";
import { matchReview, type MatchReview } from "../../src/lib/result-review";
import { importFixtureMatch } from "../../src/lib/result-import";
import { fetchMatchSource } from "../../src/lib/osu-matches";
import { osuApi } from "../../src/lib/osu-api";
import { HttpError } from "../../src/lib/http";
import type { MatchSource } from "../../src/lib/match-model";
import { edition } from "../fixtures/edition";
import { bracketFixture } from "../fixtures/bracket";
import { seedPublicDirectory } from "../fixtures/players";
import { syntheticRefereePolicy } from "../fixtures/referee";
import { fingerprint } from "../fixtures/referee-mp";
import {
  syntheticApiGame,
  syntheticEvent,
  syntheticMatchId,
  syntheticPage,
  syntheticScoringRules,
} from "../fixtures/match";
import { POST as importRoute } from "../../src/app/api/admin/tournaments/[edition]/matches/[fixtureId]/imports/route";
import { POST as previewRoute } from "../../src/app/api/admin/tournaments/[edition]/matches/[fixtureId]/imports/preview/route";
import { POST as resultRoute } from "../../src/app/api/admin/tournaments/[edition]/matches/[fixtureId]/results/route";
import { revalidatePath } from "next/cache";
import {
  changeMatchResultWrite,
  importMatchResultWrite,
  previewMatchImportWrite,
} from "../../src/lib/match-result-write-contracts";
import { extendedSchemas } from "../../src/lib/extended-read-resources";
import type { User } from "../../src/lib/auth/sessions";
import { observe } from "../archive-query-observer";
const origin = "https://oclr.example.test";
let routeActor: User;
vi.mock("@/data/beatmap-max-combos.json", () => ({
  default: { combos: { "10001": 1000, "10002": 1000, "10003": 1000 } },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => routeActor,
}));
function post(
  route: (...args: Parameters<typeof previewRoute>) => Promise<Response>,
  path: string,
  fixtureId: string,
  actor: User,
  input: unknown,
) {
  routeActor = actor;
  return route(
    new Request(
      origin +
        path.replace("{edition}", "test-cup").replace("{fixtureId}", fixtureId),
      {
        method: "POST",
        headers: { origin, "content-type": "application/json" },
        body: JSON.stringify(input),
      },
    ),
    { params: Promise.resolve({ edition: "test-cup", fixtureId }) },
  );
}
vi.mock("../../src/lib/osu-api", () => ({ osuApi: vi.fn() }));
vi.mock("../../src/lib/osu-matches", async (original) => ({
  ...(await original<typeof import("../../src/lib/osu-matches")>()),
  fetchMatchSource: vi.fn(),
}));
const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 290001, username: "Synthetic Result Admin" };
const referee = { osuId: 290002, username: "Synthetic Result Referee" };
const mapper = { osuId: 290003, username: "Synthetic Result Mappooler" };
const outsider = { osuId: 290004, username: "Synthetic Ordinary Player" };
const confirm = {
  confirmed: true,
};
describe.skipIf(!url)(
  "authoritative MP import, review, approval and publication",
  () => {
    let scratch: string;
    let fixtureId: string;
    let poolId: string;
    let source: MatchSource;
    let fixtureBody: Record<string, unknown>;
    let actualFetch: typeof fetchMatchSource;
    beforeAll(async () => {
      assertTestDatabase(url);
      scratch = mkdtempSync(join(tmpdir(), "oclr-results-"));
      fixtureEditions = [edition];
      vi.stubEnv("DATABASE_URL", url!);
      vi.stubEnv("APP_URL", origin);
      vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "1a".repeat(32));
      vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
      actualFetch = (
        await vi.importActual<typeof import("../../src/lib/osu-matches")>(
          "../../src/lib/osu-matches",
        )
      ).fetchMatchSource;
    });
    async function makeSource(
      changed = false,
      gameOffset = 0,
      homeDisconnect = false,
    ) {
      const roster = (await fixtureForReview(admin, "test-cup", fixtureId))
        .teams;
      const ids = roster.flatMap((t) => t.members.map((m) => m.osuId));
      const games = [
        syntheticApiGame(1, changed ? 100 : 200, changed ? 200 : 100),
        syntheticApiGame(2, 100, 200),
        syntheticApiGame(3),
      ].map((g) => ({
        ...g,
        id: g.id + gameOffset,
        scores: g.scores.map((s, i) => ({ ...s, user_id: ids[i] })),
      }));
      if (homeDisconnect) games[1].scores.splice(1, 1);
      vi.mocked(osuApi).mockResolvedValue(
        syntheticPage(games.map((g, i) => syntheticEvent(i + 1, g))),
      );
      return actualFetch(syntheticMatchId);
    }
    beforeEach(async () => {
      vi.mocked(fetchMatchSource).mockReset();
      vi.mocked(osuApi).mockReset();
      await db().execute(sql`TRUNCATE edition_state, users CASCADE`);
      await seedEditions(fixtureEditions);
      const home = await seedPublicDirectory(291001);
      const away = await seedPublicDirectory(292001);
      await db().insert(users).values([admin, referee, mapper, outsider]);
      await db()
        .insert(staffRoles)
        .values([
          {
            userId: referee.osuId,
            role: "referee",
            editionSlug: "test-cup",
            grantedBy: admin.osuId,
          },
          {
            userId: mapper.osuId,
            role: "mappooler",
            editionSlug: "test-cup",
            grantedBy: admin.osuId,
          },
        ]);
      let maps = await mappoolCommand(admin, "test-cup", {
        ...confirm,
        action: "round_create",
        stage: "group",
        name: "Synthetic Result Round",
        position: 1,
      });
      const roundId = maps.rounds[0].id;
      maps = await mappoolCommand(admin, "test-cup", {
        ...confirm,
        action: "pool_create",
        roundId,
        name: "Synthetic Result Pool",
      });
      poolId = maps.pools[0].id;
      await db()
        .insert(mappoolEntries)
        .values(
          [1, 2, 3].map((position) => ({
            poolId,
            category: "NM" as const,
            position,
            beatmapId: 10000 + position,
            metadata: {
              setId: 42,
              artist: "Synthetic Artist",
              title: `Synthetic Map ${position}`,
              difficulty: "Synthetic Difficulty",
              mapper: "Synthetic Mapper",
              stars: 4,
              bpm: 180,
              duration: 90,
            },
          })),
        );
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "round_rules",
        roundId,
        expectedVersion: 0,
        scoringRules: syntheticScoringRules,
        standingsRules: null,
      });
      fixtureBody = {
        ...confirm,
        action: "create",
        label: "Synthetic Result Fixture",
        roundId,
        homeTeamId: home.teamId,
        awayTeamId: away.teamId,
        position: 1,
        scheduledAt: null,
        timeZone: "Asia/Taipei",
        status: "scheduled",
        mappoolId: poolId,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
        refereeIds: [referee.osuId],
      };
      fixtureId = (await fixtureCommand(admin, "test-cup", fixtureBody))
        .fixtures[0].id;
      source = await makeSource();
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
    });
    afterAll(async () => {
      await closeDb();
      vi.unstubAllEnvs();
      rmSync(scratch, { recursive: true, force: true });
    });
    function base(view: MatchReview) {
      return {
        ...confirm,
        requestKey: randomUUID(),
        expectedVersion: view.context.result?.version ?? 0,
        expectedFixtureVersion: view.context.fixture.version,
      };
    }
    async function imported(id = fixtureId) {
      const view = await matchReview(referee, "test-cup", id);
      return importFixtureMatch(referee, "test-cup", id, {
        ...base(view),
        match: String(syntheticMatchId),
      });
    }
    function submission(view: MatchReview) {
      return {
        ...base(view),
        action: "submit",
        importId: view.importId!,
        rulesConfirmed: true,
        sourceChangesConfirmed: true,
        publicNote: "Synthetic public result note",
        decisions: view.source!.games.map((g) => ({
          gameId: g.id,
          included: true,
          complianceConfirmed: true,
          reason: "Synthetic explicit game review",
          substitutions: [],
        })),
      };
    }
    async function approved(view: MatchReview) {
      return (
        await resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "approve",
          revision: view.context.result!.currentRevision,
        })
      ).review;
    }
    async function publishFixture(expectedVersion = 0) {
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId,
        expectedVersion,
        published: true,
      });
    }
    async function published(view: MatchReview) {
      if (!view.context.fixture.publishedAt) {
        await publishFixture(view.context.fixture.version);
        view = await matchReview(admin, "test-cup", fixtureId);
      }
      return (
        await resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "publish",
          revision: view.context.result!.currentRevision,
          progressionAcknowledged: true,
        })
      ).review;
    }
    const webhook =
      "https://discord.com/api/webhooks/123456789012345678/fixture-token";
    const canonical =
      "https://discord.com/api/v10/webhooks/123456789012345678/fixture-token";
    const secondWebhook =
      "https://discord.com/api/webhooks/123456789012345679/other-fixture-token";
    const messageId = "123456789012345680";
    const enable = {
      expectedRevision: 0,
      enabled: true,
      locale: "en",
      webhookUrl: webhook,
    };

    it("tests the saved edition webhook without publishing results or retrying the send", async () => {
      routeActor = admin;
      const post = (requestOrigin: string) =>
        discordTestRoute(
          new Request(
            `${origin}/api/admin/tournaments/test-cup/discord-results`,
            {
              method: "POST",
              headers: {
                origin: requestOrigin,
                "content-type": "application/json",
              },
              body: JSON.stringify({ expectedRevision: 0 }),
            },
          ),
          { params: Promise.resolve({ edition: "test-cup" }) },
        );
      expect((await post("https://other.example.test")).status).toBe(403);
      expect((await post(origin)).status).toBe(400);

      await saveDiscordResultSettings(admin, "test-cup", {
        ...enable,
        enabled: false,
        locale: "zh-Hant",
      });
      await saveDiscordResultSettings(admin, "private-test-cup", {
        ...enable,
        webhookUrl: secondWebhook,
      });
      const send = vi.fn<typeof fetch>(async () =>
        Response.json({ id: messageId }),
      );
      await expect(
        sendDiscordResultTest(
          outsider,
          "test-cup",
          { expectedRevision: 1 },
          send,
        ),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        sendDiscordResultTest(admin, "test-cup", { expectedRevision: 0 }, send),
      ).rejects.toMatchObject({ status: 409 });
      expect(send).not.toHaveBeenCalled();

      const testSaved = () =>
        sendDiscordResultTest(admin, "test-cup", { expectedRevision: 1 }, send);
      const attempts = await Promise.allSettled([testSaved(), testSaved()]);
      expect(attempts).toEqual(
        expect.arrayContaining([
          { status: "fulfilled", value: { delivered: true } },
          {
            status: "rejected",
            reason: expect.objectContaining({ status: 429 }),
          },
        ]),
      );
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0]).toBe(`${canonical}?wait=true`);
      expect(send.mock.calls[0][1]).toMatchObject({
        method: "POST",
        redirect: "error",
      });
      expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: "測試賽果通知",
            description: expect.stringContaining("test-cup"),
          },
        ],
      });
      send.mockResolvedValueOnce(
        Response.json({ message: secondWebhook }, { status: 404 }),
      );
      await expect(
        sendDiscordResultTest(
          admin,
          "private-test-cup",
          { expectedRevision: 1 },
          send,
        ),
      ).rejects.toMatchObject({
        status: 502,
        message: "discord_failure_rejected",
      });
      expect(send).toHaveBeenCalledTimes(2);
      expect(await db().select().from(discordResultDeliveries)).toHaveLength(0);
      expect(await db().select().from(matchResults)).toHaveLength(0);
      const audit = await db()
        .select()
        .from(editionEvents)
        .where(eq(editionEvents.kind, "discord_result_test_requested"));
      expect(audit).toHaveLength(2);
      expect(JSON.stringify(audit)).not.toContain("fixture-token");
    });

    it("keeps edition destinations encrypted, scoped, and out of projections and audit", async () => {
      await db().insert(staffRoles).values({
        userId: outsider.osuId,
        role: "admin",
        editionSlug: "private-test-cup",
        grantedBy: admin.osuId,
      });
      routeActor = admin;
      const configure = (body: unknown, requestOrigin = origin) =>
        discordSettingsRoute(
          new Request(
            `${origin}/api/admin/tournaments/test-cup/discord-results`,
            {
              method: "PATCH",
              headers: {
                origin: requestOrigin,
                "content-type": "application/json",
              },
              body: JSON.stringify(body),
            },
          ),
          { params: Promise.resolve({ edition: "test-cup" }) },
        );
      expect(
        (await configure(enable, "https://elsewhere.example.test")).status,
      ).toBe(403);
      expect(
        (
          await configure({
            ...enable,
            webhookUrl: "https://elsewhere.example.test/webhook",
          })
        ).status,
      ).toBe(400);
      const response = await configure(enable);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const saved = await response.json();
      expect(saved).toMatchObject({
        revision: 1,
        configured: true,
        enabled: true,
        locale: "en",
      });
      expect(JSON.stringify(saved)).not.toContain("fixture-token");
      await saveDiscordResultSettings(outsider, "private-test-cup", {
        ...enable,
        webhookUrl: secondWebhook,
      });
      expect(
        await discordResultSettingsForAdmin(outsider, "test-cup"),
      ).toBeNull();
      await expect(
        saveDiscordResultSettings(outsider, "test-cup", enable),
      ).rejects.toMatchObject({ status: 403 });
      expect((await configure(enable)).status).toBe(409);
      const [before] = await db()
        .select()
        .from(discordResultSettings)
        .where(eq(discordResultSettings.editionSlug, "test-cup"));
      expect(before.sealedUrl).not.toContain("fixture-token");
      expect(
        (
          await configure({
            ...enable,
            expectedRevision: 1,
            webhookUrl: "",
            locale: "zh-Hant",
          })
        ).status,
      ).toBe(200);
      const [after] = await db()
        .select()
        .from(discordResultSettings)
        .where(eq(discordResultSettings.editionSlug, "test-cup"));
      expect(after.destinationId).toBe(before.destinationId);
      expect(after.sealedUrl).toBe(before.sealedUrl);
      expect(
        JSON.stringify(await publicConfigurationModel("test-cup")),
      ).not.toContain("sealedUrl");
      expect(
        JSON.stringify(await db().select().from(editionEvents)),
      ).not.toContain("fixture-token");
      const removed = await configure({
        expectedRevision: 2,
        enabled: false,
        locale: "zh-Hant",
        remove: true,
      });
      expect(await removed.json()).toMatchObject({
        configured: false,
        enabled: false,
        revision: 3,
      });
      expect(
        await discordResultSettingsForAdmin(outsider, "private-test-cup"),
      ).toMatchObject({ configured: true, enabled: true });
    });

    it("sends the public image and rundown, corrects, reposts and withdraws the current message", async () => {
      async function readImage(init?: RequestInit) {
        const form = await new Response(init?.body, {
          headers: init?.headers,
        }).formData();
        const file = form.get("files[0]") as File;
        expect(file.type).toBe("image/png");
        expect(
          Buffer.from(await file.arrayBuffer())
            .subarray(1, 4)
            .toString(),
        ).toBe("PNG");
        return JSON.parse(String(form.get("payload_json")));
      }
      await saveDiscordResultSettings(admin, "test-cup", enable);
      await saveDiscordResultSettings(admin, "private-test-cup", {
        ...enable,
        webhookUrl: secondWebhook,
      });
      const start = new Date("2026-12-04T14:00:00Z");
      await db()
        .update(fixtures)
        .set({ scheduledAt: start })
        .where(eq(fixtures.id, fixtureId));
      await db().insert(fixtureStreams).values({
        fixtureId,
        userId: mapper.osuId,
        assignedBy: admin.osuId,
        source: "staff",
        confirmedTimeZone: "Asia/Taipei",
        confirmedScheduledAt: start,
      });
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = await approved(view);
      const send = vi.fn<typeof fetch>(async () =>
        Response.json({ id: messageId }),
      );
      await drainDiscordResults(send);
      expect(send).not.toHaveBeenCalled();
      expect(await db().select().from(discordResultDeliveries)).toHaveLength(0);

      view = await published(view);
      expect(send).not.toHaveBeenCalled();
      await Promise.all([drainDiscordResults(send), drainDiscordResults(send)]);
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0][0]).toBe(`${canonical}?wait=true`);
      const firstBody = await readImage(send.mock.calls[0][1]);
      expect(firstBody).toMatchObject({
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: "Published match result",
            url: `${origin}/tournaments/test-cup/matches/${fixtureId}`,
            description: expect.stringContaining("2–1"),
            image: { url: "attachment://oclr-result.png" },
          },
          { description: expect.stringContaining("**2–1**") },
        ],
      });
      const summary = firstBody.embeds[0].description;
      expect(summary).toContain(`**Referee** · ${referee.username}`);
      expect(summary).toContain(`**Streamer** · ${mapper.username}`);
      expect(summary).toContain(
        `**Match time** · <t:${start.getTime() / 1000}:F>`,
      );
      expect(firstBody.embeds[1].description.split("\n").slice(0, 2)).toEqual([
        "🟥 Red Team · Synthetic Directory Team 291001",
        "🟦 Blue Team · Synthetic Directory Team 292001",
      ]);
      expect(JSON.stringify(firstBody)).not.toContain(
        "Synthetic public result note",
      );

      vi.mocked(fetchMatchSource).mockResolvedValue(await makeSource(true));
      view = await imported();
      const correction = submission(view);
      correction.decisions[2] = {
        ...correction.decisions[2],
        included: false,
        reason: "Synthetic game after the corrected series finished",
      };
      view = (await resultCommand(referee, "test-cup", fixtureId, correction))
        .review;
      view = await published(await approved(view));
      await drainDiscordResults(send);
      expect(send).toHaveBeenCalledTimes(2);
      expect(send.mock.calls[1][0]).toBe(`${canonical}/messages/${messageId}`);
      expect(send.mock.calls[1][1]?.method).toBe("PATCH");
      expect(await readImage(send.mock.calls[1][1])).toMatchObject({
        embeds: [
          {
            title: "Corrected match result",
            description: expect.stringContaining("0–2"),
          },
          { description: expect.stringContaining("**0–2**") },
        ],
      });

      const repost = { ...base(view), action: "repost_discord" };
      await expect(
        resultCommand(referee, "test-cup", fixtureId, repost),
      ).rejects.toMatchObject({ status: 403 });
      await resultCommand(admin, "test-cup", fixtureId, repost);
      await resultCommand(admin, "test-cup", fixtureId, repost);
      const status = () =>
        discordResultRepostStatus(
          admin,
          "test-cup",
          fixtureId,
          repost.requestKey,
        );
      expect(await status()).toMatchObject({ status: "pending" });
      const newId = "123456789012345688";
      send
        .mockResolvedValueOnce(Response.json({ id: messageId }))
        .mockResolvedValueOnce(Response.json({ id: newId }));
      await drainDiscordResults(send);
      expect(send.mock.calls[2][1]?.method).toBe("PATCH");
      expect(JSON.parse(String(send.mock.calls[2][1]?.body))).toMatchObject({
        attachments: [],
        embeds: [{ title: "Latest match result" }],
      });
      expect(send.mock.calls[3][1]?.method).toBe("POST");
      await readImage(send.mock.calls[3][1]);
      expect(await status()).toMatchObject({ status: "sent" });
      await resultCommand(admin, "test-cup", fixtureId, {
        ...base(view),
        action: "unpublish",
      });
      send.mockResolvedValueOnce(Response.json({ id: newId }));
      await drainDiscordResults(send);
      expect(send).toHaveBeenCalledTimes(5);
      expect(send.mock.calls[4][0]).toBe(`${canonical}/messages/${newId}`);
      expect(JSON.parse(String(send.mock.calls[4][1]?.body))).toEqual({
        attachments: [],
        allowed_mentions: { parse: [] },
        embeds: [
          {
            title: "Match result withdrawn",
            url: `${origin}/tournaments/test-cup/matches/${fixtureId}`,
          },
        ],
      });
    });

    it("retries rate limits, stops on ambiguous sends, and cancels work when a destination changes", async () => {
      await saveDiscordResultSettings(admin, "test-cup", enable);
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = await published(await approved(view));

      const send = vi.fn<typeof fetch>(async () =>
        Response.json({ id: messageId }),
      );
      send
        .mockResolvedValueOnce(
          new Response(null, {
            status: 429,
            headers: { "Retry-After": "120" },
          }),
        )
        .mockRejectedValueOnce(new Error("Synthetic lost response"));
      await drainDiscordResults(send);
      await drainDiscordResults(send);
      expect(send).toHaveBeenCalledTimes(1);
      const [delayed] = await db().select().from(discordResultDeliveries);
      expect(delayed).toMatchObject({
        status: "pending",
        failure: "rate_limited",
      });
      expect(delayed.nextAttemptAt.getTime()).toBeGreaterThan(
        Date.now() + 100_000,
      );
      await db()
        .update(discordResultDeliveries)
        .set({ nextAttemptAt: new Date(0) });
      await drainDiscordResults(send);
      await drainDiscordResults(send);
      expect(send).toHaveBeenCalledTimes(2);
      expect(
        await discordResultSettingsForAdmin(admin, "test-cup"),
      ).toMatchObject({
        attentionCount: 1,
        recent: [{ status: "attention", failure: "uncertain" }],
      });
      await saveDiscordResultSettings(admin, "test-cup", {
        ...enable,
        expectedRevision: 1,
        webhookUrl: secondWebhook,
      });
      view = (
        await resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "unpublish",
        })
      ).review;
      await published(view);
      await saveDiscordResultSettings(admin, "test-cup", {
        ...enable,
        expectedRevision: 2,
        webhookUrl: "",
        enabled: false,
      });
      await drainDiscordResults(send);
      expect(send).toHaveBeenCalledTimes(2);
      expect(await db().select().from(discordResultDeliveries)).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            status: "attention",
            failure: "uncertain",
          }),
          expect.objectContaining({
            status: "cancelled",
            failure: "destination_changed",
          }),
        ]),
      );
    });

    it("includes published maps without a scheduled fixture time using MP play times", async () => {
      source.games[2].startTime = null;
      for (const game of source.games)
        for (const score of game.scores) score.total! *= 10_000;
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      await published(await approved(view));
      const vodUrl = "https://video.example.test/synthetic-approved-match";
      await db().insert(fixtureRecordings).values({ fixtureId, vodUrl });
      expect((await publicFixture("test-cup", fixtureId))?.result?.vodUrl).toBe(
        vodUrl,
      );
      const before = (await publicFixture("test-cup", fixtureId))!;
      const uid = source.games[0].scores[0].osuId!;
      const participation = await publicPlayer(uid);
      const unscheduled = await playerMapPerformance(participation);
      expect(unscheduled).toMatchObject({
        mapsPlayed: 3,
        mapsWon: 2,
        mapsLost: 1,
      });
      expect(unscheduled.editions[0].maps.map((row) => row.at).sort()).toEqual(
        source.games.map((game) => game.startTime ?? game.endTime).sort(),
      );
      // Weekly awards still use the scheduled fixture time, independently of play time.
      expect(
        (await approvedRatingGames("test-cup", db())).every(
          (game) => game.at === null,
        ),
      ).toBe(true);
      await db()
        .update(fixtures)
        .set({ scheduledAt: new Date("2026-10-03T12:00:00Z") })
        .where(eq(fixtures.id, fixtureId));
      expect(await playerMapPerformance(participation)).toEqual(unscheduled);
      expect((await publicFixture("test-cup", fixtureId))!.result).toEqual(
        before.result,
      );
    });

    it("keeps each fixture's reviewed slots when two same-round pools share beatmaps", async () => {
      const uid = source.games[0].scores[0].osuId!;
      const firstFixtureId = fixtureId;
      const secondPoolId = randomUUID();
      await db()
        .update(mappools)
        .set({ publishedAt: new Date() })
        .where(eq(mappools.id, poolId));
      await db()
        .insert(mappools)
        .values({
          id: secondPoolId,
          editionSlug: "test-cup",
          roundId: fixtureBody.roundId as string,
          name: "Synthetic second pool",
          publishedAt: new Date(),
        });
      await db()
        .insert(mappoolEntries)
        .values(
          [1, 2, 3].map((position) => ({
            poolId: secondPoolId,
            category: "HD" as const,
            position: position + 6,
            beatmapId: 10000 + position,
            metadata: {
              setId: 42,
              artist: "Synthetic Artist",
              title: "Synthetic Map",
              difficulty: "Synthetic Difficulty",
              mapper: "Synthetic Mapper",
              stars: 4,
              bpm: 180,
              duration: 90,
            },
          })),
        );
      for (const second of [false, true]) {
        if (second) {
          const board = await fixtureCommand(admin, "test-cup", {
            ...fixtureBody,
            label: "Synthetic second fixture",
            position: 2,
            mappoolId: secondPoolId,
          });
          fixtureId = board.fixtures.find((f) => f.id !== firstFixtureId)!.id;
          source = await makeSource(false, 100);
          // HD is the reviewed slot category; keep the actual MP mods compliant.
          for (const game of source.games) game.mods = ["HD"];
        }
        for (const game of source.games)
          for (const score of game.scores) score.total! *= 10_000;
        vi.mocked(fetchMatchSource).mockResolvedValue(source);
        let view = await imported();
        view = (
          await resultCommand(referee, "test-cup", fixtureId, submission(view))
        ).review;
        await published(await approved(view));
        const id = second ? secondPoolId : poolId;
        const detail = (await publicFixture("test-cup", fixtureId))?.details;
        const entries = await db()
          .select()
          .from(mappoolEntries)
          .where(eq(mappoolEntries.poolId, id));
        expect(detail?.games.map((game) => game.poolSlot)).toEqual(
          source.games.map((game, index) => ({
            poolId: id,
            poolName: expect.any(String),
            slot: second ? `HD${index + 7}` : `NM${index + 1}`,
            anchor: `map-${entries.find((entry) => entry.beatmapId === game.beatmapId)!.id}`,
          })),
        );
      }
      for (const entry of await db()
        .select()
        .from(mappoolEntries)
        .where(sql`${mappoolEntries.poolId} in (${poolId}, ${secondPoolId})`)) {
        const fetchedAt = "2026-10-01T00:00:00Z";
        const checksum = "a".repeat(32);
        await db()
          .update(mappoolEntries)
          .set({
            metadata: {
              ...entry.metadata,
              checksum,
              mode: "osu",
              difficultySnapshot: {
                beatmapId: entry.beatmapId,
                ruleset: "osu",
                fetchedAt,
                checksum,
                base: {
                  stars: 4,
                  bpm: 180,
                  duration: 90,
                  ar: 9,
                  od: 8,
                  cs: 4,
                  hp: 5,
                },
                variants:
                  entry.category === "HD"
                    ? {
                        HD: {
                          configuration: "HD",
                          ruleset: "osu",
                          mods: ["HD"],
                          stars: 4,
                          maxCombo: null,
                          values: {},
                          fetchedAt,
                        },
                      }
                    : {},
              },
            },
          })
          .where(eq(mappoolEntries.id, entry.id));
      }
      const selected = (await readTournament("test-cup", db(), true))!.edition;
      const analyze = () =>
        chatTechnicalAnalysis(
          { kind: "player", uid },
          selected,
          "/tournaments/test-cup",
          "",
        );
      expect(await analyze()).toMatchObject({
        status: "player",
        report: {
          publishedPlays: 6,
          usable: { games: 6 },
          seasons: [
            {
              edition: "test-cup",
              statisticsUrl: "https://oclr.org/tournaments/test-cup/schedule",
            },
          ],
        },
      });
      // Editing current pool rows must not relabel the published revision.
      await db()
        .update(mappoolEntries)
        .set({ category: "HR" })
        .where(eq(mappoolEntries.poolId, secondPoolId));
      expect(
        (await publicFixture("test-cup", fixtureId))?.details?.games.map(
          (game) => game.poolSlot,
        ),
      ).toEqual([undefined, undefined, undefined]);
      expect(await analyze()).toMatchObject({
        status: "player",
        report: { publishedPlays: 6, usable: { games: 3 } },
      });
      const performance = await playerMapPerformance(await publicPlayer(uid));
      expect(performance.mapsPlayed).toBe(6);
      const maps = performance.editions[0].maps;
      expect(
        maps
          .filter((m) => m.fixtureId === firstFixtureId)
          .map((m) => m.slot)
          .sort(),
      ).toEqual(["NM1", "NM2", "NM3"]);
      expect(
        maps
          .filter((m) => m.fixtureId === fixtureId)
          .map((m) => m.slot)
          .sort(),
      ).toEqual(["HD7", "HD8", "HD9"]);
      expect(maps.filter((m) => m.category === "HD")).toHaveLength(3);
    });

    it("keeps Series grades in sync with match details when osu! omits zero judgements", async () => {
      const [first, second] = source.games;
      const cases = [
        { game: first, slot: 0, great: 97, ok: 3, mods: [], grade: "S" },
        { game: first, slot: 1, great: 97, ok: 3, mods: ["HD"], grade: "SH" },
        { game: first, slot: 2, great: 100, ok: null, mods: [], grade: "SS" },
        {
          game: first,
          slot: 3,
          great: 100,
          ok: null,
          mods: ["HD"],
          grade: "SSH",
        },
        { game: second, slot: 0, great: 88, ok: 12, mods: [], grade: "A" },
      ];
      for (const { game, slot, great, ok, mods } of cases) {
        const score = game.scores[slot];
        score.providerFields.type = "legacy_match_score";
        score.hitCounts = { great, ok, meh: null, miss: null };
        score.accuracy = (3 * great + (ok ?? 0)) / 300;
        score.mods = mods;
      }
      const view = await imported();
      const submitted = await resultCommand(
        referee,
        "test-cup",
        fixtureId,
        submission(view),
      );
      await published(await approved(submitted.review));

      const series = await publicSeasonSeries("test-cup", true);
      const fixture = await publicFixture("test-cup", fixtureId);
      for (const { game, slot, grade } of cases) {
        const { osuId } = game.scores[slot];
        const detail = fixture!.details!.games.find(
          (g) => g.gameId === game.id,
        )!;
        const rated = series!.games.find((g) => g.gameId === game.id)!;
        const score = detail.scores.find((s) => s.osuId === osuId)!;
        expect(playGradeFor(detail, score)).toBe(grade);
        expect(rated.scores.find((s) => s.userId === osuId)?.grade).toBe(grade);
      }
      expect(
        series!.games
          .find((g) => g.gameId === source.games[2].id)!
          .scores.every((score) => score.grade === null),
      ).toBe(true);
    });

    it("uses the edition EZ multiplier for approved statistics while preserving raw and reviewed results", async () => {
      source.games[0].scores[0].mods = ["EZ"];
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      await published(await approved(view));
      const before = (await publicFixture("test-cup", fixtureId))!;
      const saved = (await readTournament("test-cup"))!;
      const e = saved.edition;
      await tournamentCommand(admin, "test-cup", {
        action: "general",
        expectedRevision: saved.revision,
        confirmed: true,
        name: e.name,
        season: e.season,
        summary: e.summary,
        status: e.status,
        timeZone: e.timeZone,
        branding: e.branding,
        ezScoreMultiplier: 2,
      });
      const games = await approvedRatingGames("test-cup", db());
      const raw = source.games[0].scores[0];
      const adjusted = games
        .find((g) => g.gameId === source.games[0].id)!
        .scores.find((s) => s.userId === raw.osuId)!;
      expect(adjusted).toMatchObject({
        rawTotal: raw.total,
        total: Math.round(raw.total! * 2),
        scoreMultiplier: 2,
        mods: ["EZ"],
      });
      const after = (await publicFixture("test-cup", fixtureId))!;
      expect(after.result).toEqual(before.result);
      const detail = after.details!.games[0].scores.find(
        (s) => s.osuId === raw.osuId,
      )!;
      expect(detail.total).toBe(raw.total);
      expect(detail.statisticsTotal).toBe(adjusted.total);
      const playerRating = (fixture: typeof before) =>
        fixture.details!.rating!.players.find((p) => p.userId === raw.osuId)!;
      expect(playerRating(after).mra).toBeGreaterThan(playerRating(before).mra);
      expect(await approvedRatingGames("test-cup", db())).toEqual(games);
    });

    it("publishes exhibition results separately while official ratings, progression and career keep only the formal fixture", async () => {
      let view = await imported();
      const { rulesConfirmed, ...unconfirmed } = submission(view);
      expect(rulesConfirmed).toBe(true);
      await expect(
        resultCommand(referee, "test-cup", fixtureId, unconfirmed),
      ).rejects.toMatchObject({
        status: 400,
        message: "Confirm the approved scoring rules before submitting.",
      });
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = await published(await approved(view));
      const officialId = fixtureId;
      const officialRound = view.context.round.id;
      const homeId = view.context.fixture.homeTeamId;
      const playerId = view.context.teams[0].members[0].osuId;
      const before = await playerCompetitionRecord(
        await publicPlayer(playerId),
      );
      expect(before.matches).toBe(1);
      const created = await mappoolCommand(admin, "test-cup", {
        ...confirm,
        action: "round_create",
        stage: "exhibition",
        name: "Grand Finals",
        position: 1,
      });
      const round = created.rounds.find((r) => r.stage === "exhibition")!;
      await expect(
        mappoolCommand(admin, "test-cup", {
          ...confirm,
          action: "round_edit",
          roundId: round.id,
          expectedVersion: round.version,
          stage: "knockout",
          name: "Forged official",
          position: 1,
        }),
      ).rejects.toMatchObject({ status: 400 });
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "round_rules",
        roundId: round.id,
        expectedVersion: round.version,
        scoringRules: syntheticScoringRules,
        standingsRules: null,
      });
      const workspace = await fixtureCommand(admin, "test-cup", {
        ...fixtureBody,
        roundId: round.id,
        mappoolId: null,
        label: "Exhibition Final",
      });
      const exhibition = workspace.fixtures.find(
        (f) => f.roundId === round.id,
      )!;
      fixtureId = exhibition.id;
      const { refereeIds, ...fields } = fixtureBody;
      const edited = await fixtureCommand(admin, "test-cup", {
        ...fields,
        action: "edit",
        fixtureId,
        expectedVersion: exhibition.version,
        roundId: round.id,
        mappoolId: null,
        label: exhibition.label,
        status: "ended",
      });
      expect(edited.fixtures.find((f) => f.id === fixtureId)).toMatchObject({
        status: "ended",
        refereeIds,
      });
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId,
        expectedVersion: exhibition.version + 1,
        published: true,
      });
      expect(await publicFixture("test-cup", fixtureId)).toMatchObject({
        status: "ended",
        result: null,
      });
      source = await makeSource(false, 10000);
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
      view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      // This fixture's compliant games produce the same scores under the
      // older sum policy. Restore its saved rule snapshot as on a pre-upgrade submission.
      expect(view.current?.proposal?.rulesSnapshot).toBeNull();
      await db()
        .update(resultRevisions)
        .set({
          proposal: {
            ...view.current!.proposal!,
            rulesSnapshot: view.context.round.scoringRules,
          },
        })
        .where(eq(resultRevisions.fixtureId, fixtureId));
      await published(await approved(view));
      const competition = (await publicCompetition("test-cup"))!;
      expect(
        competition.fixtures.map((f) => [f.id, f.stage, Boolean(f.result)]),
      ).toEqual(
        expect.arrayContaining([
          [officialId, "group", true],
          [fixtureId, "exhibition", true],
        ]),
      );
      expect(
        (await publicFixture("test-cup", fixtureId))?.details?.rating,
      ).toBeNull();
      expect(await publicMatchRating("test-cup", fixtureId)).toBeNull();
      const games = await approvedRatingGames("test-cup", db());
      expect(games).toHaveLength(3);
      expect(games.every((game) => game.fixtureId === officialId)).toBe(true);
      expect(
        (await publicRoundRatings("test-cup")).map((r) => r.roundId),
      ).toEqual([officialRound]);
      expect(
        (
          await staffRoundRatings(
            "test-cup",
            db(),
            games,
            await ratingIdentities("test-cup", db()),
          )
        ).map((r) => r.roundId),
      ).toEqual([officialRound]);
      const career = await playerCompetitionRecord(
        await publicPlayer(playerId),
      );
      expect(career.matches).toBe(before.matches);
      expect(career.wins).toBe(before.wins);
      expect(career.championships).toBe(before.championships);
      // A formally named exhibition cannot become a knockout progression source.
      const ko = await mappoolCommand(admin, "test-cup", {
        ...confirm,
        action: "round_create",
        stage: "knockout",
        name: "Formal final",
        position: 1,
      });
      await expect(
        fixtureCommand(admin, "test-cup", {
          ...fixtureBody,
          roundId: ko.rounds.find((r) => r.stage === "knockout")!.id,
          mappoolId: null,
          label: "Bad progression",
          homeTeamId: homeId,
          homeSourceId: fixtureId,
          homeSourceOutcome: "winner",
        }),
      ).rejects.toMatchObject({ status: 400 });
    });
    it("suggests the saved IRC room without importing it or reviving a previous MP binding", async () => {
      await db().insert(refereeMpBindings).values({
        fixtureId,
        matchId: syntheticMatchId,
        revision: 1,
        enabled: false,
        dependencyFingerprint: createHash("sha256")
          .update("old-dependency")
          .digest("hex"),
        actorId: referee.osuId,
      });
      const review = () => matchReview(referee, "test-cup", fixtureId);
      expect((await review()).refereeMpId).toBeUndefined();
      const roomId = syntheticMatchId + 1;
      const [connection] = await db()
        .insert(refereeIrcConnections)
        .values({
          fixtureId,
          editionSlug: "test-cup",
          actorId: referee.osuId,
          desktopSessionId: randomUUID(),
          ircUsername: referee.username,
          roomId,
          status: "disconnected",
        })
        .returning();
      expect(await review()).toMatchObject({
        assignedReferees: [referee.username],
        refereeMpId: roomId,
        source: null,
        importId: null,
      });
      await db()
        .update(refereeIrcConnections)
        .set({ status: "revoked" })
        .where(eq(refereeIrcConnections.id, connection.id));
      await db()
        .update(refereeMpBindings)
        .set({ enabled: true })
        .where(eq(refereeMpBindings.fixtureId, fixtureId));
      expect((await review()).refereeMpId).toBeUndefined();
      expect(fetchMatchSource).not.toHaveBeenCalled();
    });
    it("adopts a saved referee-room MP snapshot when no review import was selected", async () => {
      const roomId = syntheticMatchId + 7;
      await db().insert(refereeIrcConnections).values({
        fixtureId,
        editionSlug: "test-cup",
        actorId: referee.osuId,
        desktopSessionId: randomUUID(),
        ircUsername: referee.username,
        roomId,
        status: "disconnected",
      });
      const [saved] = await db()
        .insert(matchImports)
        .values({
          fixtureId,
          externalMatchId: roomId,
          fingerprint: source.fingerprint,
          source: { ...source, match: { ...source.match, id: roomId } },
          createdBy: referee.osuId,
        })
        .returning();

      const view = await matchReview(referee, "test-cup", fixtureId);
      expect(view).toMatchObject({
        refereeMpId: roomId,
        importId: saved.id,
        source: { match: { id: roomId } },
      });
      const { review } = await resultCommand(
        referee,
        "test-cup",
        fixtureId,
        submission(view),
      );
      expect(review.current?.importId).toBe(saved.id);
      expect(review.context.result?.latestImportId).toBe(saved.id);
    });
    async function recordRefereeSeries({ bindRoom = false } = {}) {
      const [tb] = await db()
        .update(mappoolEntries)
        .set({ category: "TB", position: 1 })
        .where(
          and(
            eq(mappoolEntries.poolId, poolId),
            eq(mappoolEntries.beatmapId, 10003),
          ),
        )
        .returning();
      await db()
        .insert(mappoolEntries)
        .values(
          [4, 5].map((position) => ({
            poolId,
            category: "NM" as const,
            position,
            beatmapId: 10000 + position,
            metadata: tb.metadata,
          })),
        );
      let workspace = await refereeWorkspace(referee, "test-cup", fixtureId);
      async function live(action: Record<string, unknown>, actor = referee) {
        workspace = (
          await refereeCommand(actor, "test-cup", fixtureId, {
            ...action,
            requestKey: randomUUID(),
            expectedRevision: workspace.session?.revision ?? 0,
            dependencyFingerprint: workspace.dependencyFingerprint,
          })
        ).workspace;
      }
      await live(
        {
          action: "configure_policy",
          expectedPolicyRevision: 0,
          policy: syntheticRefereePolicy,
        },
        admin,
      );
      const [home, away] = workspace.teams;
      await live({
        action: "set_order",
        firstBanTeamId: home.id,
        firstPickTeamId: home.id,
      });
      if (bindRoom)
        await db().insert(refereeMpBindings).values({
          fixtureId,
          matchId: syntheticMatchId,
          revision: 1,
          enabled: true,
          dependencyFingerprint: workspace.dependencyFingerprint,
          actorId: referee.osuId,
        });
      for (const [beatmapId, winnerTeamId] of [
        [10004, null],
        [10001, home.id],
        [10005, null],
        [10002, away.id],
        [10003, home.id],
      ] as const) {
        await live({
          action: "record_selection",
          entryId: workspace.maps.find((m) => m.beatmapId === beatmapId)!.id,
        });
        if (winnerTeamId)
          await live({
            action: "resolve_attempt",
            pickId: workspace.projection.lastSelectionId,
            status: "completed",
            winnerTeamId,
          });
      }
      source.games[2].mods = ["HD"];
      vi.mocked(fetchMatchSource).mockResolvedValue(fingerprint(source));
      return workspace;
    }
    function swapGameWinners() {
      const [first, second] = source.games;
      [first.scores, second.scores] = [second.scores, first.scores];
      vi.mocked(fetchMatchSource).mockResolvedValue(fingerprint(source));
    }
    async function drainDueReview() {
      const queued = await db()
        .update(refereeAutoReviews)
        .set({ nextAttemptAt: new Date(0) })
        .where(eq(refereeAutoReviews.fixtureId, fixtureId))
        .returning();
      expect(queued).toMatchObject([{ fixtureId, matchId: syntheticMatchId }]);
      await drainRefereeAutoReviews();
    }
    it("retries until MP closes, then approves and publishes the referee result exactly once", async () => {
      const deadline = new Date(Date.now() + 3_600_000);
      await db()
        .update(fixtures)
        .set({ scheduledAt: deadline })
        .where(eq(fixtures.id, fixtureId));
      await publishFixture();
      await saveDiscordResultSettings(admin, "test-cup", enable);
      const workspace = await recordRefereeSeries({ bindRoom: true });
      await commandPickemFixture("test-cup", admin, fixtureId, {
        action: "open",
        closesAt: deadline.toISOString(),
        fixtureVersion: workspace.fixture.version,
        scoreEnabled: true,
      });
      vi.mocked(fetchMatchSource).mockResolvedValueOnce({
        ...source,
        match: { ...source.match, endTime: null },
      });
      await drainDueReview();
      const [pending] = await db().select().from(refereeAutoReviews);
      expect(pending).toMatchObject({
        eventId: workspace.events.at(-1)!.id,
        attempts: 1,
      });
      expect(pending.nextAttemptAt.getTime()).toBeGreaterThan(Date.now());
      expect(await db().select().from(resultRevisions)).toHaveLength(0);
      expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
      expect(await db().select().from(discordResultDeliveries)).toHaveLength(0);

      await drainDueReview();
      await drainRefereeAutoReviews();
      expect(fetchMatchSource).toHaveBeenCalledTimes(2);
      expect(await db().select().from(refereeAutoReviews)).toHaveLength(0);
      const review = await matchReview(admin, "test-cup", fixtureId);
      expect(review.context.result).toMatchObject({
        state: "approved",
        currentRevision: 1,
        publishedRevision: 1,
      });
      expect(review.current?.approvedBy).toBe(-1);
      expect((await publicFixture("test-cup", fixtureId))?.result).toMatchObject({
        homeWins: 2,
        awayWins: 1,
        mpId: syntheticMatchId,
      });
      expect(await approvedRatingGames("test-cup", db())).toHaveLength(3);
      expect(await db().select().from(pickemWindows)).toMatchObject([
        { closesAt: review.context.result?.publishedAt, version: 1 },
      ]);
      expect(await db().select().from(discordResultDeliveries)).toMatchObject([
        { fixtureId, status: "pending", publishedRevision: 1 },
      ]);
      expect(
        await db()
          .select()
          .from(resultAuditEvents)
          .where(eq(resultAuditEvents.action, "result_approve_publish")),
      ).toMatchObject([
        {
          actorId: -1,
          detail: {
            automatic: true,
            triggeredBy: referee.osuId,
            refereeEventId: pending.eventId,
          },
        },
      ]);
    });
    it("uses an earlier MP import without a bound room and keeps a hidden fixture private", async () => {
      await saveDiscordResultSettings(admin, "test-cup", enable);
      const opening = structuredClone(source);
      opening.match.endTime = null;
      opening.games = opening.games.slice(0, 1);
      opening.events = opening.events.slice(0, 1);
      opening.latestEventId = opening.events[0].id;
      vi.mocked(fetchMatchSource).mockResolvedValueOnce(fingerprint(opening));
      await imported();
      await recordRefereeSeries();
      await drainDueReview();
      expect(await db().select().from(resultRevisions)).toMatchObject([
        { approvedBy: -1, proposal: { sourceFingerprint: source.fingerprint } },
      ]);
      expect(await db().select().from(matchResults)).toMatchObject([
        { state: "approved", publishedRevision: null, publishedAt: null },
      ]);
      expect(await publicFixture("test-cup", fixtureId)).toBeNull();
      expect(await db().select().from(discordResultDeliveries)).toHaveLength(0);
    });
    it("discards a late MP response after withdrawal and processes the restored result once", async () => {
      await publishFixture();
      let current = await recordRefereeSeries({ bindRoom: true });
      async function correct(action: "void_last" | "restore_last") {
        current = (
          await refereeCommand(referee, "test-cup", fixtureId, {
            action,
            requestKey: randomUUID(),
            expectedRevision: current.session!.revision,
            dependencyFingerprint: current.dependencyFingerprint,
          })
        ).workspace;
      }
      vi.mocked(fetchMatchSource).mockImplementationOnce(async () => {
        await correct("void_last");
        return source;
      });
      await drainDueReview();
      expect(await db().select().from(refereeAutoReviews)).toHaveLength(0);
      expect(await db().select().from(resultRevisions)).toHaveLength(0);
      await correct("restore_last");
      await Promise.all([drainRefereeAutoReviews(), drainRefereeAutoReviews()]);
      expect(fetchMatchSource).toHaveBeenCalledTimes(2);
      expect(await db().select().from(resultRevisions)).toMatchObject([
        { approvedBy: -1, createdBy: referee.osuId },
      ]);
      expect(await db().select().from(refereeAutoReviews)).toHaveLength(0);
    });
    it.each([
      "conflicting winners",
      "revoked assignment",
      "fixture hidden during MP lookup",
    ])(
      "leaves a completed referee series for manual review after %s",
      async (reason) => {
        await publishFixture();
        const workspace = await recordRefereeSeries({ bindRoom: true });
        if (reason === "revoked assignment") {
          await db()
            .delete(fixtureReferees)
            .where(eq(fixtureReferees.fixtureId, fixtureId));
        } else if (reason === "fixture hidden during MP lookup") {
          vi.mocked(fetchMatchSource).mockImplementationOnce(async () => {
            await fixtureCommand(admin, "test-cup", {
              ...confirm,
              action: "publish",
              fixtureId,
              expectedVersion: workspace.fixture.version,
              published: false,
            });
            return source;
          });
        } else swapGameWinners();
        await drainDueReview();
        if (reason === "revoked assignment")
          expect(fetchMatchSource).not.toHaveBeenCalled();
        else expect(fetchMatchSource).toHaveBeenCalledWith(syntheticMatchId);
        expect(await db().select().from(refereeAutoReviews)).toHaveLength(0);
        expect(await db().select().from(resultRevisions)).toHaveLength(0);
        expect(await db().select().from(resultGameClaims)).toHaveLength(0);
        if (reason === "fixture hidden during MP lookup")
          expect(await publicFixture("test-cup", fixtureId)).toBeNull();
      },
    );
    it("publishes a matching modded TB once on an Admin auto-review with progression confirmation", async () => {
      await publishFixture();
      await recordRefereeSeries({ bindRoom: true });
      const oldCommand = {
        ...base(await matchReview(admin, "test-cup", fixtureId)),
        action: "auto_approve",
      };
      await expect(
        resultCommand(admin, "test-cup", fixtureId, oldCommand),
      ).rejects.toMatchObject({ status: 400 });
      const command = { ...oldCommand, progressionAcknowledged: true };
      await expect(
        resultCommand(referee, "test-cup", fixtureId, command),
      ).rejects.toMatchObject({ status: 403 });
      expect(fetchMatchSource).not.toHaveBeenCalled();
      await expect(
        resultCommand(admin, "test-cup", fixtureId, {
          ...command,
          requestKey: randomUUID(),
          match: String(syntheticMatchId + 1),
        }),
      ).rejects.toMatchObject({ status: 409 });
      const run = () => resultCommand(admin, "test-cup", fixtureId, command);
      const { review, publicChanged } = await run();
      expect(await db().select().from(refereeAutoReviews)).toHaveLength(0);
      expect(publicChanged).toBe(true);
      expect(review.context.result).toMatchObject({
        state: "approved",
        currentRevision: 1,
        publishedRevision: 1,
      });
      expect(review.importId).toBeTruthy();
      expect(review.current).toMatchObject({
        approvedBy: admin.osuId,
        importId: review.importId,
        proposal: {
          bans: [{ beatmapId: 10004 }, { beatmapId: 10005 }],
          series: { homeWins: 2, awayWins: 1, complete: true },
          sourceFingerprint: source.fingerprint,
        },
      });
      expect(review.current?.proposal?.games[2].mods).toEqual(["HD"]);
      expect(await run()).toEqual({ review, publicChanged: false });
      expect(fetchMatchSource).toHaveBeenCalledExactlyOnceWith(
        syntheticMatchId,
      );
      expect(await db().select().from(resultGameClaims)).toHaveLength(3);
      expect(
        (await db().select().from(mappools).where(eq(mappools.id, poolId)))[0]
          .lockedAt,
      ).not.toBeNull();
      expect(
        await db()
          .select()
          .from(resultAuditEvents)
          .where(eq(resultAuditEvents.action, "result_approve_publish")),
      ).toHaveLength(1);
      expect((await publicFixture("test-cup", fixtureId))?.result).toMatchObject({
        revision: 1,
        homeWins: 2,
        awayWins: 1,
      });
    });
    it("rejects a changed room during lookup and conflicting saved MP game evidence", async () => {
      await publishFixture();
      const workspace = await recordRefereeSeries();
      const view = await imported();
      const command = {
        ...base(view),
        action: "auto_approve",
        progressionAcknowledged: true,
      };
      const run = () => resultCommand(admin, "test-cup", fixtureId, command);
      vi.mocked(fetchMatchSource).mockImplementationOnce(async () => {
        await db()
          .insert(refereeMpBindings)
          .values({
            fixtureId,
            matchId: syntheticMatchId + 1,
            revision: 1,
            enabled: true,
            dependencyFingerprint: workspace.dependencyFingerprint,
            actorId: referee.osuId,
          });
        return source;
      });
      await expect(run()).rejects.toMatchObject({ status: 409 });
      await db()
        .update(refereeMpBindings)
        .set({ matchId: syntheticMatchId })
        .where(eq(refereeMpBindings.fixtureId, fixtureId));
      const pick = workspace.projection.activeSelections.find(
        (p) => p.kind === "pick",
      )!;
      await db()
        .insert(refereeMpScores)
        .values({
          fixtureId,
          pickId: pick.id,
          attemptId: pick.attempts[0].id,
          matchId: syntheticMatchId,
          gameId: source.games[0].id,
          gameHash: "a".repeat(64),
        });
      await expect(run()).rejects.toMatchObject({ status: 409 });
      expect(
        (await matchReview(admin, "test-cup", fixtureId)).context.result,
      ).toEqual(view.context.result);
      expect(await db().select().from(resultRevisions)).toHaveLength(0);
    });
    it("refuses automatic approval when individual winners differ despite a matching 2–1 series", async () => {
      await publishFixture();
      await recordRefereeSeries();
      swapGameWinners();
      await expect(
        resultCommand(admin, "test-cup", fixtureId, {
          ...base(await matchReview(admin, "test-cup", fixtureId)),
          action: "auto_approve",
          progressionAcknowledged: true,
          match: String(syntheticMatchId),
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(fetchMatchSource).toHaveBeenCalledWith(syntheticMatchId);
      expect(await db().select().from(resultRevisions)).toHaveLength(0);
      expect(await db().select().from(resultGameClaims)).toHaveLength(0);
      expect(
        (await db().select().from(mappools).where(eq(mappools.id, poolId)))[0]
          .lockedAt,
      ).toBeNull();
    });
    it("scores saved referee EX declarations and blocks approval after the declaration changes", async () => {
      const ctx = await fixtureForReview(admin, "test-cup", fixtureId);
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "round_rules",
        roundId: ctx.round.id,
        expectedVersion: ctx.round.version,
        scoringRules: { ...syntheticScoringRules, exPlayersPerTeam: 1 },
        standingsRules: null,
      });
      let workspace = await refereeWorkspace(referee, "test-cup", fixtureId);
      async function live(action: Record<string, unknown>, actor = admin) {
        const result = await refereeCommand(actor, "test-cup", fixtureId, {
          ...action,
          requestKey: randomUUID(),
          expectedRevision: workspace.session?.revision ?? 0,
          dependencyFingerprint: workspace.dependencyFingerprint,
        });
        workspace = result.workspace;
      }
      await live({
        action: "configure_policy",
        expectedPolicyRevision: 0,
        policy: {
          commands: null,
          steps: Array.from({ length: 3 }, (_, i) => ({
            kind: "pick",
            actor: i % 2 ? "secondPick" : "firstPick",
            categories: [],
            entryIds: [],
            avoidRepeatCategory: false,
            tiedAt: null,
          })),
        },
      });
      await live({
        action: "set_order",
        firstBanTeamId: workspace.teams[0].id,
        firstPickTeamId: workspace.teams[0].id,
      });
      await live({
        action: "record_selection",
        entryId: workspace.maps.find((m) => m.beatmapId === 10001)!.id,
      });
      const pickId = workspace.projection.lastSelectionId!;
      await live({ action: "declare_ex", pickId, enabled: true }, referee);
      const wrongLineup = await imported();
      expect(wrongLineup.preview?.games[0].problems).toContain(
        "EX mode expects 1v1, but recorded 2v2.",
      );
      await expect(
        resultCommand(referee, "test-cup", fixtureId, submission(wrongLineup)),
      ).rejects.toMatchObject({
        status: 400,
        message: expect.stringContaining("EX mode expects 1v1"),
      });
      source.games[0].scores = source.games[0].scores.filter(
        (_, i) => i === 0 || i === 2,
      );
      source.fingerprint = createHash("sha256")
        .update(JSON.stringify(source))
        .digest("hex");
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      expect(view.current?.proposal?.games[0].exMode).toBe(true);
      expect(
        view.current?.proposal?.exDeclarations?.some(
          (p) => p.id === pickId && p.exMode,
        ),
      ).toBe(true);
      await live({ action: "declare_ex", pickId, enabled: false }, referee);
      await expect(approved(view)).rejects.toMatchObject({
        status: 409,
        message: expect.stringContaining("reviewed proposal"),
      });
      expect(
        (await matchReview(admin, "test-cup", fixtureId)).current?.approvedAt,
      ).toBeNull();
    });
    it("publishes only reviewed snapshots and derives configured group standings without private data", async () => {
      let view = await imported();
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId,
        expectedVersion: 0,
        published: true,
      });
      view = await matchReview(referee, "test-cup", fixtureId);
      expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
      const stage = (await db().select().from(tournamentStages))[0];
      let group = {
        version: "synthetic-groups-v1",
        groups: [
          {
            name: "Synthetic Group A",
            teamIds: view.context.teams.map((t) => t.id),
          },
        ],
      };
      await expect(
        fixtureCommand(referee, "test-cup", {
          ...confirm,
          action: "stage_groups",
          stageId: stage.id,
          expectedVersion: 0,
          configuration: group,
          published: true,
        }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        fixtureCommand(admin, "test-cup", {
          ...confirm,
          action: "stage_groups",
          stageId: stage.id,
          expectedVersion: 0,
          configuration: {
            ...group,
            groups: [
              ...group.groups,
              { ...group.groups[0], key: "synthetic-duplicate-team" },
            ],
          },
          published: true,
        }),
      ).rejects.toMatchObject({ status: 400 });
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "stage_groups",
        stageId: stage.id,
        expectedVersion: 0,
        configuration: group,
        published: false,
      });
      group = (await db().select().from(tournamentStages))[0]
        .groupConfiguration!;
      expect((await publicCompetition("test-cup"))?.groups).toEqual([]);
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "stage_groups",
        stageId: stage.id,
        expectedVersion: 1,
        configuration: group,
        published: true,
      });
      expect(
        (await publicCompetition("test-cup"))?.groups[0].rankingPending,
      ).toBe(true);
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
      view = await approved(view);
      expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
      view = await published(view);
      let publicData = (await publicCompetition("test-cup"))!;
      expect(publicData.fixtures[0].pool).toBeNull();
      const [pool] = await db()
        .select()
        .from(mappools)
        .where(eq(mappools.id, poolId));
      for (const published of [true, false]) {
        await expect(
          mappoolCommand(mapper, "test-cup", {
            ...confirm,
            action: "pool_publish",
            poolId,
            expectedVersion: pool.version,
            published,
          }),
        ).rejects.toMatchObject({ status: 409 });
      }
      expect((await publicFixture("test-cup", fixtureId))?.pool).toBeNull();
      expect(publicData.fixtures[0].result).toMatchObject({
        homeWins: 2,
        awayWins: 1,
        revision: 1,
        mpId: syntheticMatchId,
      });
      expect(publicData.groups[0].rows.map((r) => r.played)).toEqual([1, 1]);
      expect(
        publicData.groups[0].rows.every(
          (r) => r.points === null && r.rank === null,
        ),
      ).toBe(true);
      const serialized = JSON.stringify(publicData);
      for (const privateField of [
        "SYNTHETIC_PRIVATE_CONTACT",
        "SYNTHETIC_INTERNAL_REASON",
        "rosterSnapshot",
        "sourceFingerprint",
        "decisions",
        "createdBy",
        "approvedBy",
        "Internal",
        "substitutions",
        "attribution",
      ])
        expect(serialized).not.toContain(privateField);
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "round_rules",
        roundId: view.context.round.id,
        expectedVersion: view.context.round.version,
        scoringRules: syntheticScoringRules,
        standingsRules: {
          version: "synthetic-points-v1",
          winPoints: 3,
          lossPoints: 0,
          drawPoints: null,
          tiebreakers: ["points", "map_difference"],
        },
      });
      publicData = (await publicCompetition("test-cup"))!;
      expect(publicData.groups[0].rankingPending).toBe(false);
      expect(publicData.groups[0].rows.map((r) => [r.rank, r.points])).toEqual([
        [1, 3],
        [2, 0],
      ]);
      await db()
        .update(teams)
        .set({ rosterPublished: false })
        .where(eq(teams.id, view.context.fixture.homeTeamId));
      expect((await publicCompetition("test-cup"))?.fixtures).toEqual([]);
      group = (await db().select().from(tournamentStages))[0]
        .groupConfiguration!;
      expect((await publicCompetition("test-cup"))?.groups).toEqual([]);
      expect(await publicFixture("private-test-cup", fixtureId)).toBeNull();
    });
    it("announces the published knockout pairing once when its source winner is approved and released", async () => {
      const slug = "test-cup";
      const maps = await mappoolCommand(admin, slug, {
        ...confirm,
        action: "round_create",
        stage: "knockout",
        name: "Synthetic playoff",
        position: 1,
      });
      const roundId = maps.rounds.find((r) => r.stage === "knockout")!.id;
      await fixtureCommand(admin, slug, {
        ...confirm,
        action: "round_rules",
        roundId,
        expectedVersion: 0,
        scoringRules: syntheticScoringRules,
        standingsRules: null,
      });
      fixtureBody = { ...fixtureBody, roundId, mappoolId: null };
      const edit = Object.fromEntries(
        Object.entries(fixtureBody).filter(([key]) => key !== "refereeIds"),
      );
      await fixtureCommand(admin, slug, {
        ...edit,
        action: "edit",
        fixtureId,
        expectedVersion: 0,
      });
      await fixtureCommand(admin, slug, {
        ...confirm,
        action: "publish",
        fixtureId,
        expectedVersion: 1,
        published: true,
      });

      const third = await seedPublicDirectory(293001);
      await saveDiscordResultSettings(admin, slug, {
        ...enable,
        enabled: false,
        webhookUrl: undefined,
        proposalsEnabled: true,
        proposalWebhookUrl: secondWebhook,
      });
      const uids = ["123456789012345670", "123456789012345672"];
      await db()
        .insert(captainDiscordBindings)
        .values([
          { editionSlug: slug, captainId: 291001, discordUserId: uids[0] },
          { editionSlug: slug, captainId: 293001, discordUserId: uids[1] },
        ]);
      const child = (
        await fixtureCommand(admin, slug, {
          ...fixtureBody,
          label: "Synthetic semifinal",
          position: 2,
          awayTeamId: third.teamId,
          homeSourceId: fixtureId,
          homeSourceOutcome: "winner",
        })
      ).fixtures.find((f) => f.position === 2)!;
      await fixtureCommand(admin, slug, {
        ...confirm,
        action: "publish",
        fixtureId: child.id,
        expectedVersion: child.version,
        published: true,
      });
      const send = vi.fn<typeof fetch>(async () =>
        Response.json({ id: messageId }),
      );
      let root = await imported();
      root = await approved(
        (await resultCommand(referee, slug, fixtureId, submission(root)))
          .review,
      );
      await drainDiscordNextMatches(send);
      expect(send).not.toHaveBeenCalled();

      await published(root);
      await Promise.all([
        drainDiscordNextMatches(send),
        drainDiscordNextMatches(send),
      ]);
      expect(send).toHaveBeenCalledTimes(1);
      const [url, init] = send.mock.calls[0];
      expect(url).toBe(
        "https://discord.com/api/v10/webhooks/123456789012345679/other-fixture-token?wait=true",
      );
      const card = JSON.parse(String(init?.body));
      expect(card).toMatchObject({
        allowed_mentions: { parse: [], users: uids },
        content: uids.map((uid) => `<@${uid}>`).join(" "),
        embeds: [
          {
            url: `${origin}/tournaments/test-cup/matches/${child.id}`,
            fields: [
              { value: "Not yet scheduled" },
              { value: "To be announced" },
            ],
          },
        ],
      });
      expect(card).not.toHaveProperty("username");
      expect(
        await db()
          .select({
            fixture: discordNextMatches.fixtureId,
            status: discordNextMatches.status,
          })
          .from(discordNextMatches),
      ).toEqual([{ fixture: child.id, status: "sent" }]);
      expect(
        (await discordResultSettingsForAdmin(admin, slug))?.recent,
      ).toContainEqual(
        expect.objectContaining({
          kind: "next_match",
          fixtureId: child.id,
          status: "sent",
        }),
      );
      await fixtureCommand(admin, slug, {
        ...confirm,
        action: "publish",
        fixtureId: child.id,
        expectedVersion: 1,
        published: false,
      });
      await fixtureCommand(admin, slug, {
        ...confirm,
        action: "publish",
        fixtureId: child.id,
        expectedVersion: 2,
        published: true,
      });
      await drainDiscordNextMatches(send);
      expect(send).toHaveBeenCalledTimes(1);
    });
    it("holds downstream results after a corrected knockout winner and disables legacy score authority", async () => {
      const maps = await mappoolCommand(admin, "test-cup", {
        ...confirm,
        action: "round_create",
        stage: "knockout",
        name: "Synthetic KO",
        position: 1,
      });
      const roundId = maps.rounds.find((r) => r.stage === "knockout")!.id;
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "round_rules",
        roundId,
        expectedVersion: 0,
        scoringRules: syntheticScoringRules,
        standingsRules: null,
      });
      fixtureBody = { ...fixtureBody, roundId, mappoolId: null };
      await fixtureCommand(admin, "test-cup", {
        ...Object.fromEntries(
          Object.entries(fixtureBody).filter(([key]) => key !== "refereeIds"),
        ),
        action: "edit",
        fixtureId,
        expectedVersion: 0,
      });
      let root = await imported();
      root = (
        await resultCommand(referee, "test-cup", fixtureId, submission(root))
      ).review;
      root = await published(await approved(root));
      const legacyFile = join(scratch, "legacy-brackets.json");
      writeFileSync(
        legacyFile,
        JSON.stringify([
          bracketFixture(
            "test-cup",
            root.context.fixture.homeTeamId,
            root.context.fixture.awayTeamId,
          ),
        ]),
      );
      vi.stubEnv("OCLR_BRACKETS_FILE", legacyFile);
      expect((await publicBracket("test-cup"))?.formatLabel).toBe(
        "Knockout Stage · configured fixture progression",
      );
      const third = await seedPublicDirectory(293001);
      let child = (
        await fixtureCommand(admin, "test-cup", {
          ...fixtureBody,
          label: "Synthetic Future Fixture",
          position: 2,
          awayTeamId: third.teamId,
          homeSourceId: fixtureId,
          homeSourceOutcome: "winner",
        })
      ).fixtures.find((f) => f.position === 2)!;
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId: child.id,
        expectedVersion: child.version,
        published: true,
      });
      const childContext = await fixtureForReview(
        referee,
        "test-cup",
        child.id,
      );
      const oldIds = root.context.teams.flatMap((t) =>
        t.members.map((m) => m.osuId),
      );
      const newIds = childContext.teams.flatMap((t) =>
        t.members.map((m) => m.osuId),
      );
      const childSource = structuredClone(source);
      childSource.games = childSource.games.map((g) => ({
        ...g,
        id: g.id + 100,
        scores: g.scores.map((s) => ({
          ...s,
          osuId: newIds[oldIds.indexOf(s.osuId!)],
        })),
      }));
      childSource.events = childSource.events.map((e) => ({
        ...e,
        gameId: e.gameId! + 100,
      }));
      childSource.fingerprint = createHash("sha256")
        .update(JSON.stringify(childSource.games))
        .digest("hex");
      vi.mocked(fetchMatchSource).mockResolvedValue(childSource);
      let cv = await imported(child.id);
      cv = (await resultCommand(referee, "test-cup", child.id, submission(cv)))
        .review;
      cv = (
        await resultCommand(admin, "test-cup", child.id, {
          ...base(cv),
          action: "approve",
          revision: 1,
        })
      ).review;
      await resultCommand(admin, "test-cup", child.id, {
        ...base(cv),
        action: "publish",
        revision: 1,
        progressionAcknowledged: true,
      });
      expect(
        (await publicFixture("test-cup", child.id))?.result?.homeWins,
      ).toBe(2);
      expect(
        (await publicBracket("test-cup"))?.groups[0].rounds.flatMap(
          (r) => r.matches,
        ),
      ).toHaveLength(2);
      vi.mocked(fetchMatchSource).mockResolvedValue(await makeSource(true));
      root = await imported();
      const correction = submission(root);
      correction.decisions[2] = {
        ...correction.decisions[2],
        included: false,
        reason: "Synthetic game after the corrected series finished",
      };
      root = (await resultCommand(referee, "test-cup", fixtureId, correction))
        .review;
      root = await approved(root);
      expect(
        (await publicFixture("test-cup", child.id))?.result,
      ).not.toBeNull();
      root = await published(root);
      const publicChild = (await publicFixture("test-cup", child.id))!;
      expect(publicChild.confirmed).toBe(false);
      expect(publicChild.home.team?.id).toBe(root.context.fixture.awayTeamId);
      expect(publicChild.result).toBeNull();
      expect(publicChild.scheduledAt).toBeNull();
      // Withdrawal preserves immutable approved history. A structural correction
      // requires a replacement fixture, rather than rewriting that history.
      const savedChild = await matchReview(admin, "test-cup", child.id);
      await resultCommand(admin, "test-cup", child.id, {
        ...base(savedChild),
        action: "void",
        decisionNote: "Synthetic competition adjudication explanation.",
        progressionAcknowledged: true,
      });
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId: child.id,
        expectedVersion: savedChild.context.fixture.version,
        published: false,
      });
      await expect(
        fixtureCommand(admin, "test-cup", {
          ...Object.fromEntries(
            Object.entries(fixtureBody).filter(([key]) => key !== "refereeIds"),
          ),
          action: "edit",
          fixtureId: child.id,
          expectedVersion: savedChild.context.fixture.version + 1,
          label: "Synthetic Future Fixture",
          position: 2,
          homeTeamId: root.context.fixture.awayTeamId,
          awayTeamId: third.teamId,
          homeSourceId: fixtureId,
          homeSourceOutcome: "winner",
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        (await matchReview(admin, "test-cup", child.id)).revisions[0].proposal
          ?.teamIds[0],
      ).toBe(root.context.fixture.homeTeamId);
      child = (
        await fixtureCommand(admin, "test-cup", {
          ...fixtureBody,
          label: "Synthetic Replacement Fixture",
          position: 3,
          homeTeamId: root.context.fixture.awayTeamId,
          awayTeamId: third.teamId,
          homeSourceId: fixtureId,
          homeSourceOutcome: "winner",
        })
      ).fixtures.find((f) => f.label === "Synthetic Replacement Fixture")!;
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId: child.id,
        expectedVersion: child.version,
        published: true,
      });

      const bracketChild = (await publicBracket("test-cup"))!.groups[0].rounds
        .flatMap((r) => r.matches)
        .find((m) => m.id === child.id)!;
      expect(bracketChild.status).toBe("pending");
      expect(bracketChild.scores).toEqual([null, null]);
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId,
        expectedVersion: root.context.fixture.version,
        published: false,
      });
      const hiddenLineage = (await publicFixture("test-cup", child.id))!;
      expect(hiddenLineage.home.team).toBeNull();
      expect(hiddenLineage.home.sourceId).toBeNull();
      expect(hiddenLineage.result).toBeNull();
      expect((await publicCompetition("test-cup"))?.databaseAuthority).toBe(
        true,
      );
      await db()
        .update(fixtures)
        .set({ publishedAt: null })
        .where(eq(fixtures.id, child.id));
      expect(await publicBracket("test-cup")).toBeNull();
    });
    it("approves and publishes a reviewed proposal atomically with explicit dependency review", async () => {
      let view = (
        await resultCommand(
          referee,
          "test-cup",
          fixtureId,
          submission(await imported()),
        )
      ).review;
      const payload = () => ({
        ...base(view),
        action: "approve_publish",
        revision: 1,
        progressionAcknowledged: true,
      });
      const auditCount = (await db().select().from(resultAuditEvents)).length;
      await expect(
        resultCommand(referee, "test-cup", fixtureId, payload()),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        resultCommand(admin, "test-cup", fixtureId, payload()),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        (await matchReview(admin, "test-cup", fixtureId)).current?.approvedAt,
      ).toBeNull();
      expect((await db().select().from(resultAuditEvents)).length).toBe(
        auditCount,
      );
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId,
        expectedVersion: view.context.fixture.version,
        published: true,
      });
      view = await matchReview(admin, "test-cup", fixtureId);
      await saveDiscordResultSettings(admin, "test-cup", enable);
      const poolBefore = await db()
        .select()
        .from(mappools)
        .where(eq(mappools.id, poolId));
      const claimsBefore = await db()
        .select()
        .from(resultGameClaims)
        .where(eq(resultGameClaims.fixtureId, fixtureId));
      await db().execute(sql`
        CREATE FUNCTION test_reject_publication_audit() RETURNS trigger
        LANGUAGE plpgsql AS $$
        BEGIN
          IF NEW.action = 'result_approve_publish' THEN
            RAISE EXCEPTION 'Synthetic publication audit failure';
          END IF;
          RETURN NEW;
        END;
        $$;
        CREATE TRIGGER test_reject_publication_audit
        BEFORE INSERT ON result_audit_events
        FOR EACH ROW EXECUTE FUNCTION test_reject_publication_audit();
      `);
      try {
        await expect(
          resultCommand(admin, "test-cup", fixtureId, payload()),
        ).rejects.toThrow();
        const rolledBack = await matchReview(admin, "test-cup", fixtureId);
        expect(rolledBack.context.result).toEqual(view.context.result);
        expect(rolledBack.current).toEqual(view.current);
        expect(rolledBack.published).toBeNull();
        expect(await db().select().from(discordResultDeliveries)).toHaveLength(
          0,
        );
        expect((await publicFixture("test-cup", fixtureId))?.result).toBeNull();
        expect(
          await db().select().from(mappools).where(eq(mappools.id, poolId)),
        ).toEqual(poolBefore);
        expect(
          await db()
            .select()
            .from(resultGameClaims)
            .where(eq(resultGameClaims.fixtureId, fixtureId)),
        ).toEqual(claimsBefore);
      } finally {
        await db().execute(sql`
          DROP TRIGGER test_reject_publication_audit ON result_audit_events;
          DROP FUNCTION test_reject_publication_audit();
        `);
      }
      const commands = [payload(), payload()];
      const invalidate = vi.mocked(revalidatePath);
      invalidate.mockClear();
      invalidate.mockImplementationOnce(() => {
        throw new Error("Synthetic cache failure");
      });
      const diagnostic = vi
        .spyOn(console, "error")
        .mockImplementation(() => {});
      const attempts = await Promise.all(
        commands.map((c) =>
          post(resultRoute, changeMatchResultWrite.path, fixtureId, admin, c),
        ),
      ).finally(() => diagnostic.mockRestore());
      expect(await db().select().from(discordResultDeliveries)).toEqual([
        expect.objectContaining({
          fixtureId,
          status: "pending",
          publishedRevision: 1,
        }),
      ]);
      expect(invalidate).toHaveBeenCalledExactlyOnceWith(
        "/tournaments/test-cup",
        "layout",
      );
      expect(attempts.map((response) => response.status).sort()).toEqual([
        200, 409,
      ]);
      const winningIndex = attempts.findIndex((response) => response.ok);
      const body = await attempts[winningIndex].json();
      expect(
        extendedSchemas[changeMatchResultWrite.response.readResource].parse(
          body,
        ),
      ).toEqual(body);
      expect(body.context.result.publishedRevision).toBe(1);
      const replay = await post(
        resultRoute,
        changeMatchResultWrite.path,
        fixtureId,
        admin,
        commands[winningIndex],
      );
      expect(replay.status).toBe(200);
      expect(await replay.json()).toEqual(body);
      expect(invalidate).toHaveBeenCalledTimes(2);
      const saved = await matchReview(admin, "test-cup", fixtureId);
      expect(saved.context.result).toMatchObject({
        state: "approved",
        publishedRevision: 1,
      });
      expect(saved.current?.approvedBy).toBe(admin.osuId);
      expect(
        (await publicFixture("test-cup", fixtureId))?.result,
      ).toMatchObject({ homeWins: 2, awayWins: 1 });
      expect(
        (await db().select().from(resultAuditEvents)).filter(
          (e) => e.action === "result_approve_publish",
        ),
      ).toHaveLength(1);
      expect(
        (await db().select().from(mappools).where(eq(mappools.id, poolId)))[0]
          .lockedAt,
      ).not.toBeNull();
    });
    it("persists source evidence, requires referee review/Admin approval, and publishes only an approved revision", async () => {
      await db()
        .update(mappoolEntries)
        .set({ category: "FM", position: 1 })
        .where(
          and(
            eq(mappoolEntries.poolId, poolId),
            eq(mappoolEntries.beatmapId, 10002),
          ),
        );
      let view = await imported();
      expect(view.context.result).toMatchObject({
        state: "draft",
        currentRevision: 0,
        publishedRevision: null,
      });
      const cleanReview = submission(view);
      cleanReview.decisions[1].reason = "";
      view = (await resultCommand(referee, "test-cup", fixtureId, cleanReview))
        .review;
      expect(view.context.result).toMatchObject({
        state: "submitted",
        currentRevision: 1,
        publishedRevision: null,
      });
      expect(view.current?.proposal?.games[0]).toMatchObject({
        confidence: "roster",
        attribution: [
          { evidence: "roster" },
          { evidence: "roster" },
          { evidence: "roster" },
          { evidence: "roster" },
        ],
      });
      expect(view.current?.proposal?.series).toMatchObject({
        homeWins: 2,
        awayWins: 1,
        complete: true,
      });
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...base(view),
          action: "approve",
          revision: 1,
        }),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "publish",
          revision: 1,
          progressionAcknowledged: true,
        }),
      ).rejects.toMatchObject({ status: 409 });
      await fixtureCommand(admin, "test-cup", {
        ...confirm,
        action: "publish",
        fixtureId,
        expectedVersion: view.context.fixture.version,
        published: true,
      });
      expect(await publicFixture("test-cup", fixtureId)).toMatchObject({
        status: "scheduled",
        result: null,
      });
      view = await approved(await matchReview(admin, "test-cup", fixtureId));
      expect(view.context.fixture.status).toBe("ended");
      expect(await publicFixture("test-cup", fixtureId)).toMatchObject({
        status: "ended",
        result: null,
      });
      expect(view.current?.approvedBy).toBe(admin.osuId);
      expect(view.context.result?.publishedRevision).toBeNull();
      view = await published(view);
      expect(view.context.result?.publishedRevision).toBe(1);
      expect(view.published?.proposal?.series.homeWins).toBe(2);
      expect(
        (await db().select().from(mappools).where(eq(mappools.id, poolId)))[0]
          .lockedAt,
      ).not.toBeNull();
      await expect(
        mappoolCommand(mapper, "test-cup", {
          ...confirm,
          action: "entry_remove",
          poolId,
          expectedVersion: 0,
          entryId: (await db().select().from(mappoolEntries))[0].id,
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        (await db().select().from(resultAuditEvents)).filter(
          (e) => e.action === "result_approve",
        )[0].actorId,
      ).toBe(admin.osuId);
      await closeDb();
      expect(
        (await matchReview(referee, "test-cup", fixtureId)).context.result
          ?.publishedRevision,
      ).toBe(1);
    });
    it("keeps repeated imports and exact command retries idempotent without duplicating games or reports", async () => {
      const initial = await matchReview(referee, "test-cup", fixtureId);
      const payload = { ...base(initial), match: String(syntheticMatchId) };
      const { value: preview, statements } = await observe(() =>
        post(previewRoute, previewMatchImportWrite.path, fixtureId, referee, {
          match: payload.match,
        }),
      );
      expect(preview.status).toBe(200);
      const fixtureReads = statements.filter((statement) =>
        statement.includes('from "fixtures"'),
      );
      expect(fixtureReads).toHaveLength(2);
      expect(fixtureReads).toEqual([
        expect.stringMatching(
          /select "status" from "fixtures" where \("fixtures"\."id" = \$\d+/,
        ),
        expect.stringMatching(
          /left join "match_results".*where \("fixtures"\."id" = \$\d+/s,
        ),
      ]);
      const previewBody = await preview.json();
      expect(previewMatchImportWrite.response.parse(previewBody)).toEqual(
        previewBody,
      );
      expect(previewBody).toMatchObject({
        expectedVersion: 0,
        expectedFixtureVersion: initial.context.fixture.version,
        fixture: { refereeIds: [referee.osuId], referees: [referee] },
        suggested: {
          homeTeamId: initial.context.fixture.homeTeamId,
          awayTeamId: initial.context.fixture.awayTeamId,
        },
      });
      expect(await db().select().from(matchImports)).toHaveLength(0);
      const save = () =>
        post(
          importRoute,
          importMatchResultWrite.path,
          fixtureId,
          referee,
          payload,
        );
      const first = await save();
      expect(first.status).toBe(200);
      const body = await first.json();
      expect(
        extendedSchemas[importMatchResultWrite.response.readResource].parse(
          body,
        ),
      ).toEqual(body);
      const calls = vi.mocked(fetchMatchSource).mock.calls.length;
      const retry = await save();
      expect(retry.status).toBe(200);
      expect(await retry.json()).toEqual(body);
      expect(vi.mocked(fetchMatchSource).mock.calls).toHaveLength(calls);
      const current = await matchReview(referee, "test-cup", fixtureId);
      const view = await importFixtureMatch(referee, "test-cup", fixtureId, {
        ...base(current),
        match: String(syntheticMatchId),
      });
      expect(await db().select().from(matchImports)).toHaveLength(1);
      expect(await db().select().from(matchGames)).toHaveLength(3);
      expect(view.context.result?.version).toBe(1);
      const submit = submission(view);
      await resultCommand(referee, "test-cup", fixtureId, submit);
      await resultCommand(referee, "test-cup", fixtureId, submit);
      expect(await db().select().from(resultRevisions)).toHaveLength(1);
      expect(
        (await db().select().from(resultAuditEvents)).filter(
          (e) => e.action === "result_submit",
        ),
      ).toHaveLength(1);
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...submit,
          publicNote: "Different payload",
        }),
      ).rejects.toMatchObject({ status: 409 });
    });
    it("uses the current fixture and result versions and rechecks authorization after MP retrieval", async () => {
      const preview = () =>
        post(previewRoute, previewMatchImportWrite.path, fixtureId, referee, {
          match: String(syntheticMatchId),
        });
      vi.mocked(fetchMatchSource).mockImplementationOnce(async () => {
        await db()
          .update(fixtures)
          .set({ version: 2 })
          .where(eq(fixtures.id, fixtureId));
        await db().insert(matchResults).values({ fixtureId, version: 3 });
        return source;
      });
      const response = await preview();
      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({
        expectedFixtureVersion: 2,
        expectedVersion: 3,
        fixture: { id: fixtureId, version: 2, result: { version: 3 } },
      });

      await db().insert(staffRoles).values({
        userId: referee.osuId,
        role: "developer",
        grantedBy: admin.osuId,
      });
      vi.mocked(fetchMatchSource).mockImplementationOnce(async () => {
        await db()
          .delete(fixtureReferees)
          .where(
            and(
              eq(fixtureReferees.fixtureId, fixtureId),
              eq(fixtureReferees.userId, referee.osuId),
            ),
          );
        return source;
      });
      expect((await preview()).status).toBe(403);
      await db().insert(fixtureReferees).values({
        fixtureId,
        userId: referee.osuId,
        assignedBy: admin.osuId,
      });
      vi.mocked(fetchMatchSource).mockImplementationOnce(async () => {
        await db()
          .update(staffRoles)
          .set({ revokedAt: new Date() })
          .where(
            and(
              eq(staffRoles.userId, referee.osuId),
              eq(staffRoles.role, "referee"),
            ),
          );
        return source;
      });
      expect((await preview()).status).toBe(403);
      expect(fetchMatchSource).toHaveBeenCalledTimes(3);
      expect(await db().select().from(matchImports)).toHaveLength(0);
    });
    it("commits one competing referee/Admin submission and returns a conflict to the other", async () => {
      const view = await imported();
      const payload = submission(view);
      const results = await Promise.allSettled([
        resultCommand(referee, "test-cup", fixtureId, payload),
        resultCommand(admin, "test-cup", fixtureId, {
          ...payload,
          requestKey: randomUUID(),
        }),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({
        reason: { status: 409 },
      });
      expect(await db().select().from(resultRevisions)).toHaveLength(1);
    });
    it("shows upstream differences before the first referee submission", async () => {
      let view = await imported();
      expect(view.current).toBeNull();
      expect(view.diff).toBeNull();
      vi.mocked(fetchMatchSource).mockResolvedValue(await makeSource(true));
      view = await imported();
      expect(view.current).toBeNull();
      expect(view.diff?.changed).toEqual([1]);
      expect(view.context.result?.publishedRevision).toBeNull();
    });
    it("publishes an uneven map and preserves lineup and FM warnings saved by an older reviewer", async () => {
      const { fixture } = await fixtureForReview(admin, "test-cup", fixtureId);
      await db()
        .update(tournamentRounds)
        .set({
          scoringRules: { ...syntheticScoringRules, allowShortHanded: true },
        })
        .where(eq(tournamentRounds.id, fixture.roundId));
      vi.mocked(fetchMatchSource).mockResolvedValue(
        await makeSource(false, 0, true),
      );
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      const proposal = view.current!.proposal!;
      expect(proposal.games[1]).toMatchObject({
        homeScore: 100,
        awayScore: 400,
      });
      proposal.games[1].warnings = [
        ...(proposal.games[1].warnings ?? []),
        "Home team is understrength under the explicitly configured rule.",
        "Verify the configured Free Mod restrictions against the recorded player mods.",
      ];
      await db()
        .update(resultRevisions)
        .set({ proposal })
        .where(eq(resultRevisions.fixtureId, fixtureId));

      view = await published(await approved(view));
      expect(view.published?.proposal).toEqual(proposal);
    });
    it("saves a private MP draft score, reverses the game and verifies the first proposal on publication", async () => {
      source = await makeSource(false, 0, true);
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
      let view = await imported();
      const game = source.games[1];
      const osuId = view.context.teams[0].members.find(
        (member) => !game.scores.some((s) => s.osuId === member.osuId),
      )!.osuId;
      const score = {
        gameId: game.id,
        osuId,
        total: 350,
        team: "blue",
        mods: ["HR", "NF"],
        slot: null,
        passed: true,
        combo: 400,
        accuracy: 0.98,
        hitCounts: { great: 97, ok: 3, meh: 0, miss: 0 },
        evidence: "Synthetic private score evidence",
      };
      const add = () => ({
        ...base(view),
        action: "add_draft_score",
        importId: view.importId,
        score,
      });
      const initial = add();
      await expect(
        resultCommand(outsider, "test-cup", fixtureId, initial),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...add(),
          score: { ...score, team: "red" },
        }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...add(),
          score: { ...score, slot: 0 },
        }),
      ).rejects.toMatchObject({ status: 409 });
      const save = await resultCommand(referee, "test-cup", fixtureId, initial);
      expect(save.publicChanged).toBe(false);
      view = (await resultCommand(referee, "test-cup", fixtureId, initial))
        .review;
      expect(view.current).toBeNull();
      expect(view.draftScores).toEqual([score]);
      expect(view.source).toEqual(source);
      expect(view.preview?.games[1]).toMatchObject({
        homeScore: 450,
        awayScore: 400,
        winnerTeamId: view.context.teams[0].id,
      });
      await expect(
        resultCommand(admin, "test-cup", fixtureId, add()),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        resultCommand(admin, "test-cup", fixtureId, {
          ...initial,
          requestKey: randomUUID(),
        }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...base(view),
          action: "submit_referee",
          refereeRevision: 1,
          dependencyFingerprint: "a".repeat(64),
          publicNote: "",
        }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(
        resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "auto_approve",
          progressionAcknowledged: true,
          match: String(syntheticMatchId),
        }),
      ).rejects.toMatchObject({ status: 409 });
      // A refresh of other games retains the draft on the same MP game.
      vi.mocked(fetchMatchSource).mockResolvedValue(
        await makeSource(true, 0, true),
      );
      view = await imported();
      expect(view.draftScores).toEqual([score]);
      vi.mocked(fetchMatchSource).mockResolvedValue(await makeSource());
      await expect(imported()).rejects.toMatchObject({ status: 409 });
      view = (
        await resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "remove_draft_score",
          importId: view.importId,
          gameId: game.id,
          osuId,
        })
      ).review;
      expect(view.draftScores).toBeUndefined();
      expect(view.preview?.games[1].homeScore).toBe(100);
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
      view = await imported();
      view = (await resultCommand(referee, "test-cup", fixtureId, add()))
        .review;
      const submit = submission(view);
      submit.decisions[1].included = false;
      await expect(
        resultCommand(referee, "test-cup", fixtureId, submit),
      ).rejects.toMatchObject({ status: 400 });
      const corrected = submission(view);
      corrected.decisions[2].included = false;
      view = (await resultCommand(referee, "test-cup", fixtureId, corrected))
        .review;
      expect(view.current?.proposal?.scoreSupplement).toMatchObject({
        baseRevision: null,
        scores: [score],
      });
      expect(view.draftScores).toBeUndefined();
      expect(view.current?.proposal?.series).toMatchObject({
        homeWins: 2,
        awayWins: 0,
      });
      view = await approved(view);
      expect((await publicFixture("test-cup", fixtureId))?.result).toBeFalsy();
      await published(view);
      const released = await publicFixture("test-cup", fixtureId);
      expect(released?.details?.games[1]).toMatchObject({
        rawTotals: [450, 400],
        scores: expect.arrayContaining([
          expect.objectContaining({ osuId, total: 350, supplemented: true }),
        ]),
      });
      expect(JSON.stringify(released)).not.toContain(score.evidence);
    });
    it("fills a published supplemental slot once without rewriting evidence or republishing", async () => {
      source = await makeSource(false, 0, true);
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
      let view = await imported();
      const game = source.games[1];
      const osuId = view.context.teams[0].members.find(
        (member) => !game.scores.some((s) => s.osuId === member.osuId),
      )!.osuId;
      const score = {
        gameId: game.id,
        osuId,
        total: 150,
        team: "blue",
        mods: ["NF"],
        slot: null,
        passed: true,
        combo: 400,
        accuracy: 0.98,
        evidence: "Synthetic referee evidence",
      };
      view = (
        await resultCommand(referee, "test-cup", fixtureId, {
          ...base(view),
          action: "add_draft_score",
          importId: view.importId,
          score,
        })
      ).review;
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      const fill = () => ({
        ...base(view),
        action: "fill_supplement_slot",
        revision: 1,
        gameId: game.id,
        osuId,
        slot: 7,
      });
      const run = (payload: unknown) =>
        resultCommand(admin, "test-cup", fixtureId, payload);
      await expect(run(fill())).rejects.toMatchObject({ status: 409 });
      view = await published(await approved(view));
      const before = await publicFixture("test-cup", fixtureId);
      const original = await db().select().from(resultRevisions);
      const messages = await db().select().from(discordResultDeliveries);
      await expect(
        resultCommand(referee, "test-cup", fixtureId, fill()),
      ).rejects.toMatchObject({ status: 403 });
      await expect(run({ ...fill(), slot: 0 })).rejects.toMatchObject({
        status: 409,
      });
      await expect(run({ ...fill(), slot: 16 })).rejects.toMatchObject({
        status: 400,
      });
      await expect(
        run({ ...fill(), osuId: game.scores[0].osuId }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(run({ ...fill(), revision: 2 })).rejects.toMatchObject({
        status: 409,
      });
      const payload = fill();
      const saved = await run(payload);
      expect(saved.publicChanged).toBe(true);
      expect(saved.review.current?.proposal?.scoreSupplement?.scores).toEqual([
        { ...score, slot: 7 },
      ]);
      view = (await run(payload)).review;
      expect(view.published).toEqual(saved.review.published);
      await expect(
        run({ ...payload, requestKey: randomUUID() }),
      ).rejects.toMatchObject({ status: 409 });
      await expect(run({ ...fill(), slot: 8 })).rejects.toMatchObject({
        status: 409,
      });
      const after = await publicFixture("test-cup", fixtureId);
      const updated = before!.details!.games[1].scores.find(
        (s) => s.osuId === osuId,
      )!;
      expect(updated.slot).toBeNull();
      updated.slot = 7;
      expect(after).toEqual(before);
      expect(await db().select().from(resultRevisions)).toEqual(original);
      expect(view.source).toEqual(source);
      expect(await db().select().from(discordResultDeliveries)).toEqual(
        messages,
      );
      expect(
        await db()
          .select()
          .from(resultAuditEvents)
          .where(eq(resultAuditEvents.action, "result_fill_supplement_slot")),
      ).toHaveLength(1);
    });
    it("releases a missing player's score only through a reviewed replacement and keeps the MP import intact", async () => {
      source = await makeSource(false, 0, true);
      vi.mocked(fetchMatchSource).mockResolvedValue(source);
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = await published(await approved(view));

      const game = source.games[1];
      const osuId = view.context.teams[0].members.find(
        (member) => !game.scores.some((score) => score.osuId === member.osuId),
      )!.osuId;
      const payload = {
        ...base(view),
        action: "submit_score_supplement",
        publishedRevision: view.published!.revision,
        score: {
          gameId: game.id,
          osuId,
          total: 150,
          mods: ["NF"],
          team: "blue",
          slot: 1,
          passed: true,
          accuracy: 0.9662,
          combo: 351,
          hitCounts: { great: 746, ok: 30, meh: 3, miss: 4 },
          evidence: "Synthetic private referee evidence",
        },
      };
      await expect(
        resultCommand(outsider, "test-cup", fixtureId, payload),
      ).rejects.toMatchObject({ status: 403 });
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...payload,
          score: { ...payload.score, slot: 0 },
        }),
      ).rejects.toMatchObject({ status: 409 });

      const released = () => publicFixture("test-cup", fixtureId);
      const before = await released();
      view = (await resultCommand(referee, "test-cup", fixtureId, payload))
        .review;
      expect(
        (await resultCommand(referee, "test-cup", fixtureId, payload)).review
          .current?.revision,
      ).toBe(view.current?.revision);
      view = await approved(view);
      expect(await released()).toEqual(before);
      view = await published(view);

      const after = await released();
      expect(after?.result?.homeWins).toBe(before?.result?.homeWins);
      expect(after?.details?.games[1]).toMatchObject({
        rawTotals: [250, 400],
        effectiveTotals: [250, 400],
        scores: expect.arrayContaining([
          expect.objectContaining({
            osuId,
            total: 150,
            slot: 1,
            supplemented: true,
            mods: ["NF"],
            accuracy: 0.9662,
          }),
        ]),
      });
      expect(JSON.stringify(after)).not.toContain(payload.score.evidence);
      expect(view.source?.games[1].scores).toEqual(game.scores);
      expect(
        (await approvedRatingGames("test-cup", db())).find(
          (row) => row.gameId === game.id,
        )?.scores,
      ).toContainEqual(
        expect.objectContaining({ userId: osuId, total: 150, grade: "A" }),
      );
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...payload,
          ...base(view),
          publishedRevision: view.published!.revision,
        }),
      ).rejects.toMatchObject({ status: 409 });
    });
    it("detects changed upstream facts and preserves the published result until a new reviewed correction is approved/published", async () => {
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = await published(await approved(view));
      const oldProposal = view.published!.proposal;
      const changed = await makeSource(true);
      vi.mocked(fetchMatchSource).mockResolvedValue(changed);
      view = await importFixtureMatch(referee, "test-cup", fixtureId, {
        ...base(view),
        match: String(syntheticMatchId),
      });
      expect(view.diff?.changed).toEqual([1]);
      expect(view.published?.proposal).toEqual(oldProposal);
      expect(view.context.result?.publishedRevision).toBe(1);
      await expect(
        resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "publish",
          revision: 1,
          progressionAcknowledged: true,
        }),
      ).rejects.toMatchObject({ status: 409 });
      const payload = submission(view);
      payload.decisions[2] = {
        ...payload.decisions[2],
        included: false,
        reason: "Synthetic extra game after corrected series",
      };
      payload.publicNote = "Synthetic corrected public note";
      view = (await resultCommand(referee, "test-cup", fixtureId, payload))
        .review;
      expect(view.current?.proposal?.series).toMatchObject({
        awayWins: 2,
        homeWins: 0,
      });
      expect(view.context.result?.publishedRevision).toBe(1);
      view = await approved(view);
      expect(await db().select().from(resultGameClaims)).toHaveLength(3);
      expect(view.context.result?.publishedRevision).toBe(1);
      view = await published(view);
      expect(view.context.result?.publishedRevision).toBe(2);
      expect(await db().select().from(resultGameClaims)).toHaveLength(2);
      expect(view.revisions.find((r) => r.revision === 1)?.proposal).toEqual(
        oldProposal,
      );
    });
    it("prevents the same source games from being approved for two distinct fixtures", async () => {
      let one = await imported();
      one = (
        await resultCommand(referee, "test-cup", fixtureId, submission(one))
      ).review;
      await approved(one);
      const second = (
        await fixtureCommand(admin, "test-cup", {
          ...fixtureBody,
          label: "Synthetic Duplicate Source Fixture",
          position: 2,
        })
      ).fixtures.find((f) => f.position === 2)!;
      let two = await imported(second.id);
      two = (
        await resultCommand(referee, "test-cup", second.id, submission(two))
      ).review;
      await expect(
        resultCommand(admin, "test-cup", second.id, {
          ...base(two),
          action: "approve",
          revision: 1,
        }),
      ).rejects.toMatchObject({ status: 409 });
      expect(
        (await matchReview(admin, "test-cup", second.id)).context.result?.state,
      ).toBe("submitted");
      expect(await db().select().from(resultGameClaims)).toHaveLength(3);
    });
    it("denies wrong roles, revoked roles, forged fields and invalid game review without provider side effects", async () => {
      const view = await matchReview(admin, "test-cup", fixtureId);
      for (const actor of [mapper, outsider]) {
        await expect(
          matchReview(actor, "test-cup", fixtureId),
        ).rejects.toMatchObject({ status: 403 });
        await expect(
          importFixtureMatch(actor, "test-cup", fixtureId, {
            ...base(view),
            match: String(syntheticMatchId),
          }),
        ).rejects.toMatchObject({ status: 403 });
        await expect(
          resultCommand(actor, "test-cup", fixtureId, {}),
        ).rejects.toMatchObject({ status: 403 });
      }
      expect(fetchMatchSource).not.toHaveBeenCalled();
      let current = await imported();
      const payload = submission(current);
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...payload,
          actorId: admin.osuId,
        }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...payload,
          decisions: payload.decisions.slice(0, 1),
        }),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        resultCommand(referee, "test-cup", fixtureId, {
          ...payload,
          decisions: payload.decisions.map((d) => ({
            ...d,
            complianceConfirmed: false,
          })),
        }),
      ).rejects.toMatchObject({ status: 400 });
      current = (await resultCommand(referee, "test-cup", fixtureId, payload))
        .review;
      const beforeRejectedNotes = (await db().select().from(resultAuditEvents))
        .length;
      for (const action of [
        { action: "reject", revision: 1 },
        { action: "void", progressionAcknowledged: true },
      ]) {
        for (const note of [{}, { decisionNote: " " }])
          await expect(
            resultCommand(admin, "test-cup", fixtureId, {
              ...base(current),
              ...action,
              ...note,
            }),
          ).rejects.toMatchObject({ status: 400 });
      }
      expect(await db().select().from(resultAuditEvents)).toHaveLength(
        beforeRejectedNotes,
      );
      for (const action of [
        { action: "approve", revision: 1 },
        { action: "publish", revision: 1, progressionAcknowledged: true },
        {
          action: "reject",
          decisionNote: "Synthetic competition adjudication explanation.",
          revision: 1,
        },
        { action: "unpublish" },
        {
          action: "void",
          decisionNote: "Synthetic competition adjudication explanation.",
          progressionAcknowledged: true,
        },
      ])
        await expect(
          resultCommand(referee, "test-cup", fixtureId, {
            ...base(current),
            ...action,
          }),
        ).rejects.toMatchObject({ status: 403 });
      await db()
        .update(staffRoles)
        .set({ revokedAt: new Date() })
        .where(eq(staffRoles.userId, referee.osuId));
      await expect(
        matchReview(referee, "test-cup", fixtureId),
      ).rejects.toMatchObject({ status: 403 });
    });
    it("does not corrupt saved official results when provider retrieval fails", async () => {
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = await published(await approved(view));
      const before = (await db().select().from(matchResults))[0];
      const count = (await db().select().from(resultAuditEvents)).length;
      vi.mocked(fetchMatchSource).mockRejectedValue(
        new HttpError(502, "Synthetic provider outage"),
      );
      await expect(
        importFixtureMatch(referee, "test-cup", fixtureId, {
          ...base(view),
          match: String(syntheticMatchId),
        }),
      ).rejects.toMatchObject({ status: 502 });
      expect((await db().select().from(matchResults))[0]).toEqual(before);
      expect(await db().select().from(matchImports)).toHaveLength(1);
      expect(await db().select().from(resultAuditEvents)).toHaveLength(count);
    });
    it("rejects and withdraws reports through audited Admin commands without inventing a forfeit or deleting history", async () => {
      let view = await imported();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = (
        await resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "reject",
          decisionNote: "Synthetic competition adjudication explanation.",
          revision: 1,
        })
      ).review;
      expect(view.context.result?.state).toBe("draft");
      expect(view.current?.approvedAt).toBeNull();
      view = (
        await resultCommand(referee, "test-cup", fixtureId, submission(view))
      ).review;
      view = await published(await approved(view));
      view = (
        await resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "unpublish",
        })
      ).review;
      expect(view.context.result?.publishedRevision).toBeNull();
      view = (
        await resultCommand(admin, "test-cup", fixtureId, {
          ...base(view),
          action: "void",
          decisionNote: "Synthetic competition adjudication explanation.",
          progressionAcknowledged: true,
        })
      ).review;
      expect(view.context.result).toMatchObject({
        state: "draft",
        publishedRevision: null,
        currentRevision: 2,
      });
      expect(view.revisions).toHaveLength(2);
      expect(await db().select().from(resultGameClaims)).toHaveLength(0);
    });
  },
);
