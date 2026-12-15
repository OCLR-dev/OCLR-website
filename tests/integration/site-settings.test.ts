import {
  GET as indexStatus,
  POST as syncIndex,
} from "../../src/app/api/admin/settings/chat/index/route";
import { refreshChatIndex } from "../../src/lib/chat-index-worker";
import { withReadChannel } from "../../src/lib/read-channel";
import { after } from "next/server";
import { chatIndexStatusSchema } from "../../src/lib/chat-prompt-contract";
vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: vi.fn(),
}));
vi.mock("server-only", () => ({}));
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
  users,
  staffRoles,
  siteSettings,
  siteSettingEvents,
  chatIndexRuns,
  chatSourceVectors,
  chatPublicPages,
} from "../../src/db/schema";
import {
  siteSettingsForAdmin,
  updateSiteSettings,
  defaultSiteAppearance,
} from "../../src/lib/site-settings";
import { auditLog } from "../../src/lib/audit";
import { assertTestDatabase } from "../database";
import { seedEditions } from "../fixtures/editions";
import { edition } from "../fixtures/edition";
import { PATCH as PATCH_CHAT } from "../../src/app/api/admin/settings/chat/route";
import { chatPromptForAdmin } from "../../src/lib/chat-prompt-settings";
import { PATCH } from "../../src/app/api/admin/settings/route";
import { requireUser } from "../../src/lib/auth/user";
import { updateSiteAppearanceWrite } from "../../src/lib/admin-operations-write-contracts";

vi.mock("../../src/lib/auth/user", async (original) => ({
  ...(await original<typeof import("../../src/lib/auth/user")>()),
  requireUser: vi.fn(),
}));
const origin = "https://oclr.example.test";

import {
  publicAppearances,
  seasonAppearances,
} from "../../src/lib/preferences";

const url = process.env.TEST_DATABASE_URL;
const admin = { osuId: 1320001, username: "Synthetic Site Admin" };
const operator = { osuId: 1320002, username: "Synthetic Operator" };
const save = (defaultAppearance = "cute-pastel", expectedRevision = 0) => ({
  defaultAppearance,
  expectedRevision,
});
// Frozen historical fixtures: these values could be stored before season
// appearances stopped being allowed as new site-wide defaults.
const legacySiteAppearances: readonly string[] = [
  "skyline-pop",
  "glacier-blue",
  "sakura-circuit",
  "graphite-arena",
  "orbital-pulse",
  "prism-overture",
  "azure-brush",
  "frost-waltz",
  "verdant-prelude",
  "chromatic-origins",
];
describe.skipIf(!url)("global site appearance settings", () => {
  beforeAll(() => {
    assertTestDatabase(url);
    vi.stubEnv("DATABASE_URL", url!);
    vi.stubEnv("ADMIN_OSU_IDS", String(admin.osuId));
    vi.stubEnv("APP_URL", origin);
  });
  beforeEach(async () => {
    await db().execute(
      sql`TRUNCATE chat_index_runs, chat_prompt_settings, chat_prompt_events, site_settings, site_setting_events, edition_state, users CASCADE`,
    );
    await seedEditions([edition]);
    await db().insert(users).values([admin, operator]);
  });
  afterAll(async () => {
    await db().execute(
      sql`TRUNCATE chat_index_runs, chat_prompt_settings, chat_prompt_events, site_settings, site_setting_events`,
    );
    await closeDb();
    vi.unstubAllEnvs();
  });
  const requestSync = (sender = origin, body = "{}") =>
    syncIndex(
      new Request(origin + "/api/admin/settings/chat/index", {
        method: "POST",
        headers: { origin: sender, "content-type": "application/json" },
        body,
      }),
    );
  it("allows only the local global admin to start and inspect index runs", async () => {
    vi.mocked(requireUser).mockResolvedValue(operator);
    await db().insert(staffRoles).values({
      userId: operator.osuId,
      role: "admin",
      editionSlug: edition.slug,
      grantedBy: admin.osuId,
    });
    expect((await requestSync()).status).toBe(403);
    expect((await requestSync(origin, '{"retryArtwork":true}')).status).toBe(
      403,
    );
    expect((await indexStatus()).status).toBe(403);
    vi.mocked(requireUser).mockResolvedValue(admin);
    expect((await requestSync("https://other.invalid")).status).toBe(403);
    expect((await requestSync(origin, '{"private":true}')).status).toBe(400);
    expect((await withReadChannel(() => requestSync())).status).toBe(403);
    expect((await withReadChannel(indexStatus)).status).toBe(403);
    expect(await db().select().from(chatIndexRuns)).toHaveLength(0);
  });
  it("runs in the background, coalesces manual and timed passes, and indexes only public data", async () => {
    vi.mocked(requireUser).mockResolvedValue(admin);
    vi.stubEnv("OCLR_CHAT_EMBEDDING_MODEL", "");
    vi.stubEnv("OCLR_CHAT_VISION_MODEL", "");
    await seedEditions([
      edition,
      { ...edition, slug: "test-private", published: false },
    ]);
    await db().delete(chatPublicPages);
    vi.mocked(after).mockClear();
    const start = await requestSync();
    expect(start.status).toBe(202);
    expect(start.headers.get("Cache-Control")).toBe("no-store");
    expect(chatIndexStatusSchema.parse(await start.json())).toMatchObject({
      status: "running",
      finishedAt: null,
    });
    expect(await (await requestSync()).json()).toMatchObject({
      status: "running",
    });
    expect(await refreshChatIndex()).toMatchObject({ status: "busy" });
    expect(after).toHaveBeenCalledTimes(1);
    const task = vi.mocked(after).mock.calls[0][0];
    if (typeof task !== "function") throw new Error("Missing background task");
    await task();
    const response = await indexStatus();
    expect(response.status).toBe(200);
    const result = chatIndexStatusSchema.parse(await response.json());
    expect(result).toMatchObject({
      status: "complete",
      failed: 0,
      finishedAt: expect.any(String),
    });
    const pages = await db().$count(chatPublicPages);
    expect(pages).toBeGreaterThan(0);
    expect(result!.updated).toBe(
      pages + (await db().$count(chatSourceVectors)),
    );
    expect(
      await db().$count(
        chatSourceVectors,
        eq(chatSourceVectors.editionSlug, "test-private"),
      ),
    ).toBe(0);
    expect(await db().select().from(chatIndexRuns)).toMatchObject([
      { actorId: admin.osuId, status: "complete" },
    ]);
    expect(await refreshChatIndex()).toMatchObject({
      status: "complete",
      updated: 0,
    });
    expect(await (await indexStatus()).json()).toMatchObject({
      status: "complete",
      updated: 0,
    });
  });
  it("accepts only the bounded artwork retry command and leaves page data alone", async () => {
    vi.mocked(requireUser).mockResolvedValue(admin);
    vi.stubEnv("OCLR_CHAT_BASE_URL", "https://synthetic.invalid/v1");
    vi.stubEnv("OCLR_CHAT_MODEL", "test");
    vi.stubEnv("OCLR_CHAT_VISION_MODEL", "test");
    vi.stubEnv("OCLR_CHAT_EMBEDDING_MODEL", "");
    vi.mocked(after).mockClear();
    await db().delete(chatPublicPages);
    expect(
      (await requestSync(origin, '{"retryArtwork":true,"image":"private"}'))
        .status,
    ).toBe(400);
    const response = await requestSync(origin, '{"retryArtwork":true}');
    expect(await response.json()).toMatchObject({
      artwork: { retryOnly: true },
    });
    const task = vi.mocked(after).mock.calls[0][0];
    if (typeof task !== "function") throw new Error("Missing background task");
    await task();
    expect(await (await indexStatus()).json()).toMatchObject({
      status: "complete",
      updated: 0,
      artwork: { retryOnly: true },
    });
    expect(await db().$count(chatPublicPages)).toBe(0);
  });
  it("recovers an interrupted run, releases the lock on scheduling failure and permits retries", async () => {
    vi.mocked(requireUser).mockResolvedValue(admin);
    await db().insert(chatIndexRuns).values({ lockPid: -1 });
    expect(await (await indexStatus()).json()).toMatchObject({
      status: "failed",
    });
    vi.mocked(after).mockImplementationOnce(() => {
      throw new Error("Cannot schedule");
    });
    expect((await requestSync()).status).toBe(500);
    expect(await (await indexStatus()).json()).toMatchObject({
      status: "failed",
    });
    expect((await refreshChatIndex()).status).toBe("complete");
  });
  it.each([false, true])(
    "ignores the retired Dominance setting (%s) while preserving its audit history",
    async (dominanceEnabled) => {
      await db()
        .insert(siteSettings)
        .values({ id: 1, dominanceEnabled, revision: 1 });
      await db().insert(siteSettingEvents).values({
        actorId: admin.osuId,
        before: "default",
        after: "default",
        beforeDominanceEnabled: !dominanceEnabled,
        afterDominanceEnabled: dominanceEnabled,
        revision: 1,
      });
      expect(await siteSettingsForAdmin(admin)).not.toHaveProperty(
        "dominanceEnabled",
      );
      const saved = await updateSiteSettings(admin, save("cute-pastel", 1));
      expect(saved).not.toHaveProperty("dominanceEnabled");
      expect(
        updateSiteAppearanceWrite.response.safeParse({
          ...saved,
          updatedAt: saved.updatedAt.toISOString(),
        }).success,
      ).toBe(true);
      expect(await updateSiteSettings(admin, save("cute-pastel", 2))).toEqual(
        saved,
      );
      expect((await db().select().from(siteSettings))[0].dominanceEnabled).toBe(
        dominanceEnabled,
      );
      expect((await auditLog(admin, { module: "site" })).rows).toContainEqual(
        expect.objectContaining({
          action: "site_dominance_changed",
          before: { dominanceEnabled: !dominanceEnabled, revision: 0 },
          after: { dominanceEnabled, revision: 1 },
        }),
      );
    },
  );
  it("saves and clears a prompt with global authorization, revisions and redacted audit history", async () => {
    const savePrompt = (
      prompt: string,
      expectedRevision: number,
      maxOutputTokens?: unknown,
    ) =>
      PATCH_CHAT(
        new Request(origin + "/api/admin/settings/chat", {
          method: "PATCH",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({ prompt, expectedRevision, maxOutputTokens }),
        }),
      );
    vi.mocked(requireUser).mockResolvedValue(operator);
    expect(await chatPromptForAdmin(operator)).toBeNull();
    expect((await savePrompt("Denied", 0)).status).toBe(403);
    vi.mocked(requireUser).mockResolvedValue(admin);
    expect(await chatPromptForAdmin(admin)).toEqual({
      prompt: "",
      maxOutputTokens: 2048,
      revision: 0,
    });
    expect((await savePrompt("x".repeat(3001), 0)).status).toBe(400);
    for (const invalid of [0, 16385, 1.5, "2048", null]) {
      expect((await savePrompt("", 0, invalid)).status).toBe(400);
    }
    const prompt = "Synthetic prompt with unique instructions.";
    const response = await savePrompt(" " + prompt + " ", 0);
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toEqual({ prompt, revision: 1 });
    expect((await savePrompt("", 0)).status).toBe(409);
    expect((await savePrompt(prompt, 1)).status).toBe(200);
    expect(await (await savePrompt("", 1)).json()).toEqual({
      prompt: "",
      revision: 2,
    });
    expect(await (await savePrompt("", 2, 16384)).json()).toEqual({
      prompt: "",
      maxOutputTokens: 16384,
      revision: 3,
    });
    expect((await savePrompt("", 2, 1)).status).toBe(409);
    expect(await (await savePrompt("", 3, 16384)).json()).toMatchObject({
      revision: 3,
    });
    expect(await (await savePrompt("Legacy edit", 3)).json()).toEqual({
      prompt: "Legacy edit",
      revision: 4,
    });
    expect(await chatPromptForAdmin(admin)).toMatchObject({
      maxOutputTokens: 16384,
    });
    const audit = await auditLog(admin, { module: "site" });
    expect(audit.rows.map((row) => row.action)).toEqual([
      "chat_prompt_updated",
      "chat_prompt_updated",
      "chat_prompt_updated",
      "chat_prompt_updated",
    ]);
    expect(audit.rows[1]).toMatchObject({
      before: { outputLimit: 2048 },
      after: { outputLimit: 16384 },
    });
    expect(JSON.stringify(audit)).not.toContain(prompt);
    expect(await siteSettingsForAdmin(admin)).toMatchObject({ revision: 0 });
  });
  it.each(publicAppearances.filter((value) => value !== "default"))(
    "saves %s with an authoritative audit event",
    async (appearance) => {
      expect(await siteSettingsForAdmin(admin)).toMatchObject({
        defaultAppearance: "default",
        revision: 0,
      });
      vi.mocked(requireUser).mockResolvedValue(admin);
      const patch = (input: unknown) =>
        PATCH(
          new Request(origin + updateSiteAppearanceWrite.path, {
            method: "PATCH",
            headers: { origin, "content-type": "application/json" },
            body: JSON.stringify(input),
          }),
        );
      const response = await patch(save(appearance));
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toBe("no-store");
      const body = await response.json();
      const saved = updateSiteAppearanceWrite.response.parse(body);
      expect(saved).toEqual(body);
      expect((await patch(save(appearance))).status).toBe(409);
      expect(saved).toMatchObject({
        id: 1,
        defaultAppearance: appearance,
        revision: 1,
      });
      expect(await defaultSiteAppearance()).toBe(appearance);
      const logs = await auditLog(admin, { module: "site" });
      expect(logs.total).toBe(1);
      expect(logs.rows[0]).toMatchObject({
        actorId: admin.osuId,
        username: admin.username,
        edition: null,
        entityType: "site settings",
        entityId: "1",
        action: "site_appearance_changed",
        before: { defaultAppearance: "default", revision: 0 },
        after: { defaultAppearance: appearance, revision: 1 },
      });
      expect(new Date(logs.rows[0].timestamp).getTime()).toBeGreaterThan(
        Date.now() - 30000,
      );
      const unchanged = await patch(save(appearance, 1));
      expect(unchanged.status).toBe(200);
      expect(await unchanged.json()).toEqual(saved);
      expect(await db().select().from(siteSettingEvents)).toHaveLength(1);
    },
  );
  it.each(
    seasonAppearances.filter((theme) => legacySiteAppearances.includes(theme)),
  )(
    "rejects new site-wide %s saves and safely reads legacy values",
    async (theme) => {
      await db()
        .insert(siteSettings)
        .values({ id: 1, defaultAppearance: theme, revision: 5 });
      const raw = await siteSettingsForAdmin(admin);
      expect(raw.defaultAppearance).toBe(theme);
      expect(await defaultSiteAppearance()).toBe("default");
      await expect(
        updateSiteSettings(admin, save(theme, 5)),
      ).rejects.toMatchObject({ status: 400 });
      expect(await siteSettingsForAdmin(admin)).toEqual(raw);
      expect(await db().select().from(siteSettingEvents)).toHaveLength(0);
      await updateSiteSettings(admin, save("default", 5));
      expect((await db().select().from(siteSettingEvents))[0]).toMatchObject({
        before: theme,
        after: "default",
        revision: 6,
      });
    },
  );
  it.each(
    seasonAppearances.filter((theme) => !legacySiteAppearances.includes(theme)),
  )(
    "rejects new site-wide %s values at the application and database boundaries",
    async (theme) => {
      const before = await siteSettingsForAdmin(admin);
      expect(before).toMatchObject({
        defaultAppearance: "default",
        revision: 0,
      });
      await expect(
        updateSiteSettings(admin, save(theme)),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        db().insert(siteSettings).values({ id: 1, defaultAppearance: theme }),
      ).rejects.toMatchObject({
        cause: { code: "23514", constraint: "site_settings_appearance" },
      });
      expect(await siteSettingsForAdmin(admin)).toEqual(before);
      expect(await defaultSiteAppearance()).toBe("default");
      expect(await db().select().from(siteSettingEvents)).toHaveLength(0);
    },
  );
  it.each([
    ["admin", edition.slug],
    ["mappooler", null],
    ["referee", null],
  ] as const)(
    "rejects %s with scope %s on both reads and writes",
    async (role, editionSlug) => {
      await db().insert(staffRoles).values({
        userId: operator.osuId,
        role,
        editionSlug,
        grantedBy: admin.osuId,
      });
      await expect(siteSettingsForAdmin(operator)).rejects.toMatchObject({
        status: 403,
      });
      await expect(updateSiteSettings(operator, save())).rejects.toMatchObject({
        status: 403,
      });
      if (role === "admin")
        expect((await auditLog(operator, { module: "site" })).total).toBe(0);
      expect(await db().select().from(siteSettingEvents)).toHaveLength(0);
    },
  );
  it("allows persistent global Admins, denies ordinary players and applies revocations immediately", async () => {
    await expect(updateSiteSettings(operator, save())).rejects.toMatchObject({
      status: 403,
    });
    const [grant] = await db()
      .insert(staffRoles)
      .values({
        userId: operator.osuId,
        role: "admin",
        editionSlug: null,
        grantedBy: admin.osuId,
      })
      .returning();
    await updateSiteSettings(operator, save());
    await db()
      .update(staffRoles)
      .set({ revokedAt: new Date() })
      .where(eq(staffRoles.id, grant.id));
    await expect(siteSettingsForAdmin(operator)).rejects.toMatchObject({
      status: 403,
    });
    await expect(
      updateSiteSettings(operator, save("default", 1)),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (await db().select().from(siteSettingEvents)).map(
        (event) => event.actorId,
      ),
    ).toEqual([operator.osuId]);
  });
  it("rejects forged actor fields and invalid appearance/revision without success events", async () => {
    for (const data of [
      save("dark"),
      save("<script>"),
      save("default", -1),
      { ...save(), actorId: operator.osuId },
      { ...save(), reason: "Fake" },
      { dominanceEnabled: false, expectedRevision: 0 },
      { ...save(), dominanceEnabled: false },
    ])
      await expect(updateSiteSettings(admin, data)).rejects.toMatchObject({
        status: 400,
      });
    expect(await db().select().from(siteSettingEvents)).toHaveLength(0);
  });
  it("serializes simultaneous first saves and refuses stale editors without overwriting", async () => {
    const results = await Promise.allSettled([
      updateSiteSettings(admin, save()),
      updateSiteSettings(admin, save()),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      results.find((result) => result.status === "rejected"),
    ).toMatchObject({ reason: { status: 409 } });
    await expect(
      updateSiteSettings(admin, save("default")),
    ).rejects.toMatchObject({ status: 409 });
    expect((await siteSettingsForAdmin(admin)).defaultAppearance).toBe(
      "cute-pastel",
    );
    expect(await db().select().from(siteSettingEvents)).toHaveLength(1);
  });
  it("rolls back the settings update when the audit insert fails", async () => {
    await db().insert(siteSettings).values({ id: 1 });
    await db().execute(
      sql`CREATE FUNCTION reject_site_audit_test() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Synthetic audit failure'; END $$`,
    );
    try {
      await db().execute(
        sql`CREATE TRIGGER reject_site_audit_test BEFORE INSERT ON site_setting_events FOR EACH ROW EXECUTE FUNCTION reject_site_audit_test()`,
      );
      await expect(updateSiteSettings(admin, save())).rejects.toThrow();
      expect(await siteSettingsForAdmin(admin)).toMatchObject({
        defaultAppearance: "default",
        revision: 0,
      });
      expect(await db().select().from(siteSettingEvents)).toHaveLength(0);
    } finally {
      await db().execute(
        sql`DROP TRIGGER IF EXISTS reject_site_audit_test ON site_setting_events`,
      );
      await db().execute(sql`DROP FUNCTION reject_site_audit_test()`);
    }
  });
});
