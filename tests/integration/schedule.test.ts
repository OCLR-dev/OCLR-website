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
import { and, eq, sql } from "drizzle-orm";
import { db, closeDb } from "../../src/db";
import {
  captains,
  discordFixtureChanges,
  discordScheduleDeliveries,
  editionEvents,
  editionState,
  fixtures,
  fixtureStreams,
  fixtureCommentators,
  memberships,
  pickemWindows,
  registrations,
  scheduleRequests,
  scheduleEvents,
  scheduleAvailability,
  resultAuditEvents,
  matchResults,
  staffRoles,
  fixtureReferees,
  teams,
  tournamentStages,
  tournamentRounds,
  users,
} from "../../src/db/schema";
import {
  discordResultSettingsForAdmin,
  saveDiscordResultSettings,
} from "../../src/lib/discord-result-settings";
import { sendDiscordResultTest } from "../../src/lib/discord-result-test";
import { drainDiscordFixtureChanges } from "../../src/lib/discord-fixture-changes";
import { drainMatchReminders } from "../../src/lib/discord-match-reminders";
import { drainDiscordProposals } from "../../src/lib/discord-schedule-delivery";
import { scheduleCommand } from "../../src/lib/schedule";
import { scheduleWorkspace } from "../../src/lib/schedule-reads";
import { playerTimetableCommand } from "../../src/lib/player-workspace";
import { fixtureCommand } from "../../src/lib/fixtures";
import { refereeCommand } from "../../src/lib/referee";
import { refereeWorkspace } from "../../src/lib/referee-workspace";
import { PATCH as editTeam } from "../../src/app/api/admin/tournaments/[edition]/teams/[teamId]/route";
import { captainDiscordBindingsForAdmin } from "../../src/lib/captain-discord";
import { publicFixture } from "../../src/lib/public-competition";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { assertTestDatabase } from "../database";
import { withReadChannel } from "../../src/lib/read-channel";
import {
  GET as scheduleReadRoute,
  POST as scheduleRoute,
} from "../../src/app/api/tournaments/[edition]/schedule/requests/route";
import { scheduleRequestWrite } from "../../src/lib/scheduling-write-contracts";
import { pickemScoringVersion } from "../../src/lib/pickem-model";
const url = process.env.TEST_DATABASE_URL;
const origin = "https://oclr.example.test";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: async () => admin,
}));
const a = { osuId: 591001, username: "Captain A" },
  b = { osuId: 591002, username: "Captain B" },
  player = { osuId: 591003, username: "Player A" },
  other = { osuId: 591004, username: "Other" },
  admin = { osuId: 591005, username: "Admin" };
const slug = edition.slug;
const official = "2090-01-01T12:00:00.000Z",
  proposed = "2090-01-02T12:00:00.000Z";
describe.skipIf(!url)("private schedule negotiation #591", () => {
  let id: string, ta: string, tb: string;
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
  });
  beforeEach(async () => {
    await db().execute(sql`TRUNCATE edition_state,users CASCADE`);
    await seedEditions([edition]);
    await db().insert(users).values([a, b, player, other, admin]);
    await db()
      .insert(captains)
      .values([
        { editionSlug: slug, userId: a.osuId, position: 1, published: true },
        { editionSlug: slug, userId: b.osuId, position: 2, published: true },
      ]);
    const ts = await db()
      .insert(teams)
      .values(
        [a, b].map((u) => ({
          editionSlug: slug,
          captainId: u.osuId,
          name: u.username,
          identityPublished: true,
          rosterPublished: true,
          finalizedAt: new Date(),
        })),
      )
      .returning();
    [ta, tb] = ts.map((t) => t.id);
    await db()
      .insert(memberships)
      .values(
        [a, b, player].map((u, n) => ({
          editionSlug: slug,
          teamId: n === 1 ? tb : ta,
          userId: u.osuId,
          origin: "captain",
        })),
      );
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
    const [f] = await db()
      .insert(fixtures)
      .values({
        editionSlug: slug,
        roundId: round.id,
        label: "A vs B",
        homeTeamId: ta,
        awayTeamId: tb,
        timeZone: "Asia/Taipei",
        position: 1,
        scheduledAt: new Date(official),
        publishedAt: new Date(),
      })
      .returning();
    id = f.id;
  });
  afterAll(async () => {
    await closeDb();
    vi.unstubAllEnvs();
  });
  const command = (action: string, extra = {}) => ({
    action,
    fixtureId: id,
    expectedFixtureVersion: 0,
    requestKey: randomUUID(),
    ...(action === "availability" ? {} : { confirmed: true }),
    ...extra,
  });
  async function propose() {
    await scheduleCommand(
      a,
      slug,
      command("propose", {
        requestId: null,
        expectedVersion: 0,
        proposedAt: proposed,
      }),
    );
    return (await scheduleWorkspace(a, slug)).requests[0];
  }
  async function pending() {
    const r = await propose();
    await scheduleCommand(
      b,
      slug,
      command("accept", { requestId: r.id, expectedVersion: 1 }),
    );
    return r;
  }
  async function editCaptainUid(
    teamId: string,
    name: string,
    version: number,
    uid?: string,
  ) {
    const body = new FormData();
    body.set("name", name);
    body.set("expectedVersion", String(version));
    if (uid !== undefined) body.set("captainDiscordUid", uid);
    return editTeam(
      new Request(
        origin + "/api/admin/tournaments/" + slug + "/teams/" + teamId,
        {
          method: "PATCH",
          headers: { origin },
          body,
        },
      ),
      { params: Promise.resolve({ edition: slug, teamId }) },
    );
  }

  const uidA = "1234567890123456781";
  const uidB = "1234567890123456782";
  const captainHook =
    "https://discord.com/api/webhooks/123456789012345678/captains";
  const sentUrl =
    "https://discord.com/api/v10/webhooks/123456789012345678/captains?wait=true";
  async function enableCaptainsChannel() {
    vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
    await saveDiscordResultSettings(admin, slug, {
      enabled: false,
      proposalsEnabled: true,
      locale: "en",
      expectedRevision: 0,
      proposalWebhookUrl: captainHook,
    });
    expect((await editCaptainUid(ta, a.username, 0, uidA)).status).toBe(200);
    expect((await editCaptainUid(tb, b.username, 1, uidB)).status).toBe(200);
  }
  const captureDiscord = () =>
    vi.fn<typeof fetch>(async () =>
      Response.json({ id: "123456789012345679" }),
    );

  it("reminds the responding captain once, an hour before the earliest future candidate", async () => {
    await enableCaptainsChannel();
    const send = captureDiscord();
    const first = Date.parse(official) - 3 * 60 * 60_000;
    const earlier = new Date(first).toISOString();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(first - 2 * 60 * 60_000);
      await scheduleCommand(
        a,
        slug,
        command("propose", {
          expectedVersion: 0,
          requestId: null,
          proposedTimes: [proposed, earlier],
        }),
      );
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(1);
      send.mockClear();
      vi.setSystemTime(first - 60 * 60_000 - 1);
      await drainDiscordProposals(send);
      expect(send).not.toHaveBeenCalled();
      vi.setSystemTime(first - 60 * 60_000);
      await Promise.all([
        drainDiscordProposals(send),
        drainDiscordProposals(send),
      ]);
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(1);
      const [hook, init] = send.mock.calls[0];
      expect(hook).toBe(sentUrl);
      const reminder = JSON.parse(String(init?.body));
      expect(reminder).toMatchObject({
        content: `<@${uidB}>`,
        allowed_mentions: { parse: [], users: [uidB] },
        embeds: [
          {
            title: "Reschedule response reminder",
            url: `${origin}/tournaments/${slug}/schedule/requests?fixture=${id}`,
            description: expect.stringContaining(b.username),
          },
        ],
      });
      expect(reminder.embeds[0].description).toContain(
        "Respond to the reschedule request",
      );
      expect(reminder.embeds[0].fields[0].value).toContain(
        `<t:${Date.parse(official) / 1000}:F>`,
      );
      expect(reminder.embeds[0].fields[1].value).toContain(
        `<t:${first / 1000}:F>`,
      );
      expect(reminder).not.toHaveProperty("username");
      expect(
        (await scheduleWorkspace(admin, slug)).requests[0].discordDelivery,
      ).toMatchObject({ status: "sent" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("reminds only the new respondent halfway to kickoff after a late counterproposal and stops on acceptance", async () => {
    await enableCaptainsChannel();
    const send = captureDiscord();
    const start = Date.parse(official);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start - 90 * 60_000);
      const request = await propose();
      await drainDiscordProposals(send);
      vi.setSystemTime(start - 10 * 60_000);
      await scheduleCommand(
        b,
        slug,
        command("propose", {
          requestId: request.id,
          expectedVersion: 1,
          proposedAt: proposed,
        }),
      );
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(2);
      send.mockClear();
      vi.setSystemTime(start - 5 * 60_000 - 1);
      await drainDiscordProposals(send);
      expect(send).not.toHaveBeenCalled();
      vi.setSystemTime(start - 5 * 60_000);
      send.mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { "retry-after": "30" } }),
      );
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toMatchObject({
        allowed_mentions: { parse: [], users: [uidA] },
        embeds: [{ title: "Reschedule response reminder" }],
      });
      // A counter or an answered proposal must not retry its obsolete reminder.
      await scheduleCommand(
        a,
        slug,
        command("accept", { requestId: request.id, expectedVersion: 2 }),
      );
      vi.setSystemTime(start - 3 * 60_000);
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(2);
      expect(
        JSON.parse(String(send.mock.calls[1][1]?.body)).embeds[0].title,
      ).toBe("Captains agreed on a match time");
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not remind a captain who lost eligibility or send after the official start", async () => {
    await enableCaptainsChannel();
    const send = captureDiscord();
    const start = Date.parse(official);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start - 2 * 60 * 60_000);
      await propose();
      await drainDiscordProposals(send);
      await db()
        .update(memberships)
        .set({ leftAt: new Date() })
        .where(eq(memberships.userId, b.osuId));
      vi.setSystemTime(start - 60 * 60_000);
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(1);
      expect(
        (await discordResultSettingsForAdmin(admin, slug))?.recent,
      ).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            kind: "pending_reminder",
            status: "cancelled",
          }),
        ]),
      );
      vi.setSystemTime(start);
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("changes private captain IDs through the team editor and preserves omitted values", async () => {
    const uid = "18446744073709551614";
    expect(
      (await editCaptainUid(ta, a.username, 0, "18446744073709551616")).status,
    ).toBe(400);
    expect((await editCaptainUid(ta, a.username, 0, "@everyone")).status).toBe(
      400,
    );
    const saved = await editCaptainUid(ta, a.username, 0, uid);
    expect(saved.status).toBe(200);
    expect(await saved.text()).not.toContain(uid);
    expect((await editCaptainUid(tb, b.username, 1, uid)).status).toBe(409);
    expect((await editCaptainUid(ta, a.username, 0, "")).status).toBe(409);
    expect((await editCaptainUid(ta, a.username, 1)).status).toBe(200);
    expect(await captainDiscordBindingsForAdmin(admin, slug)).toEqual({
      [a.osuId]: uid,
    });
    expect(await captainDiscordBindingsForAdmin(b, slug)).toBeNull();
    expect(
      await withReadChannel(() => captainDiscordBindingsForAdmin(admin, slug)),
    ).toBeNull();
    const replacement = "123456789012345678";
    expect((await editCaptainUid(ta, a.username, 2, replacement)).status).toBe(
      200,
    );
    expect(await captainDiscordBindingsForAdmin(admin, slug)).toEqual({
      [a.osuId]: replacement,
    });
    expect((await editCaptainUid(ta, a.username, 3, "")).status).toBe(200);
    expect(await captainDiscordBindingsForAdmin(admin, slug)).toEqual({});
  });

  it("lets schedule staff push a waiting request using the saved captain webhook with automatic notifications off", async () => {
    vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
    const request = await propose();
    const revision = {
      requestId: request.id,
      expectedVersion: request.version,
    };
    const push = command("notify_discord", revision);
    await expect(scheduleCommand(a, slug, push)).rejects.toMatchObject({
      status: 403,
    });
    await expect(scheduleCommand(admin, slug, push)).rejects.toMatchObject({
      status: 400,
    });
    const settings = {
      enabled: false,
      proposalsEnabled: false,
      locale: "en",
      expectedRevision: 0,
      proposalWebhookUrl:
        "https://discord.com/api/webhooks/123456789012345678/captain-fixture",
    };
    await saveDiscordResultSettings(admin, slug, settings);
    await expect(
      scheduleCommand(admin, slug, { ...push, expectedVersion: 2 }),
    ).rejects.toMatchObject({ status: 409 });
    await Promise.all([
      scheduleCommand(admin, slug, push),
      scheduleCommand(admin, slug, command("notify_discord", revision)),
    ]);
    await saveDiscordResultSettings(admin, slug, {
      ...settings,
      expectedRevision: 1,
      proposalWebhookUrl: "",
    });
    const waiting = (await scheduleWorkspace(admin, slug)).requests[0];
    expect(waiting).toMatchObject({
      version: 1,
      status: "waiting",
      discordDelivery: { status: "pending" },
    });
    expect(waiting.history.map((event) => event.action)).toEqual(["propose"]);
    expect((await scheduleWorkspace(b, slug)).requests[0]).not.toHaveProperty(
      "discordDelivery",
    );
    const send = vi.fn<typeof fetch>(async () =>
      Response.json({ id: "123456789012345679" }),
    );
    await drainDiscordProposals(send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0][0]).toBe(
      "https://discord.com/api/v10/webhooks/123456789012345678/captain-fixture?wait=true",
    );
    await scheduleCommand(admin, slug, push);
    const resend = command("notify_discord", revision);
    await expect(scheduleCommand(admin, slug, resend)).rejects.toMatchObject({
      status: 429,
    });
    await db()
      .update(discordScheduleDeliveries)
      .set({ updatedAt: new Date(Date.now() - 61_000) })
      .where(eq(discordScheduleDeliveries.requestId, request.id));
    await scheduleCommand(admin, slug, resend);
    await drainDiscordProposals(send);
    expect(send).toHaveBeenCalledTimes(2);
    expect(
      (await scheduleWorkspace(admin, slug)).requests[0].discordDelivery
        ?.status,
    ).toBe("sent");
    await scheduleCommand(b, slug, command("accept", revision));
    await drainDiscordProposals(send);
    expect(send).toHaveBeenCalledTimes(2);
    await expect(
      scheduleCommand(
        admin,
        slug,
        command("notify_discord", { ...revision, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 409 });
    await scheduleCommand(
      admin,
      slug,
      command("approve", { ...revision, expectedVersion: 2 }),
    );
    await drainDiscordProposals(send);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("delivers the agreement to the proposer and the official approval to both captains once", async () => {
    vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
    await saveDiscordResultSettings(admin, slug, {
      enabled: false,
      proposalsEnabled: true,
      locale: "en",
      expectedRevision: 0,
      proposalWebhookUrl:
        "https://discord.com/api/webhooks/123456789012345678/captains",
    });
    const agreed = "2090-01-03T12:00:00.000Z";
    const uid = "1234567890123456789";
    const homeUid = "1234567890123456790";
    expect((await editCaptainUid(ta, a.username, 0, homeUid)).status).toBe(200);
    expect((await editCaptainUid(tb, b.username, 1, uid)).status).toBe(200);
    await scheduleCommand(
      b,
      slug,
      command("propose", {
        requestId: null,
        expectedVersion: 0,
        proposedTimes: [proposed, agreed],
      }),
    );
    const { id: requestId } = (await scheduleWorkspace(a, slug)).requests[0];
    const accept = command("accept", {
      requestId,
      expectedVersion: 1,
      proposedAt: agreed,
      decisionNote: "private agreement note",
    });
    await expect(scheduleCommand(b, slug, accept)).rejects.toMatchObject({
      status: 403,
    });
    await scheduleCommand(a, slug, accept);
    await scheduleCommand(a, slug, accept);
    expect((await publicFixture(slug, id))?.scheduledAt).toBe(official);
    const approve = command("approve", {
      requestId,
      expectedVersion: 2,
      decisionNote: "private approval note",
    });
    await scheduleCommand(admin, slug, approve);
    await scheduleCommand(admin, slug, approve);
    expect((await publicFixture(slug, id))?.scheduledAt).toBe(agreed);
    const send = vi.fn<typeof fetch>(async () =>
      Response.json({ id: "123456789012345679" }),
    );
    await Promise.all([
      drainDiscordProposals(send),
      drainDiscordProposals(send),
    ]);
    await drainDiscordFixtureChanges(send);
    expect(send).toHaveBeenCalledTimes(2);
    const messages = send.mock.calls.map(([url, init]) => {
      expect(url).toBe(
        "https://discord.com/api/v10/webhooks/123456789012345678/captains?wait=true",
      );
      expect(init?.body).not.toContain("private agreement note");
      expect(init?.body).not.toContain("private approval note");
      const message = JSON.parse(String(init?.body));
      expect(message).not.toHaveProperty("username");
      expect(message).not.toHaveProperty("avatar_url");
      return message;
    });
    const message = messages.find(
      (m) => m.embeds[0].title === "Captains agreed on a match time",
    );
    expect(message).toMatchObject({
      content: `<@${uid}>`,
      allowed_mentions: { parse: [], users: [uid] },
      embeds: [
        {
          title: "Captains agreed on a match time",
          description: expect.stringContaining(
            "Captain A accepted the proposed time and submitted it for staff review.",
          ),
          url: origin + "/tournaments/" + slug + "/schedule/requests",
          fields: [
            {
              name: "Original start",
              value: `<t:${Date.parse(official) / 1000}:F>`,
            },
            {
              name: "Agreed start",
              value: `<t:${Date.parse(agreed) / 1000}:F>`,
            },
          ],
        },
      ],
    });
    const approval = messages.find(
      (m) => m.embeds[0].title === "Match reschedule approved",
    );
    expect(approval).toMatchObject({
      content: `<@${homeUid}> <@${uid}>`,
      allowed_mentions: { parse: [], users: [homeUid, uid] },
      embeds: [
        {
          fields: [
            {
              name: "Original start",
              value: `<t:${Date.parse(official) / 1000}:F>`,
            },
            {
              name: "New official start",
              value: `<t:${Date.parse(agreed) / 1000}:F>`,
            },
          ],
        },
      ],
    });
  });

  it.each([null, "1234567890123456790"])(
    "posts an approval with only available captain bindings (%s)",
    async (uid) => {
      vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
      const request = await pending();
      // Enabling notifications after the agreement should still deliver the approval.
      await saveDiscordResultSettings(admin, slug, {
        enabled: false,
        proposalsEnabled: true,
        locale: "en",
        expectedRevision: 0,
        proposalWebhookUrl:
          "https://discord.com/api/webhooks/123456789012345678/captains",
      });
      await scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: request.id, expectedVersion: 2 }),
      );
      if (uid)
        expect((await editCaptainUid(ta, a.username, 0, uid)).status).toBe(200);
      const send = vi.fn<typeof fetch>(async () =>
        Response.json({ id: "123456789012345679" }),
      );
      await drainDiscordProposals(send);
      expect(send).toHaveBeenCalledTimes(1);
      const card = JSON.parse(String(send.mock.calls[0][1]?.body));
      expect(card.embeds[0].title).toBe("Match reschedule approved");
      expect(card.content).toBe(uid ? `<@${uid}>` : undefined);
      expect(card.allowed_mentions).toEqual(
        uid ? { parse: [], users: [uid] } : { parse: [] },
      );
    },
  );

  it("reminds both captains once per official start in the final 15 minutes", async () => {
    vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
    const start = Date.parse(official);
    const uidA = "1234567890123456781",
      uidB = "1234567890123456782";
    expect((await editCaptainUid(ta, a.username, 0, uidA)).status).toBe(200);
    expect((await editCaptainUid(tb, b.username, 1, uidB)).status).toBe(200);
    const setting = {
      enabled: false,
      proposalsEnabled: true,
      locale: "en",
      expectedRevision: 0,
      proposalWebhookUrl:
        "https://discord.com/api/webhooks/123456789012345678/captains",
    };
    await saveDiscordResultSettings(admin, slug, setting);
    const send = vi.fn<typeof fetch>(async () =>
      Response.json({ id: "123456789012345679" }),
    );
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start - 15 * 60_000 - 1);
      await drainMatchReminders(send);
      expect(send).not.toHaveBeenCalled();
      vi.setSystemTime(start - 15 * 60_000);
      await Promise.all([drainMatchReminders(send), drainMatchReminders(send)]);
      await drainMatchReminders(send);
      expect(send).toHaveBeenCalledTimes(1);
      const [url, init] = send.mock.calls[0];
      expect(url).toBe(
        "https://discord.com/api/v10/webhooks/123456789012345678/captains?wait=true",
      );
      expect(JSON.parse(String(init?.body))).toMatchObject({
        content: `<@${uidA}> <@${uidB}>`,
        allowed_mentions: { parse: [], users: [uidA, uidB] },
        embeds: [
          {
            title: "Match starting soon",
            description: expect.stringContaining(
              "🟥 Red Team · **Captain A**\n🟦 Blue Team · **Captain B**\nMatch in 15, Invites in 10",
            ),
            url: `${origin}/tournaments/${slug}/matches/${id}`,
            fields: [
              { value: `<t:${start / 1000}:F> · <t:${start / 1000}:R>` },
            ],
          },
        ],
      });
      expect(
        (await discordResultSettingsForAdmin(admin, slug))?.recent,
      ).toContainEqual(
        expect.objectContaining({
          fixtureId: id,
          kind: "reminder",
          status: "sent",
        }),
      );
      const newStart = Date.parse(proposed);
      await db()
        .update(fixtures)
        .set({ scheduledAt: new Date(newStart) })
        .where(eq(fixtures.id, id));
      await drainMatchReminders(send);
      expect(send).toHaveBeenCalledTimes(1);
      // Recover inside the window after downtime, even with only one captain bound.
      await editCaptainUid(tb, b.username, 2, "");
      vi.setSystemTime(newStart - 5 * 60_000);
      await drainMatchReminders(send);
      expect(send).toHaveBeenCalledTimes(2);
      expect(JSON.parse(String(send.mock.calls[1][1]?.body))).toMatchObject({
        content: `<@${uidA}>`,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("skips disabled, hidden, cancelled and started fixtures and stops retrying stale reminders", async () => {
    vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
    const start = Date.parse(official);
    const send = vi.fn<typeof fetch>(
      async () =>
        new Response(null, { status: 429, headers: { "retry-after": "30" } }),
    );
    const setting = {
      enabled: false,
      locale: "en",
      expectedRevision: 0,
      proposalsEnabled: false,
      proposalWebhookUrl:
        "https://discord.com/api/webhooks/123456789012345678/captains",
    };
    await saveDiscordResultSettings(admin, slug, setting);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(start - 60_000);
      await drainMatchReminders(send);
      await saveDiscordResultSettings(admin, slug, {
        ...setting,
        proposalWebhookUrl: "",
        expectedRevision: 1,
        proposalsEnabled: true,
      });
      await db()
        .update(fixtures)
        .set({ publishedAt: null })
        .where(eq(fixtures.id, id));
      await drainMatchReminders(send);
      await db()
        .update(fixtures)
        .set({ publishedAt: new Date(), status: "cancelled" })
        .where(eq(fixtures.id, id));
      await drainMatchReminders(send);
      await db()
        .update(fixtures)
        .set({ status: "scheduled" })
        .where(eq(fixtures.id, id));
      await db()
        .update(teams)
        .set({ identityPublished: false })
        .where(eq(teams.id, ta));
      await drainMatchReminders(send);
      expect(send).not.toHaveBeenCalled();
      await db()
        .update(teams)
        .set({ identityPublished: true })
        .where(eq(teams.id, ta));
      await drainMatchReminders(send);
      await drainMatchReminders(send);
      expect(send).toHaveBeenCalledTimes(1);
      expect(
        JSON.parse(String(send.mock.calls[0][1]?.body)),
      ).not.toHaveProperty("content");
      await db()
        .update(fixtures)
        .set({ scheduledAt: new Date(proposed) })
        .where(eq(fixtures.id, id));
      vi.setSystemTime(start - 30_000);
      await drainMatchReminders(send);
      vi.setSystemTime(Date.parse(proposed));
      await drainMatchReminders(send);
      expect(send).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("posts each actionable proposal version once to the opted-in edition channel", async () => {
    vi.stubEnv("OCLR_DISCORD_RESULT_KEY", "a1".repeat(32));
    const settings = {
      enabled: false,
      locale: "en",
      expectedRevision: 0,
      webhookUrl:
        "https://discord.com/api/webhooks/123456789012345699/result-fixture",
    };
    await saveDiscordResultSettings(admin, slug, settings);
    const initial = await propose();
    expect(await db().select().from(discordScheduleDeliveries)).toHaveLength(0);
    const enableProposals = {
      ...settings,
      webhookUrl: "",
      proposalsEnabled: true,
      expectedRevision: 1,
    };
    await expect(
      saveDiscordResultSettings(admin, slug, enableProposals),
    ).rejects.toMatchObject({ status: 400 });
    await saveDiscordResultSettings(admin, slug, {
      ...enableProposals,
      proposalWebhookUrl:
        "https://discord.com/api/webhooks/123456789012345678/proposal-fixture",
    });
    const testChannel = vi.fn<typeof fetch>(async () =>
      Response.json({ id: "123456789012345679" }),
    );
    await sendDiscordResultTest(
      admin,
      slug,
      { expectedRevision: 2, kind: "proposal" },
      testChannel,
    );
    await sendDiscordResultTest(
      admin,
      slug,
      { expectedRevision: 2 },
      testChannel,
    );
    expect(testChannel.mock.calls.map(([url]) => url)).toEqual([
      "https://discord.com/api/v10/webhooks/123456789012345678/proposal-fixture?wait=true",
      "https://discord.com/api/v10/webhooks/123456789012345699/result-fixture?wait=true",
    ]);
    // Removing the result destination leaves the captain destination and its pending work intact.
    const send = vi.fn<typeof fetch>(async () =>
      Response.json({ id: "123456789012345679" }),
    );
    const counter = command("propose", {
      requestId: initial.id,
      expectedVersion: 1,
      proposedTimes: [proposed, "2090-01-03T12:00:00.000Z"],
    });
    await scheduleCommand(b, slug, counter);
    await scheduleCommand(b, slug, counter);
    // Resolve the recipient at delivery, even for an already committed proposal.
    const uid = "1234567890123456789";
    expect((await editCaptainUid(ta, a.username, 0, uid)).status).toBe(200);
    await saveDiscordResultSettings(admin, slug, {
      ...settings,
      webhookUrl: "",
      remove: true,
      expectedRevision: 2,
    });
    await Promise.all([
      drainDiscordProposals(send),
      drainDiscordProposals(send),
    ]);
    expect(send).toHaveBeenCalledTimes(1);
    const [url, init] = send.mock.calls[0];
    expect(url).toBe(
      "https://discord.com/api/v10/webhooks/123456789012345678/proposal-fixture?wait=true",
    );
    const payload = JSON.parse(String(init?.body));
    const testPayload = JSON.parse(String(testChannel.mock.calls[0][1]?.body));
    for (const message of [testPayload, payload]) {
      expect(message).not.toHaveProperty("username");
      expect(message).not.toHaveProperty("avatar_url");
      expect(message.embeds[0]).not.toHaveProperty("thumbnail");
    }
    expect(testPayload).not.toHaveProperty("content");
    expect(testPayload.allowed_mentions).toEqual({ parse: [] });
    expect(payload).toMatchObject({
      content: `<@${uid}>`,
      allowed_mentions: { parse: [], users: [uid] },
      embeds: [
        {
          title: "Match reschedule proposed",
          description: expect.stringContaining(
            "Captain B proposed new match times",
          ),
          url: origin + "/tournaments/" + slug + "/schedule/requests",
          fields: [
            {
              name: "Current start time",
              value: "<t:" + Date.parse(official) / 1000 + ":F>",
            },
            {
              name: "Proposed new start times",
              value:
                "<t:" +
                Date.parse(proposed) / 1000 +
                ":F>\n<t:" +
                Date.parse("2090-01-03T12:00:00Z") / 1000 +
                ":F>",
            },
          ],
        },
      ],
    });
    const amend = command("propose", {
      requestId: initial.id,
      expectedVersion: 2,
      proposedAt: proposed,
    });
    await scheduleCommand(a, slug, amend);
    await drainDiscordProposals(send);
    const unlinked = JSON.parse(String(send.mock.calls[1][1]?.body));
    expect(unlinked).not.toHaveProperty("content");
    expect(unlinked.allowed_mentions).toEqual({ parse: [] });
    await scheduleCommand(
      a,
      slug,
      command("withdraw", { requestId: initial.id, expectedVersion: 3 }),
    );
    await drainDiscordProposals(send);
    expect(send).toHaveBeenCalledTimes(3);
    const withdrawal = JSON.parse(String(send.mock.calls[2][1]?.body));
    expect(withdrawal.embeds[0].title).toBe("Reschedule request withdrawn");
    expect(withdrawal.allowed_mentions).toEqual({ parse: [] });
    await propose();
    await saveDiscordResultSettings(admin, slug, {
      ...settings,
      webhookUrl: "",
      expectedRevision: 3,
      removeProposal: true,
      proposalsEnabled: false,
    });
    await drainDiscordProposals(send);
    expect(send).toHaveBeenCalledTimes(3);
    expect(await discordResultSettingsForAdmin(admin, slug)).toMatchObject({
      recent: expect.arrayContaining([
        expect.objectContaining({ kind: "proposal", status: "sent" }),
        expect.objectContaining({
          kind: "proposal",
          status: "cancelled",
          failure: "destination_changed",
        }),
      ]),
    });
  });

  it("reads saved timetable entries under the same captain and player permissions", async () => {
    await db().insert(registrations).values({
      editionSlug: slug,
      userId: player.osuId,
      status: "accepted",
      answers: {},
    });
    const intervals = [
      { start: proposed, end: "2090-01-02T13:00:00.000Z", status: "unsure" },
    ];
    await playerTimetableCommand(player, slug, {
      action: "save_availability",
      expectedVersion: 0,
      requestKey: randomUUID(),
      intervals,
    });
    expect((await scheduleWorkspace(a, slug)).timetable).toContainEqual({
      userId: player.osuId,
      username: player.username,
      intervals,
    });
    expect(
      (await scheduleWorkspace(player, slug)).timetable.map(
        (entry) => entry.userId,
      ),
    ).toEqual([player.osuId]);
    expect(
      (await scheduleWorkspace(b, slug)).timetable.some(
        (entry) => entry.userId === player.osuId,
      ),
    ).toBe(false);
    expect((await scheduleWorkspace(admin, slug)).timetable).toEqual([]);
    await db()
      .update(memberships)
      .set({ leftAt: new Date() })
      .where(
        and(
          eq(memberships.editionSlug, slug),
          eq(memberships.userId, player.osuId),
        ),
      );
    expect(
      (await scheduleWorkspace(a, slug)).timetable.some(
        (entry) => entry.userId === player.osuId,
      ),
    ).toBe(false);
  });
  it.each(["referee", "streamer", "commentator"] as const)(
    "reports simultaneous bookings across referee and %s roles in both directions",
    async (role) => {
      const [first] = await db()
        .select()
        .from(fixtures)
        .where(eq(fixtures.id, id));
      const [second] = await db()
        .insert(fixtures)
        .values({
          editionSlug: slug,
          roundId: first.roundId,
          label: "C vs D",
          position: 2,
          scheduledAt: new Date(official),
          timeZone: "Asia/Taipei",
          publishedAt: new Date(),
        })
        .returning();
      await db().insert(fixtureReferees).values({
        fixtureId: id,
        userId: other.osuId,
        assignedBy: admin.osuId,
      });
      const table =
        role === "referee"
          ? fixtureReferees
          : role === "streamer"
            ? fixtureStreams
            : fixtureCommentators;
      const booking = {
        fixtureId: second.id,
        userId: other.osuId,
        source: "staff" as const,
        confirmedTimeZone: "Asia/Taipei",
        assignedBy: admin.osuId,
      };
      await db().insert(table).values(booking);
      const conflicts = async () => {
        const items = (await scheduleWorkspace(admin, slug)).fixtures;
        expect(items).toHaveLength(2);
        // Equal start times do not establish an order between fixtures.
        return [first.id, second.id].map(
          (fixtureId) =>
            items.find((fixture) => fixture.id === fixtureId)?.sameStart,
        );
      };
      expect(await conflicts()).toEqual([[second.label], [first.label]]);
      await db()
        .update(table)
        .set({ userId: player.osuId })
        .where(eq(table.fixtureId, second.id));
      expect(await conflicts()).toEqual([[], []]);
      await db()
        .update(table)
        .set({ userId: other.osuId })
        .where(eq(table.fixtureId, second.id));
      await db()
        .update(fixtures)
        .set({ scheduledAt: new Date(proposed) })
        .where(eq(fixtures.id, second.id));
      expect(await conflicts()).toEqual([[], []]);
      await db()
        .update(fixtures)
        .set({ scheduledAt: new Date(official), status: "cancelled" })
        .where(eq(fixtures.id, second.id));
      expect(await conflicts()).toEqual([[], []]);
    },
  );
  it("lets Developer players report availability and appointed captains negotiate without granting staff approval", async () => {
    await db()
      .insert(staffRoles)
      .values(
        [a, b, player, other].map((u) => ({
          userId: u.osuId,
          role: "developer" as const,
          grantedBy: admin.osuId,
        })),
      );
    await scheduleCommand(
      player,
      slug,
      command("availability", {
        expectedVersion: 0,
        intervals: [{ start: official, end: proposed }],
      }),
    );
    expect((await db().select().from(scheduleAvailability))[0].userId).toBe(
      player.osuId,
    );
    await expect(scheduleWorkspace(other, slug)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      scheduleCommand(
        player,
        slug,
        command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    const request = await pending();
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "pending",
    );
    await expect(
      scheduleCommand(
        a,
        slug,
        command("approve", { requestId: request.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
    await scheduleCommand(
      admin,
      slug,
      command("approve", { requestId: request.id, expectedVersion: 2 }),
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(proposed);
  });
  it("only changes the official time after two captains and independent staff approval; retry is idempotent", async () => {
    await db().insert(fixtureReferees).values({
      fixtureId: id,
      userId: admin.osuId,
      assignedBy: admin.osuId,
    });
    await db()
      .insert(fixtureStreams)
      .values({
        fixtureId: id,
        userId: other.osuId,
        source: "staff",
        assignedBy: admin.osuId,
        confirmedScheduledAt: new Date(official),
        confirmedTimeZone: "Asia/Taipei",
      });
    await db()
      .update(editionState)
      .set({ lockedAt: new Date() })
      .where(eq(editionState.slug, slug));
    const r = await pending();
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
    const cmd = command("approve", { requestId: r.id, expectedVersion: 2 });
    const requestUrl =
      origin + scheduleRequestWrite.path.replace("{edition}", slug);
    const routeContext = { params: Promise.resolve({ edition: slug }) };
    const post = (input: unknown) =>
      scheduleRoute(
        new Request(requestUrl, {
          method: "POST",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify(input),
        }),
        routeContext,
      );
    await db().execute(sql`
      CREATE FUNCTION public.synthetic_schedule_audit_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN
        IF NEW.kind = 'competition_schedule' AND NEW.detail->>'action' = 'approve' THEN
          RAISE EXCEPTION 'synthetic schedule audit failure';
        END IF;
        RETURN NEW;
      END; $$`);
    await db().execute(sql`
      CREATE TRIGGER synthetic_schedule_audit_failure BEFORE INSERT ON edition_events
      FOR EACH ROW EXECUTE FUNCTION public.synthetic_schedule_audit_failure()`);
    try {
      expect((await post(cmd)).status).toBe(500);
      const saved = await scheduleReadRoute(
        new Request(requestUrl),
        routeContext,
      );
      expect(saved.status).toBe(200);
      expect(saved.headers.get("cache-control")).toBe("private, no-store");
      expect(await saved.json()).toMatchObject({
        fixtures: [
          {
            id,
            scheduledAt: official,
            version: 0,
            referees: [admin.osuId],
            refereeNames: [admin.username],
            streamer: other.osuId,
            streamerName: other.username,
          },
        ],
        requests: [{ id: r.id, status: "pending", version: 2 }],
      });
      expect((await publicFixture(slug, id))?.scheduledAt).toBe(official);
      expect(await db().select().from(resultAuditEvents)).toHaveLength(0);
      expect(
        await db()
          .select()
          .from(scheduleEvents)
          .where(eq(scheduleEvents.requestKey, cmd.requestKey)),
      ).toHaveLength(0);
    } finally {
      await db().execute(
        sql`DROP TRIGGER synthetic_schedule_audit_failure ON edition_events`,
      );
      await db().execute(
        sql`DROP FUNCTION public.synthetic_schedule_audit_failure()`,
      );
    }
    for (const input of [cmd, cmd]) {
      const response = await post(input);
      expect(response.status).toBe(200);
      const body = await response.json();
      expect(scheduleRequestWrite.response.parse(body)).toEqual(body);
      expect(body).toEqual({ saved: true });
    }
    const conflict = await post({ ...cmd, decisionNote: "Changed decision" });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({
      error: "This request key was already used for a different operation.",
    });
    expect((await db().select().from(fixtures))[0]).toMatchObject({
      scheduledAt: new Date(proposed),
      version: 1,
    });
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "approved",
    );
    expect(
      (
        await db().select().from(fixtureStreams)
      )[0].confirmedScheduledAt?.toISOString(),
    ).toBe(official);
    const captainWorkspace = await scheduleWorkspace(a, slug);
    expect(captainWorkspace.fixtures[0]).toMatchObject({
      refereeNames: [],
      streamerName: null,
    });
    const businessHistory = captainWorkspace.requests[0].history;
    expect(
      businessHistory.find((e) => e.action === "approve")?.actor,
    ).toBeNull();
    expect(businessHistory[0]).not.toHaveProperty("detail");
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(1);
    expect(
      (await db().select().from(editionEvents)).filter(
        (event) =>
          event.kind === "competition_schedule" &&
          event.detail.action === "approve",
      ),
    ).toHaveLength(1);
    expect(await db().select().from(resultAuditEvents)).toHaveLength(1);
  });
  it("protects personal slots and ignores overlapping duplicate intervals when counting people", async () => {
    const intervals = [{ start: official, end: "2090-01-01T14:00:00Z" }];
    await scheduleCommand(player, slug, {
      ...command("availability"),
      expectedVersion: 0,
      intervals,
    });
    expect(
      (await scheduleWorkspace(player, slug)).fixtures[0].ownAvailability
        .intervals,
    ).toEqual(intervals);
    const captain = (await scheduleWorkspace(a, slug)).fixtures[0];
    expect(captain.summary[0].count).toBe(1);
    expect(captain.unreported).toBe(1);
    expect(JSON.stringify(await scheduleWorkspace(b, slug))).not.toContain(
      "2090-01-01T14:00:00Z",
    );
    expect(JSON.stringify(await scheduleWorkspace(admin, slug))).not.toContain(
      "2090-01-01T14:00:00Z",
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
  });
  it("replaces and clears saved availability with revision checks and payload identity", async () => {
    const cmd = {
      action: "availability",
      fixtureId: id,
      expectedFixtureVersion: 0,
      requestKey: randomUUID(),
      expectedVersion: 0,
      intervals: [{ start: official, end: proposed }],
    };
    await scheduleCommand(player, slug, cmd);
    await scheduleCommand(player, slug, cmd);
    await expect(
      scheduleCommand(player, slug, { ...cmd, intervals: [] }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      scheduleCommand(player, slug, { ...cmd, requestKey: randomUUID() }),
    ).rejects.toMatchObject({ status: 409 });
    await scheduleCommand(player, slug, {
      ...cmd,
      requestKey: randomUUID(),
      expectedVersion: 1,
      intervals: [],
    });
    expect(
      (await db().select().from(scheduleAvailability))[0].intervals,
    ).toEqual([]);
  });
  it("requires a fresh confirmation after a counterproposal and blocks accepting one's own time", async () => {
    const r = await propose();
    await expect(
      scheduleCommand(
        a,
        slug,
        command("accept", { requestId: r.id, expectedVersion: 1 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await scheduleCommand(
      b,
      slug,
      command("propose", {
        requestId: r.id,
        expectedVersion: 1,
        proposedAt: "2090-01-03T12:00:00Z",
      }),
    );
    await expect(
      scheduleCommand(
        b,
        slug,
        command("accept", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await scheduleCommand(
      a,
      slug,
      command("accept", { requestId: r.id, expectedVersion: 2 }),
    );
    expect((await db().select().from(scheduleRequests))[0]).toMatchObject({
      status: "pending",
      version: 3,
    });
  });
  it("keeps distinct candidate times and approves only the opposing captain's selection", async () => {
    const earlier = "2089-12-31T12:00:00.000Z";
    const offer = (proposedTimes: string[]) =>
      command("propose", {
        requestId: null,
        expectedVersion: 0,
        proposedTimes,
      });
    await expect(
      scheduleCommand(a, slug, offer([proposed, "2090-01-02T20:00:00+08:00"])),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      scheduleCommand(a, slug, offer([earlier, official])),
    ).rejects.toMatchObject({ status: 400 });
    await scheduleCommand(a, slug, offer([earlier, proposed]));
    const [request] = (await scheduleWorkspace(b, slug)).requests;
    expect(request.proposedTimes).toEqual([earlier, proposed]);

    const clock = vi
      .spyOn(Date, "now")
      .mockReturnValue(Date.parse("2089-12-31T18:00:00Z"));
    try {
      const [waiting] = (await scheduleWorkspace(b, slug)).requests;
      expect(waiting.status).toBe("waiting");
      expect(waiting.availableProposedTimes).toEqual([proposed]);
      const accept = (proposedAt?: string) =>
        command("accept", {
          requestId: request.id,
          expectedVersion: 1,
          proposedAt,
        });
      await expect(scheduleCommand(b, slug, accept())).rejects.toMatchObject({
        status: 400,
      });
      await expect(
        scheduleCommand(b, slug, accept(earlier)),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        scheduleCommand(b, slug, accept("2090-01-03T12:00:00Z")),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        scheduleCommand(a, slug, accept(proposed)),
      ).rejects.toMatchObject({ status: 403 });
      await scheduleCommand(b, slug, accept(proposed));
      expect(
        (await scheduleWorkspace(admin, slug)).fixtures[0].scheduledAt,
      ).toBe(official);
      await scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: request.id, expectedVersion: 2 }),
      );
      const workspace = await scheduleWorkspace(admin, slug);
      expect(workspace.fixtures[0].scheduledAt).toBe(proposed);
      expect(workspace.requests[0]).toMatchObject({
        status: "approved",
        proposedAt: proposed,
        proposedTimes: [earlier, proposed],
        history: [
          { action: "propose", proposedTimes: [earlier, proposed] },
          { action: "accept", proposedAt: proposed },
          { action: "approve", proposedAt: proposed },
        ],
      });
    } finally {
      clock.mockRestore();
    }
  });
  it("serializes competing first proposals", async () => {
    const results = await Promise.allSettled(
      [a, b].map((u) =>
        scheduleCommand(
          u,
          slug,
          command("propose", {
            requestId: null,
            expectedVersion: 0,
            proposedAt: proposed,
          }),
        ),
      ),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await db().select().from(scheduleRequests)).toHaveLength(1);
  });
  it("serializes withdrawal versus approval without partial writes", async () => {
    const r = await pending();
    const result = await Promise.allSettled([
      scheduleCommand(
        a,
        slug,
        command("withdraw", { requestId: r.id, expectedVersion: 2 }),
      ),
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
    ]);
    expect(result.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [saved] = await db().select().from(scheduleRequests);
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(saved.status === "approved" ? proposed : official);
  });
  it("rejects outsiders, players negotiating, forged actor and read-only channels", async () => {
    await expect(scheduleWorkspace(other, slug)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      scheduleCommand(
        player,
        slug,
        command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      scheduleCommand(a, slug, {
        ...command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
        actorId: b.osuId,
      }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      withReadChannel(() => scheduleWorkspace(a, slug)),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      withReadChannel(() => scheduleCommand(a, slug, {})),
    ).rejects.toMatchObject({ status: 403 });
    await expect(
      scheduleCommand(
        a,
        "other-cup",
        command("propose", {
          requestId: null,
          expectedVersion: 0,
          proposedAt: proposed,
        }),
      ),
    ).rejects.toMatchObject({ status: 404 });
  });
  it("rejects self review even when captain is also Admin", async () => {
    const r = await pending();
    vi.stubEnv("ADMIN_OSU_IDS", `${admin.osuId},${a.osuId}`);
    try {
      await expect(
        scheduleCommand(
          a,
          slug,
          command("approve", { requestId: r.id, expectedVersion: 2 }),
        ),
      ).rejects.toMatchObject({ status: 403 });
    } finally {
      vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
    }
  });
  it("staff rejection requires a decision note and retains the original time", async () => {
    const r = await pending();
    await expect(
      scheduleCommand(
        admin,
        slug,
        command("reject", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 400 });
    await scheduleCommand(
      admin,
      slug,
      command("reject", {
        requestId: r.id,
        expectedVersion: 2,
        decisionNote: "No referee coverage",
      }),
    );
    expect((await scheduleWorkspace(a, slug)).requests[0].decisionNote).toBe(
      "No referee coverage",
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(official);
  });
  it("preserves both captains' agreement when the draft locks", async () => {
    const r = await pending();
    await db()
      .update(editionState)
      .set({ lockedAt: new Date() })
      .where(eq(editionState.slug, slug));
    expect((await db().select().from(scheduleRequests))[0]).toMatchObject({
      status: "pending",
      version: 2,
    });
    await scheduleCommand(
      admin,
      slug,
      command("approve", { requestId: r.id, expectedVersion: 2 }),
    );
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(proposed);
  });
  it.each(["time", "cancel", "unpublish", "complete", "captain"])(
    "permanently invalidates a proposal after %s changes through existing data paths",
    async (change) => {
      const r = await pending();
      if (change === "time") {
        await db()
          .update(fixtures)
          .set({ scheduledAt: new Date("2090-01-05T12:00:00Z") })
          .where(eq(fixtures.id, id));
        await db()
          .update(fixtures)
          .set({ scheduledAt: new Date(official) })
          .where(eq(fixtures.id, id));
      }
      if (change === "cancel")
        await db()
          .update(fixtures)
          .set({ status: "cancelled" })
          .where(eq(fixtures.id, id));
      if (change === "unpublish")
        await db()
          .update(fixtures)
          .set({ publishedAt: null })
          .where(eq(fixtures.id, id));
      if (change === "complete")
        await db()
          .update(editionState)
          .set({
            configuration: sql`jsonb_set(configuration, '{status}', '"completed"')`,
          })
          .where(eq(editionState.slug, slug));
      if (change === "captain")
        await db()
          .delete(captains)
          .where(
            and(eq(captains.editionSlug, slug), eq(captains.userId, a.osuId)),
          );
      expect((await db().select().from(scheduleRequests))[0].status).toBe(
        "expired",
      );
      expect(
        (await db().select().from(scheduleEvents)).filter(
          (e) => e.action === "expired",
        ),
      ).toHaveLength(1);
      await expect(
        scheduleCommand(
          admin,
          slug,
          command("approve", { requestId: r.id, expectedVersion: 2 }),
        ),
      ).rejects.toMatchObject({ status: 409 });
    },
  );
  it("retains request and audit history after fixture deletion", async () => {
    await propose();
    await db().delete(fixtures).where(eq(fixtures.id, id));
    const [r] = await db().select().from(scheduleRequests);
    expect(r).toMatchObject({
      status: "expired",
      fixtureId: null,
      fixtureSnapshotId: id,
    });
    expect(
      (await scheduleWorkspace(admin, slug)).requests[0].history,
    ).toHaveLength(2);
  });
  it("allows saved referee settings but invalidates once operational refereeing begins", async () => {
    await db().execute(
      sql`INSERT INTO referee_sessions (fixture_id,edition_slug,settings,dependency_fingerprint,basis) VALUES (${id},${slug},'{}',repeat('0',64),'{}')`,
    );
    await db().execute(
      sql`INSERT INTO referee_events (fixture_id,ordinal,actor_id,request_key,request_hash,payload) VALUES (${id},1,${admin.osuId},${randomUUID()},repeat('0',64),'${sql.raw('{"type":"settings_saved"}')}')`,
    );
    const r = await pending();
    await db().execute(
      sql`INSERT INTO referee_events (fixture_id,ordinal,actor_id,request_key,request_hash,payload) VALUES (${id},2,${admin.osuId},${randomUUID()},repeat('0',64),'${sql.raw('{"type":"order_set"}')}')`,
    );
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "expired",
    );
    await expect(
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 409 });
  });
  it("rejects stale, excessive and inverted interval payloads", async () => {
    for (const intervals of [
      [{ start: proposed, end: official }],
      Array.from({ length: 41 }, () => ({ start: official, end: proposed })),
    ])
      await expect(
        scheduleCommand(player, slug, {
          action: "availability",
          fixtureId: id,
          expectedFixtureVersion: 0,
          requestKey: randomUUID(),
          expectedVersion: 0,
          intervals,
        }),
      ).rejects.toMatchObject({ status: 400 });
  });
  it("removes access on membership revocation and excludes a previous membership's availability", async () => {
    await db()
      .update(memberships)
      .set({ leftAt: new Date() })
      .where(eq(memberships.userId, player.osuId));
    await expect(scheduleWorkspace(player, slug)).rejects.toMatchObject({
      status: 403,
    });
  });
  it.each([
    {
      scenario: "captain declines",
      agreed: false,
      action: "reject",
      actor: b,
      recipients: [uidA],
      title: "Reschedule proposal declined",
    },
    {
      scenario: "proposer withdraws",
      agreed: false,
      action: "withdraw",
      actor: a,
      recipients: [uidB],
      title: "Reschedule request withdrawn",
    },
    {
      scenario: "proposer withdraws agreement",
      agreed: true,
      action: "withdraw",
      actor: a,
      recipients: [uidB],
      title: "Reschedule request withdrawn",
    },
    {
      scenario: "other captain withdraws agreement",
      agreed: true,
      action: "withdraw",
      actor: b,
      recipients: [uidA],
      title: "Reschedule request withdrawn",
    },
    {
      scenario: "staff rejects",
      agreed: true,
      action: "reject",
      actor: admin,
      recipients: [uidA, uidB],
      title: "Reschedule request rejected by staff",
    },
  ])(
    "preserves the official time and notifies affected captains when $scenario",
    async ({ agreed, action, actor, recipients, title }) => {
      const r = agreed ? await pending() : await propose();
      await enableCaptainsChannel();
      const decision = command(action, {
        requestId: r.id,
        expectedVersion: agreed ? 2 : 1,
        decisionNote: "private decision note",
      });
      await scheduleCommand(actor, slug, decision);
      await scheduleCommand(actor, slug, decision);
      const send = captureDiscord();
      await Promise.all([
        drainDiscordProposals(send),
        drainDiscordProposals(send),
      ]);
      expect(send).toHaveBeenCalledTimes(1);
      const [url, init] = send.mock.calls[0];
      expect(url).toBe(sentUrl);
      const card = JSON.parse(String(init?.body));
      expect(card.embeds[0]).toMatchObject({
        title,
        url: origin + "/tournaments/" + slug + "/schedule/requests",
      });
      expect(card.content.split(" ").sort()).toEqual(
        recipients.map((uid) => `<@${uid}>`).sort(),
      );
      expect(card.allowed_mentions).toEqual({ parse: [], users: recipients });
      expect(init?.body).toContain(`<t:${Date.parse(official) / 1000}:F>`);
      expect(init?.body).not.toContain("private decision note");
      const [saved] = await db().select().from(scheduleRequests);
      const before = await db().select().from(scheduleEvents);
      await expect(
        scheduleCommand(
          admin,
          slug,
          command("approve", {
            requestId: r.id,
            expectedVersion: saved.version,
          }),
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect(await db().select().from(scheduleEvents)).toEqual(before);
      expect(
        (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
      ).toBe(official);
      expect((await scheduleWorkspace(a, slug)).requests[0].status).toBe(
        action === "withdraw" ? "withdrawn" : "rejected",
      );
      expect(await db().select().from(resultAuditEvents)).toHaveLength(0);
    },
  );
  it("sends only published direct time, cancellation and reinstatement changes to both captains", async () => {
    const [f] = await db().select().from(fixtures).where(eq(fixtures.id, id));
    const edit = (
      expectedVersion: number,
      scheduledAt: string | null,
      status = "scheduled",
      label = f.label,
    ) =>
      fixtureCommand(admin, slug, {
        action: "edit",
        confirmed: true,
        fixtureId: id,
        expectedVersion,
        label,
        scheduledAt,
        status,
        roundId: f.roundId,
        homeTeamId: ta,
        awayTeamId: tb,
        timeZone: f.timeZone,
        mappoolId: f.mappoolId,
        position: f.position,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
      });
    const publish = (expectedVersion: number, published: boolean) =>
      fixtureCommand(admin, slug, {
        action: "publish",
        confirmed: true,
        fixtureId: id,
        expectedVersion,
        published,
      });
    const send = captureDiscord();
    await edit(0, proposed);
    await enableCaptainsChannel();
    await publish(1, false);
    await edit(2, official);
    await publish(3, true);
    await edit(4, official, "scheduled", "Updated public label");
    await drainDiscordFixtureChanges(send);
    expect(send).not.toHaveBeenCalled();

    await edit(5, proposed);
    await Promise.all([
      drainDiscordFixtureChanges(send),
      drainDiscordFixtureChanges(send),
    ]);
    await edit(6, proposed, "cancelled");
    // Adjusting the retained timestamp of a cancelled match does not undo its cancellation.
    await edit(7, official, "cancelled");
    await drainDiscordFixtureChanges(send);
    await edit(8, proposed);
    await drainDiscordFixtureChanges(send);
    await drainDiscordFixtureChanges(send);
    expect(send).toHaveBeenCalledTimes(3);
    // Simulate a late 429 on the former in-flight change to this same start time.
    await db()
      .update(discordFixtureChanges)
      .set({
        status: "pending",
        failure: "rate_limited",
        nextAttemptAt: new Date(0),
      })
      .where(
        and(
          eq(discordFixtureChanges.fixtureId, id),
          eq(discordFixtureChanges.version, 6),
        ),
      );
    await drainDiscordFixtureChanges(send);
    expect(send).toHaveBeenCalledTimes(3);
    const cards = send.mock.calls.map(([url, init]) => {
      expect(url).toBe(sentUrl);
      const card = JSON.parse(String(init?.body));
      expect(card.content.split(" ").sort()).toEqual([
        `<@${uidA}>`,
        `<@${uidB}>`,
      ]);
      expect(card.allowed_mentions).toEqual({ parse: [], users: [uidA, uidB] });
      expect(card.embeds[0].url).toBe(
        origin + "/tournaments/" + slug + "/matches/" + id,
      );
      return card.embeds[0];
    });
    expect(cards.map((card) => card.title)).toEqual([
      "Match time changed",
      "Match cancelled",
      "Match reinstated",
    ]);
    expect(JSON.stringify(cards[0])).toContain(
      `<t:${Date.parse(official) / 1000}:F>`,
    );
    expect(JSON.stringify(cards[0])).toContain(
      `<t:${Date.parse(proposed) / 1000}:F>`,
    );
    expect(JSON.stringify(cards[2])).toContain(
      `<t:${Date.parse(proposed) / 1000}:F>`,
    );
  });

  it("serializes approval against the actual staff fixture editor", async () => {
    const r = await pending();
    const [f] = await db().select().from(fixtures).where(eq(fixtures.id, id));
    const changed = "2090-01-05T12:00:00.000Z";
    const results = await Promise.allSettled([
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
      fixtureCommand(admin, slug, {
        action: "edit",
        confirmed: true,
        fixtureId: id,
        expectedVersion: 0,
        label: f.label,
        roundId: f.roundId,
        homeTeamId: ta,
        awayTeamId: tb,
        scheduledAt: changed,
        timeZone: f.timeZone,
        status: f.status,
        mappoolId: f.mappoolId,
        position: f.position,
        homeSourceId: null,
        homeSourceOutcome: null,
        awaySourceId: null,
        awaySourceOutcome: null,
      }),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const [saved] = await db().select().from(scheduleRequests);
    const approved = saved.status === "approved";
    expect((await db().select().from(fixtures))[0]).toMatchObject({
      version: 1,
      scheduledAt: new Date(approved ? proposed : changed),
    });
    expect(saved.status).toBe(approved ? "approved" : "expired");
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(approved ? 1 : 0);
    expect(
      (await db().select().from(resultAuditEvents)).filter(
        (e) => e.action === "fixture_reschedule",
      ),
    ).toHaveLength(approved ? 1 : 0);
  });
  it("serializes approval against the actual referee start command", async () => {
    const r = await pending();
    const w = await refereeWorkspace(admin, slug, id);
    const results = await Promise.allSettled([
      scheduleCommand(
        admin,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
      refereeCommand(admin, slug, id, {
        action: "set_order",
        firstBanTeamId: ta,
        firstPickTeamId: tb,
        expectedRevision: 0,
        dependencyFingerprint: w.dependencyFingerprint,
        requestKey: randomUUID(),
      }),
    ]);
    expect(results.filter((x) => x.status === "fulfilled")).toHaveLength(1);
    const [saved] = await db().select().from(scheduleRequests);
    const approved = saved.status === "approved";
    expect(saved.status).toBe(approved ? "approved" : "expired");
    expect(
      (await db().select().from(fixtures))[0].scheduledAt?.toISOString(),
    ).toBe(approved ? proposed : official);
    const operational = await db().execute(
      sql`SELECT * FROM referee_events WHERE payload->>'type'='order_set'`,
    );
    expect(operational.rows).toHaveLength(approved ? 0 : 1);
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(approved ? 1 : 0);
    expect(
      (await db().select().from(resultAuditEvents)).filter(
        (e) => e.action === "fixture_reschedule",
      ),
    ).toHaveLength(approved ? 1 : 0);
  });
  it.each(["team", "captain-membership", "result", "started"])(
    "invalidates pending agreement on %s changes and rejects approval without a success event",
    async (change) => {
      const r = await pending();
      if (change === "team")
        await db()
          .update(fixtures)
          .set({ homeTeamId: null })
          .where(eq(fixtures.id, id));
      if (change === "captain-membership")
        await db()
          .update(memberships)
          .set({ leftAt: new Date() })
          .where(eq(memberships.userId, a.osuId));
      if (change === "result")
        await db().insert(matchResults).values({ fixtureId: id });
      if (change === "started")
        await db()
          .update(fixtures)
          .set({ status: "in_progress" })
          .where(eq(fixtures.id, id));
      await expect(
        scheduleCommand(
          admin,
          slug,
          command("approve", { requestId: r.id, expectedVersion: 2 }),
        ),
      ).rejects.toMatchObject({ status: 409 });
      expect((await db().select().from(scheduleRequests))[0].status).toBe(
        "expired",
      );
      expect(
        (await db().select().from(scheduleEvents)).filter(
          (e) => e.action === "approve",
        ),
      ).toHaveLength(0);
      expect(await db().select().from(resultAuditEvents)).toHaveLength(0);
    },
  );
  it("rechecks revoked scoped staff grants and does not broaden referee privileges", async () => {
    const r = await pending();
    const [grant] = await db()
      .insert(staffRoles)
      .values({
        userId: other.osuId,
        role: "admin",
        editionSlug: slug,
        grantedBy: admin.osuId,
      })
      .returning();
    expect((await scheduleWorkspace(other, slug)).admin).toBe(true);
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.id, grant.id));
    await db().insert(staffRoles).values({
      userId: other.osuId,
      role: "referee",
      editionSlug: slug,
      grantedBy: admin.osuId,
    });
    await expect(
      scheduleCommand(
        other,
        slug,
        command("approve", { requestId: r.id, expectedVersion: 2 }),
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect((await db().select().from(scheduleRequests))[0].status).toBe(
      "pending",
    );
    expect(
      (await db().select().from(scheduleEvents)).filter(
        (e) => e.action === "approve",
      ),
    ).toHaveLength(0);
  });
  it("does not inherit availability from a previous membership when a player rejoins", async () => {
    await scheduleCommand(
      player,
      slug,
      command("availability", {
        expectedVersion: 0,
        intervals: [{ start: official, end: proposed }],
      }),
    );
    await db()
      .update(memberships)
      .set({ leftAt: new Date() })
      .where(eq(memberships.userId, player.osuId));
    await expect(scheduleWorkspace(player, slug)).rejects.toMatchObject({
      status: 403,
    });
    await db().insert(memberships).values({
      editionSlug: slug,
      teamId: ta,
      userId: player.osuId,
      origin: "draft",
    });
    expect(
      (await scheduleWorkspace(player, slug)).fixtures[0].ownAvailability
        .intervals,
    ).toEqual([]);
    expect((await scheduleWorkspace(a, slug)).fixtures[0].unreported).toBe(2);
    await scheduleCommand(
      player,
      slug,
      command("availability", {
        expectedVersion: 1,
        intervals: [{ start: proposed, end: "2090-01-02T13:00:00Z" }],
      }),
    );
    expect(
      (await scheduleWorkspace(a, slug)).fixtures[0].summary[0].count,
    ).toBe(1);
  });
  it("publishes the approved start with the linked prediction deadline and preserves officials", async () => {
    const [fixture] = await db()
      .select()
      .from(fixtures)
      .where(eq(fixtures.id, id));
    await db()
      .insert(pickemWindows)
      .values({
        editionSlug: slug,
        fixtureId: id,
        roundId: fixture.roundId,
        homeTeamId: ta,
        awayTeamId: tb,
        ruleVersion: "test",
        scoringVersion: pickemScoringVersion,
        scoreEnabled: false,
        rules: {
          series: { type: "first_to", wins: 6 },
          tiedMapPolicy: "require_replay",
        },
        closesAt: new Date(official),
        followsFixtureStart: true,
      });
    const getWindow = async () => (await db().select().from(pickemWindows))[0];
    await db()
      .insert(fixtureReferees)
      .values({ fixtureId: id, userId: other.osuId, assignedBy: admin.osuId });
    await db()
      .insert(fixtureStreams)
      .values({
        fixtureId: id,
        userId: other.osuId,
        source: "staff",
        assignedBy: admin.osuId,
        confirmedScheduledAt: new Date(official),
        confirmedTimeZone: "Asia/Taipei",
      });
    const r = await pending();
    expect((await publicFixture(slug, id))?.scheduledAt).toBe(official);
    expect((await getWindow()).closesAt.toISOString()).toBe(official);
    await scheduleCommand(
      admin,
      slug,
      command("approve", { requestId: r.id, expectedVersion: 2 }),
    );
    const published = await publicFixture(slug, id);
    expect(published?.scheduledAt).toBe(proposed);
    expect(await getWindow()).toMatchObject({
      closesAt: new Date(proposed),
      version: 1,
    });
    expect(JSON.stringify(published)).not.toContain('"basis"');
    expect((await db().select().from(fixtureReferees))[0].userId).toBe(
      other.osuId,
    );
    expect((await db().select().from(fixtureStreams))[0]).toMatchObject({
      userId: other.osuId,
      confirmedScheduledAt: new Date(official),
    });
    expect(
      (await db().select().from(resultAuditEvents)).filter(
        (e) => e.action === "fixture_reschedule",
      ),
    ).toHaveLength(1);
  });
});
