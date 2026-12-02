import { db, readOnlyData } from "@/db";
import { frontendTournaments } from "./frontend-data";
import { remoteMode } from "./data-source";
import { HttpError } from "./http-error";
import {
  dominanceSource,
  matchingDominanceSnapshot,
} from "./player-dominance-cache";
import { dominanceSnapshot } from "./player-dominance-snapshot";
import { supportsRankingReads } from "./player-leaderboard";
import { frontendResource } from "./frontend-resource";
import type { DominanceGraph } from "./player-dominance-model";

export * from "./player-dominance-model";

/** Read saved public graphs only. A cold/invalid cache never starts projection. */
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
    const source = await dominanceSource(db());
    if (!source) return pending();
    const saved = await matchingDominanceSnapshot(db(), source, edition ?? "");
    if (!saved) return pending();
    const parsed = dominanceSnapshot.safeParse(saved.result);
    return parsed.success ? parsed.data : pending();
  };
  return !process.env.DATABASE_URL ? read() : readOnlyData(read);
}

export async function playerDominanceGraph(
  edition?: string,
): Promise<DominanceGraph> {
  if (!remoteMode()) return databasePlayerDominanceGraph(edition);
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
