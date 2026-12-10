import { describe, expect, it, vi } from "vitest";
import { scheduleLiveChannel } from "../../src/lib/live-snapshot";
import { runRankingRefresh } from "../../src/lib/ranking-refresh";

describe("schedule and ranking automatic refresh", () => {
  it("formats edition-scoped schedule live channels", () => {
    expect(scheduleLiveChannel("s11")).toBe("schedule-public:s11");
  });

  it("refreshes leaderboard and dominance snapshots and revalidates when updated", async () => {
    const refreshLeaderboard = vi.fn(async () => ({
      status: "updated",
      created: true,
    }));
    const refreshDominance = vi.fn(async () => ({
      status: "current",
      created: false,
    }));
    const onUpdated = vi.fn();

    await runRankingRefresh({
      refreshLeaderboard,
      refreshDominance,
      onUpdated,
    });

    expect(refreshLeaderboard).toHaveBeenCalledTimes(1);
    expect(refreshDominance).toHaveBeenCalledTimes(1);
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });

  it("skips revalidation when all snapshots are already current", async () => {
    const refreshLeaderboard = vi.fn(async () => ({
      status: "current",
      created: false,
    }));
    const refreshDominance = vi.fn(async () => ({
      status: "current",
      created: false,
    }));
    const onUpdated = vi.fn();

    await runRankingRefresh({
      refreshLeaderboard,
      refreshDominance,
      onUpdated,
    });

    expect(onUpdated).not.toHaveBeenCalled();
  });

  it("coalesces overlapping triggers into a single follow-up pass", async () => {
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    const refreshLeaderboard = vi
      .fn()
      .mockImplementationOnce(async () => {
        await firstGate;
        return { status: "updated", created: true };
      })
      .mockResolvedValue({ status: "current", created: false });
    const refreshDominance = vi.fn(async () => ({
      status: "current",
      created: false,
    }));
    const onUpdated = vi.fn();

    const deps = {
      refreshLeaderboard,
      refreshDominance,
      onUpdated,
    };
    const first = runRankingRefresh(deps);
    const second = runRankingRefresh(deps);
    const third = runRankingRefresh(deps);
    expect(second).toBe(first);
    expect(third).toBe(first);

    releaseFirst();
    await first;

    expect(refreshLeaderboard).toHaveBeenCalledTimes(2);
    expect(refreshDominance).toHaveBeenCalledTimes(2);
    expect(onUpdated).toHaveBeenCalledTimes(1);
  });

  it("retries once when a worker reports superseded and never throws on errors", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const refreshLeaderboard = vi
      .fn()
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValueOnce({ status: "updated", created: true });
    const refreshDominance = vi
      .fn()
      .mockResolvedValueOnce({ status: "superseded", created: false })
      .mockResolvedValueOnce({ status: "updated", created: true });
    const onUpdated = vi.fn();

    await expect(
      runRankingRefresh({
        refreshLeaderboard,
        refreshDominance,
        onUpdated,
      }),
    ).resolves.toBeUndefined();

    expect(refreshLeaderboard).toHaveBeenCalledTimes(2);
    expect(refreshDominance).toHaveBeenCalledTimes(2);
    expect(onUpdated).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    errorSpy.mockRestore();
  });
});
