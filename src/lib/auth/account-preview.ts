import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { accountPreviews, sessions, users } from "@/db/schema";
import { accountPreviewLifetimeMinutes } from "../account-preview-model";
import { appUrl } from "../app-url";
import { HttpError } from "../http-error";
import { bootstrapAdminIds } from "./staff";
import { hashToken, randomToken, validToken } from "./tokens";

function previewOperators() {
  if (
    !process.env.OCLR_ACCOUNT_PREVIEW_ADMIN_OSU_IDS ||
    process.env.OCLR_DATA_SOURCE === "remote" ||
    !process.env.APP_URL
  )
    return [];
  try {
    if (new URL(appUrl()).protocol !== "https:") return [];
  } catch {
    return [];
  }
  const allowed = new Set(
    process.env.OCLR_ACCOUNT_PREVIEW_ADMIN_OSU_IDS.split(",").map((id) =>
      id.trim(),
    ),
  );
  return bootstrapAdminIds().filter((id) => allowed.has(String(id)));
}

export function canPreviewAccounts(osuId: number) {
  return previewOperators().includes(osuId);
}

export async function readAccountPreview(
  sessionToken: string | undefined,
  previewToken: string | undefined,
) {
  const allowed = previewOperators();
  if (!validToken(sessionToken) || !validToken(previewToken) || !allowed.length)
    return null;
  const now = new Date();
  const [preview] = await db()
    .select({
      operatorId: accountPreviews.operatorId,
      target: { osuId: users.osuId, username: users.username },
      expiresAt: accountPreviews.expiresAt,
    })
    .from(accountPreviews)
    .innerJoin(sessions, eq(sessions.tokenHash, accountPreviews.sessionHash))
    .innerJoin(users, eq(users.osuId, accountPreviews.targetId))
    .where(
      and(
        eq(accountPreviews.tokenHash, hashToken(previewToken)),
        eq(sessions.tokenHash, hashToken(sessionToken)),
        eq(sessions.userId, accountPreviews.operatorId),
        gt(sessions.expiresAt, now),
        gt(accountPreviews.expiresAt, now),
        isNull(accountPreviews.endedAt),
      ),
    );
  return preview && allowed.includes(preview.operatorId) ? preview : null;
}

export async function startAccountPreview(
  sessionToken: string | undefined,
  targetId: number,
) {
  const allowed = previewOperators();
  if (!allowed.length)
    throw new HttpError(404, "Account preview is unavailable.");
  if (!validToken(sessionToken))
    throw new HttpError(401, "Sign in with osu! to continue.");
  const sessionHash = hashToken(sessionToken);
  return db().transaction(async (tx) => {
    // Serialize switches on this login, including concurrent tabs and logout.
    const [operator] = await tx
      .select()
      .from(sessions)
      .where(eq(sessions.tokenHash, sessionHash))
      .for("update");
    const now = new Date();
    if (!operator || operator.expiresAt <= now)
      throw new HttpError(401, "Sign in with osu! to continue.");
    if (!allowed.includes(operator.userId))
      throw new HttpError(404, "Account preview is unavailable.");
    const [target] = await tx
      .select({ osuId: users.osuId })
      .from(users)
      .where(eq(users.osuId, targetId));
    if (!target) throw new HttpError(404, "The requested user was not found.");

    const token = randomToken();
    const expiresAt = new Date(
      Math.min(
        now.getTime() + accountPreviewLifetimeMinutes * 60_000,
        operator.expiresAt.getTime(),
      ),
    );
    await tx
      .update(accountPreviews)
      .set({ endedAt: now })
      .where(
        and(
          eq(accountPreviews.sessionHash, sessionHash),
          isNull(accountPreviews.endedAt),
        ),
      );
    await tx.insert(accountPreviews).values({
      tokenHash: hashToken(token),
      sessionHash,
      operatorId: operator.userId,
      targetId,
      startedAt: now,
      expiresAt,
    });
    return token;
  });
}

export async function stopAccountPreview(
  sessionToken: string | undefined,
  previewToken: string | undefined,
) {
  if (!validToken(sessionToken) || !validToken(previewToken)) return;
  await db()
    .update(accountPreviews)
    .set({ endedAt: new Date() })
    .where(
      and(
        eq(accountPreviews.sessionHash, hashToken(sessionToken)),
        eq(accountPreviews.tokenHash, hashToken(previewToken)),
        isNull(accountPreviews.endedAt),
      ),
    );
}
