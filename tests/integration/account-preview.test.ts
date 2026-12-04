import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { eq, inArray } from "drizzle-orm";
import { NextRequest } from "next/server";
import { closeDb, db } from "@/db";
import { accountPreviews, users } from "@/db/schema";
import { POST } from "@/app/auth/account-preview/route";
import {
  accountPreviewAction,
  accountPreviewCookie,
} from "@/lib/account-preview-model";
import { auditLog } from "@/lib/audit";
import { readAccountPreview } from "@/lib/auth/account-preview";
import { createSession, readSession, revokeSession } from "@/lib/auth/sessions";
import { hashToken } from "@/lib/auth/tokens";
import { assertTestDatabase } from "../database";

const testUrl = process.env.TEST_DATABASE_URL;
const origin = "https://oclr.example.test";
const operator = { osuId: 940061, username: "Synthetic preview Admin" };
const target = { osuId: 940062, username: "Synthetic preview user" };
const other = { osuId: 940063, username: "Synthetic non-preview Admin" };

describe.skipIf(!testUrl)("read-only account preview sessions", () => {
  beforeAll(async () => {
    assertTestDatabase(testUrl);
    vi.stubEnv("DATABASE_URL", testUrl);
    vi.stubEnv("APP_URL", origin);
    vi.stubEnv("ADMIN_OSU_IDS", `${operator.osuId},${other.osuId}`);
    vi.stubEnv("OCLR_ACCOUNT_PREVIEW_ADMIN_OSU_IDS", String(operator.osuId));
    await db().insert(users).values([operator, target, other]);
  });
  afterEach(() => vi.useRealTimers());
  afterAll(async () => {
    await db()
      .delete(accountPreviews)
      .where(eq(accountPreviews.operatorId, operator.osuId));
    await db()
      .delete(users)
      .where(inArray(users.osuId, [operator.osuId, target.osuId, other.osuId]));
    await closeDb();
    vi.unstubAllEnvs();
  });

  function write(
    session: string,
    command: Record<string, string>,
    preview?: string,
  ) {
    const cookie =
      `__Host-oclr_session=${session}` +
      (preview ? `; ${accountPreviewCookie}=${preview}` : "");
    return POST(
      new NextRequest(`${origin}${accountPreviewAction}`, {
        method: "POST",
        headers: { origin, cookie },
        body: new URLSearchParams(command),
      }),
    );
  }
  const start = (session: string) =>
    write(session, { action: "start", osuId: String(target.osuId) });

  it("binds a switch to one opted-in browser session and audits its start and stop", async () => {
    const [session, secondSession, unlisted] = await Promise.all([
      createSession(operator.osuId),
      createSession(operator.osuId),
      createSession(other.osuId),
    ]);
    expect((await start(unlisted.token)).status).toBe(404);
    const opened = await start(session.token);
    expect(opened.status).toBe(303);
    const cookie = opened.cookies.get(accountPreviewCookie)!;
    expect(cookie).toMatchObject({ secure: true, httpOnly: true, path: "/" });
    expect(opened.cookies.has("__Host-oclr_session")).toBe(false);
    expect(await readSession(cookie.value)).toBeNull();
    expect(
      await readAccountPreview(secondSession.token, cookie.value),
    ).toBeNull();
    expect(await readAccountPreview(session.token, cookie.value)).toMatchObject(
      { target, operatorId: operator.osuId },
    );
    await write(secondSession.token, { action: "stop" }, cookie.value);
    expect(
      await readAccountPreview(session.token, cookie.value),
    ).not.toBeNull();
    const closed = await write(session.token, { action: "stop" }, cookie.value);
    expect(closed.status).toBe(303);
    expect(closed.cookies.get(accountPreviewCookie)?.maxAge).toBe(0);
    expect(await readAccountPreview(session.token, cookie.value)).toBeNull();
    expect(await readSession(session.token)).toEqual(operator);

    const events = await auditLog(operator, { module: "site" });
    const previews = events.rows.filter(
      (row) => row.entityType === "account preview",
    );
    expect(previews.map(({ action }) => action).sort()).toEqual([
      "account_preview_ended",
      "account_preview_started",
    ]);
    expect(new Set(previews.map(({ id }) => id)).size).toBe(2);
    for (const row of previews)
      expect(row).toMatchObject({
        actorId: operator.osuId,
        entityId: String(target.osuId),
      });
  });

  it("revokes the previous preview, expires on the server and follows original login revocation", async () => {
    const session = await createSession(operator.osuId);
    const first = (await start(session.token)).cookies.get(
      accountPreviewCookie,
    )!.value;
    const second = (await start(session.token)).cookies.get(
      accountPreviewCookie,
    )!.value;
    expect(await readAccountPreview(session.token, first)).toBeNull();
    expect(await readAccountPreview(session.token, second)).not.toBeNull();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 16 * 60_000);
    expect(await readAccountPreview(session.token, second)).toBeNull();
    vi.useRealTimers();
    await revokeSession(session.token);
    expect(await readAccountPreview(session.token, second)).toBeNull();
    const [saved] = await db()
      .select()
      .from(accountPreviews)
      .where(eq(accountPreviews.tokenHash, hashToken(second)));
    expect(saved).toMatchObject({
      sessionHash: null,
      operatorId: operator.osuId,
      targetId: target.osuId,
    });
  });
});
