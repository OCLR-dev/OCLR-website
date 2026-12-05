import { timingSafeEqual } from "node:crypto";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import { desktopSessions, desktopTokens } from "@/db/desktop-auth-schema";
import { requireBrowserSession } from "@/lib/auth/user";
import { assignedDesktopFixture } from "@/lib/desktop-referee";
import { apiError, HttpError, readJson, requireSameOrigin } from "@/lib/http";
import { localIrcProofs } from "@/lib/local-irc-proofs";
import { authorizeLocalIrcWrite } from "@/lib/referee-irc-browser-contract";
import { editionOperationState } from "@/lib/archive-guard";
import { assertRefereeAccess } from "@/lib/referee-workspace";

export async function POST(
  request: Request,
  context: { params: Promise<{ edition: string; fixtureId: string }> },
) {
  try {
    requireSameOrigin(request);
    const actor = await requireBrowserSession();
    const { edition, fixtureId } = await context.params;
    const parsed = authorizeLocalIrcWrite.request.safeParse(
      await readJson(request, authorizeLocalIrcWrite.maxBodyBytes),
    );
    if (!parsed.success) throw new HttpError(400, "Invalid pairing request.");
    const { sessionId, desktopNonce, clientNonce, desktopProof } = parsed.data;
    const denied = new HttpError(403, "Local pairing authorization denied.");
    const now = new Date();
    const rows = await db()
      .select({ hash: desktopTokens.hash, scopes: desktopSessions.scopes })
      .from(desktopTokens)
      .innerJoin(
        desktopSessions,
        eq(desktopSessions.id, desktopTokens.sessionId),
      )
      .where(
        and(
          eq(desktopSessions.id, sessionId),
          eq(desktopSessions.userId, actor.osuId),
          isNull(desktopSessions.revokedAt),
          gt(desktopSessions.expiresAt, now),
          gt(desktopSessions.refreshExpiresAt, now),
          eq(desktopTokens.kind, "access"),
          isNull(desktopTokens.consumedAt),
          gt(desktopTokens.expiresAt, now),
        ),
      );
    for (const row of rows) {
      if (!row.scopes.includes("referee:relay")) continue;
      const proofs = localIrcProofs(
        row.hash,
        sessionId,
        fixtureId,
        actor.osuId,
        desktopNonce,
        clientNonce,
      );
      if (
        !timingSafeEqual(
          Buffer.from(proofs.desktopProof, "hex"),
          Buffer.from(desktopProof, "hex"),
        )
      )
        continue;
      const fixture = await assignedDesktopFixture(actor, fixtureId);
      if (
        fixture.editionSlug !== edition ||
        fixture.status === "ended" ||
        fixture.status === "cancelled"
      )
        throw denied;
      await assertRefereeAccess(db(), actor, edition, fixtureId, true);
      const state = await editionOperationState(edition, db());
      if (!state?.configuration || state.hasArchive) throw denied;
      return Response.json(
        { browserProof: proofs.browserProof, finishProof: proofs.finishProof },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    throw denied;
  } catch (error) {
    return apiError(error);
  }
}
