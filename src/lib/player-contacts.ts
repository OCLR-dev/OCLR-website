import { qqNumber } from "./player-contact-contract";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import { playerContacts as contacts } from "@/db/schema";
import type { BrowserSessionContext } from "./auth/sessions";
import { hashToken, randomToken, validToken } from "./auth/tokens";
import { appUrl } from "./app-url";
import { HttpError } from "./http-error";
import { z } from "zod";

export async function publicPlayerContacts(osuId: number) {
  if (!process.env.DATABASE_URL) return null;
  const [row] = await db()
    .select({
      qq: contacts.qq,
      discordId: contacts.discordId,
      discordUsername: contacts.discordUsername,
    })
    .from(contacts)
    .where(eq(contacts.osuId, osuId));
  return row?.qq || row?.discordId ? row : null;
}

export async function savePlayerQq(osuId: number, value: string) {
  const qq = qqNumber.parse(value) || null;
  await db().insert(contacts).values({ osuId, qq }).onConflictDoUpdate({
    target: contacts.osuId,
    set: { qq },
  });
}

const clearState = { discordStateHash: null, discordStateExpiresAt: null };

export async function unlinkPlayerDiscord(osuId: number) {
  await db()
    .update(contacts)
    .set({
      discordId: null,
      discordUsername: null,
      ...clearState,
    })
    .where(eq(contacts.osuId, osuId));
}

export function discordLinkReady() {
  return Boolean(
    process.env.DISCORD_CLIENT_ID && process.env.DISCORD_CLIENT_SECRET,
  );
}

function discordConfig() {
  if (!discordLinkReady())
    throw new HttpError(503, "Discord linking is unavailable.");
  return {
    client_id: process.env.DISCORD_CLIENT_ID!,
    redirect_uri: appUrl() + "/auth/discord/callback",
  };
}

function stateHash(session: BrowserSessionContext, state: string) {
  return hashToken(session.tokenHash + ":" + state);
}

export async function startDiscordLink(session: BrowserSessionContext) {
  const config = discordConfig();
  const state = randomToken();
  const pending = {
    discordStateHash: stateHash(session, state),
    discordStateExpiresAt: new Date(Date.now() + 600_000),
  };
  await db()
    .insert(contacts)
    .values({ osuId: session.osuId, ...pending })
    .onConflictDoUpdate({ target: contacts.osuId, set: pending });
  const query = new URLSearchParams({
    ...config,
    response_type: "code",
    scope: "identify",
    state,
    prompt: "consent",
  });
  return "https://discord.com/oauth2/authorize?" + query;
}

async function discordIdentity(code: string) {
  const token = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      ...discordConfig(),
      client_secret: process.env.DISCORD_CLIENT_SECRET!,
      grant_type: "authorization_code",
      code,
    }),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!token.ok) throw new Error("Discord authorization failed.");
  const { access_token } = z
    .object({ access_token: z.string().min(1) })
    .parse(await token.json());
  const user = await fetch("https://discord.com/api/v10/users/@me", {
    headers: { Authorization: "Bearer " + access_token },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(10000),
  });
  if (!user.ok) throw new Error("Discord identity unavailable.");
  return z
    .object({
      id: z.string().regex(/^[1-9]\d{0,19}$/),
      username: z.string().min(1).max(32),
    })
    .parse(await user.json());
}

export async function finishDiscordLink(
  session: BrowserSessionContext,
  params: URLSearchParams,
) {
  const state = params.get("state");
  if (!validToken(state)) return "failed";
  const pending = () =>
    and(
      eq(contacts.osuId, session.osuId),
      eq(contacts.discordStateHash, stateHash(session, state)),
      gt(contacts.discordStateExpiresAt, new Date()),
    );
  const code = params.get("code");
  if (params.has("error") || !code || code.length > 4096) {
    const rows = await db()
      .update(contacts)
      .set(clearState)
      .where(pending())
      .returning({ id: contacts.osuId });
    return rows.length && params.get("error") === "access_denied"
      ? "cancelled"
      : "failed";
  }
  if (
    !(await db().select({ id: contacts.osuId }).from(contacts).where(pending()))
      .length
  )
    return "failed";
  const identity = await discordIdentity(code);
  try {
    // Recheck after provider I/O so an unlink or newer attempt wins.
    const rows = await db()
      .update(contacts)
      .set({
        discordId: identity.id,
        discordUsername: identity.username,
        ...clearState,
      })
      .where(pending())
      .returning({ id: contacts.osuId });
    return rows.length ? "linked" : "failed";
  } catch (error) {
    if ((error as { cause?: { code?: string } }).cause?.code !== "23505")
      throw error;
    await db().update(contacts).set(clearState).where(pending());
    return "taken";
  }
}
