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
} from "../../src/db/schema";
import {
  siteSettingsForAdmin,
  updateSiteSettings,
  defaultSiteAppearance,
  publicSiteFeatures,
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
      sql`TRUNCATE chat_prompt_settings, chat_prompt_events, site_settings, site_setting_events, edition_state, users CASCADE`,
    );
    await seedEditions([edition]);
    await db().insert(users).values([admin, operator]);
  });
  afterAll(async () => {
    await db().execute(
      sql`TRUNCATE chat_prompt_settings, chat_prompt_events, site_settings, site_setting_events`,
    );
    await closeDb();
    vi.unstubAllEnvs();
  });
  it("defaults Dominance off and separately audits authorized changes to its visibility", async () => {
    const patch = (dominanceEnabled: unknown, expectedRevision: number) =>
      PATCH(
        new Request(origin + updateSiteAppearanceWrite.path, {
          method: "PATCH",
          headers: { origin, "content-type": "application/json" },
          body: JSON.stringify({ dominanceEnabled, expectedRevision }),
        }),
      );
    expect(await publicSiteFeatures()).toEqual({ dominanceEnabled: false });
    vi.mocked(requireUser).mockResolvedValue(operator);
    expect((await patch(true, 0)).status).toBe(403);
    vi.mocked(requireUser).mockResolvedValue(admin);
    expect((await patch("true", 0)).status).toBe(400);
    await updateSiteSettings(admin, save("cute-pastel"));
    const enabled = await patch(true, 1);
    expect(enabled.status).toBe(200);
    expect(await enabled.json()).toMatchObject({
      defaultAppearance: "cute-pastel",
      dominanceEnabled: true,
      revision: 2,
    });
    expect(await publicSiteFeatures()).toEqual({ dominanceEnabled: true });
    expect((await patch(false, 1)).status).toBe(409);
    expect((await patch(true, 2)).status).toBe(200);
    expect(await db().select().from(siteSettingEvents)).toHaveLength(2);
    expect((await auditLog(admin, { module: "site" })).rows[0]).toMatchObject({
      action: "site_dominance_changed",
      before: { dominanceEnabled: false, revision: 1 },
      after: { dominanceEnabled: true, revision: 2 },
    });
    expect((await patch(false, 2)).status).toBe(200);
    expect(await publicSiteFeatures()).toEqual({ dominanceEnabled: false });
  });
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
