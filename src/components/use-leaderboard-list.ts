import { useCallback, useEffect, useRef, useState } from "react";
import type { LeaderboardView } from "./leaderboard-view";

export type LeaderboardSort<Key extends string> = {
  key: Key;
  dir: "desc" | "asc";
};

const PAGE_SIZE = 50;

export function useLeaderboardList<Key extends string>(
  defaultSort: LeaderboardSort<Key>,
  total: number,
  reobserveOnView?: LeaderboardView,
) {
  const [sort, setSort] = useState<LeaderboardSort<Key> | null>(null);
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);
  const hasMore = visibleCount < total;
  const loadMore = useCallback(() => {
    setVisibleCount((count) => Math.min(count + PAGE_SIZE, total));
  }, [total]);

  useEffect(() => {
    if (!hasMore || typeof IntersectionObserver === "undefined") return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) loadMore();
      },
      { rootMargin: "0px 0px 800px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMore, loadMore, visibleCount, reobserveOnView]);

  function toggleSort(key: Key) {
    setVisibleCount(PAGE_SIZE);
    setSort((current) => {
      // The default column toggles directions and resumes its default direction
      // when selected from another column.
      if (key === defaultSort.key) {
        const effective = current ?? defaultSort;
        const dir =
          effective.key !== key
            ? defaultSort.dir
            : effective.dir === "desc"
              ? "asc"
              : "desc";
        return { key, dir };
      }
      if (current?.key !== key) return { key, dir: "desc" };
      if (current.dir === "desc") return { key, dir: "asc" };
      return null;
    });
  }

  return {
    activeSort: sort ?? defaultSort,
    visibleCount,
    hasMore,
    sentinelRef,
    loadMore,
    toggleSort,
  };
}
