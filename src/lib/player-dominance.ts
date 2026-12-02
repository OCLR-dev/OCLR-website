import { db, inReadOnlyDataScope, readOnlyData } from "@/db";
import { frontendTournaments } from "./frontend-data";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import { latestPopulatedDominanceSnapshot } from "./player-dominance-cache";
import { inReadChannel } from "./read-channel";
import { dominanceSnapshot } from "./player-dominance-snapshot";
import { supportsRankingReads } from "./player-leaderboard";
import { frontendResource } from "./frontend-resource";
import type { DominanceGraph } from "./player-dominance-model";

export * from "./player-dominance-model";

/** Saved reads, including stale snapshots. Developer/API reads never populate. */
export async function databasePlayerDominanceGraph(
  edition?: string,
): Promise<DominanceGraph> {
  const read = async (): Promise<DominanceGraph> => {
    const editions = (await frontendTournaments()).filter(
      (entry) => edition === undefined || entry.slug === edition,
    );
    if (edition !== undefined && !editions.length)
      throw new HttpError(404, "Tournament not found.");
    const pending = (): DominanceGraph => ({
      nodes: [],
      links: [],
      factions: [],
      unavailableEditions: editions.map((entry) => entry.slug),
    });
    if (!process.env.DATABASE_URL) return pending();
    return (
      (await latestPopulatedDominanceSnapshot(db(), edition ?? "")) ?? pending()
    );
  };
  return !process.env.DATABASE_URL ? read() : readOnlyData(read);
}

export async function playerDominanceGraph(
  edition?: string,
): Promise<DominanceGraph> {
  if (!remoteMode()) {
    const saved = await databasePlayerDominanceGraph(edition);
    if (
      saved.nodes.length ||
      !process.env.DATABASE_URL ||
      inReadChannel() ||
      inReadOnlyDataScope()
    )
      return saved;
    // Only the ordinary local page may warm a cold scope. Keep this outside the
    // read transaction so the worker can persist, then read its committed result.
    try {
      const { refreshPlayerDominance } =
        await import("./player-dominance-worker");
      await refreshPlayerDominance(true, true, {
        scope: edition ?? "",
        onlyIfEmpty: true,
      });
      return await databasePlayerDominanceGraph(edition);
    } catch {
      // A failed/busy calculation must not fail the page or create a retry loop.
      return saved;
    }
  }
  if (await supportsRankingReads(56))
    return dominanceSnapshot.parse(
      await frontendResource("playerDominanceGraph", { edition }),
    );
  // Older backends cannot provide snapshots. Never download/rebuild raw archives.
  const editions = (await frontendTournaments()).filter(
    (entry) => edition === undefined || entry.slug === edition,
  );
  if (edition !== undefined && !editions.length)
    throw new HttpError(404, "Tournament not found.");
  return {
    nodes: [],
    links: [],
    factions: [],
    unavailableEditions: editions.map((entry) => entry.slug),
  };
}
