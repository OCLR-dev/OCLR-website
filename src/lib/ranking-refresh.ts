import { remoteMode } from "./data-source";
import { inReadChannel } from "./read-channel";

type RefreshResult = { status: string; created?: boolean };
type RankingRefreshDeps = {
  refreshLeaderboard: () => Promise<RefreshResult>;
  refreshDominance: () => Promise<RefreshResult>;
  onUpdated?: () => void;
};

type RefreshState = {
  active: Promise<void> | null;
  dirty: boolean;
};

const MAX_PASSES = 3;

const globalState = globalThis as typeof globalThis & {
  oclrRankingRefresh?: RefreshState;
};

function state(): RefreshState {
  return (globalState.oclrRankingRefresh ??= { active: null, dirty: false });
}

async function defaultDeps(onUpdated?: () => void): Promise<RankingRefreshDeps> {
  const [{ refreshPlayerLeaderboard }, { refreshPlayerDominance }] =
    await Promise.all([
      import("./player-leaderboard-worker"),
      import("./player-dominance-worker"),
    ]);
  return {
    refreshLeaderboard: () => refreshPlayerLeaderboard(true),
    refreshDominance: () => refreshPlayerDominance(true),
    onUpdated,
  };
}

/**
 * Coalesced background refresh for Performance, Career, Beatmap, and Dominance
 * ranking snapshots. Uses the workers' PostgreSQL advisory locks and never
 * throws back into the caller.
 */
export function runRankingRefresh(
  options?: RankingRefreshDeps | { onUpdated?: () => void },
): Promise<void> {
  const hasCustomRunners =
    options !== undefined &&
    "refreshLeaderboard" in options &&
    "refreshDominance" in options;
  if (
    !hasCustomRunners &&
    (remoteMode() || !process.env.DATABASE_URL || inReadChannel())
  ) {
    return Promise.resolve();
  }
  const current = state();
  if (current.active) {
    current.dirty = true;
    return current.active;
  }
  const work = (async () => {
    try {
      const runner = hasCustomRunners
        ? options
        : await defaultDeps(options?.onUpdated);
      for (let pass = 0; pass < MAX_PASSES; pass++) {
        current.dirty = false;
        let updated = false;
        let needsRetry = false;
        try {
          const leaderboard = await runner.refreshLeaderboard();
          if (leaderboard.created) updated = true;
          if (leaderboard.status === "superseded") needsRetry = true;
        } catch {
          console.error("Background ranking leaderboard refresh failed.");
        }
        try {
          const dominance = await runner.refreshDominance();
          if (dominance.created) updated = true;
          if (dominance.status === "superseded") needsRetry = true;
        } catch {
          console.error("Background ranking dominance refresh failed.");
        }
        if (updated) runner.onUpdated?.();
        if (!current.dirty && !needsRetry) break;
      }
    } finally {
      current.active = null;
      current.dirty = false;
    }
  })();
  current.active = work;
  return work;
}

/**
 * Queue a non-blocking ranking refresh after a committed public data change or
 * when a local ranking page observes a pending snapshot.
 */
export function scheduleRankingRefresh(
  schedule: (task: () => void | Promise<void>) => void,
  onUpdated?: () => void,
) {
  if (
    remoteMode() ||
    !process.env.DATABASE_URL ||
    inReadChannel() ||
    process.env.VITEST
  )
    return;
  try {
    schedule(() => runRankingRefresh({ onUpdated }));
  } catch {
    queueMicrotask(() => {
      void runRankingRefresh({ onUpdated });
    });
  }
}
