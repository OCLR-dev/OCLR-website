import { and, eq, gt, sql } from "drizzle-orm";
import type { db } from "@/db";
import { ratingRefreshCooldowns } from "@/db/schema";
import { remoteRetrySeconds } from "./remote-retry";

type Provider = typeof ratingRefreshCooldowns.$inferSelect.provider;

export async function ratingRefreshCooldown(
  database: Pick<ReturnType<typeof db>, "select">,
  provider: Provider,
  now = new Date(),
) {
  const [cooldown] = await database
    .select({ resumeAt: ratingRefreshCooldowns.resumeAt })
    .from(ratingRefreshCooldowns)
    .where(
      and(
        eq(ratingRefreshCooldowns.provider, provider),
        gt(ratingRefreshCooldowns.resumeAt, now),
      ),
    );
  return cooldown?.resumeAt ?? null;
}

export async function pauseRatingRefresh(
  database: Pick<ReturnType<typeof db>, "insert">,
  provider: Provider,
  {
    reason,
    retryAfter,
  }: { reason: "rate-limited" | "unavailable"; retryAfter?: string | null },
  now = new Date(),
) {
  const seconds =
    reason === "rate-limited"
      ? remoteRetrySeconds(retryAfter?.trim() ?? null, now.getTime(), 3600)
      : 15 * 60;
  const resumeAt = new Date(Math.min(now.getTime() + seconds * 1000, 8.64e15));
  const [saved] = await database
    .insert(ratingRefreshCooldowns)
    .values({ provider, resumeAt })
    .onConflictDoUpdate({
      target: ratingRefreshCooldowns.provider,
      set: {
        resumeAt: sql`greatest(${ratingRefreshCooldowns.resumeAt}, ${resumeAt.toISOString()}::timestamptz)`,
      },
    })
    .returning({ resumeAt: ratingRefreshCooldowns.resumeAt });
  return saved.resumeAt;
}
