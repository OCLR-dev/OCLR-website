"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect, useRef } from "react";
import { useSnapshotUpdates } from "./use-poll";

const POLL_MS = 30_000;
const VISIBILITY_REFRESH_MS = 15_000;

/**
 * Subscribe to live schedule snapshot notifications (and fallback polling) so
 * published scores, bans, staff assignments, and links update automatically
 * without resetting local filter/tab state.
 */
export function ScheduleLiveRefresh({ edition }: { edition: string }) {
  const router = useRouter();
  const baselineRef = useRef<string | null>(null);
  const hiddenAtRef = useRef<number | null>(null);

  useEffect(() => {
    baselineRef.current = null;
  }, [edition]);

  useSnapshotUpdates<unknown>(
    `/api/tournaments/${encodeURIComponent(edition)}/matches`,
    (update) => {
      if (update.type !== "snapshot" || update.value === null) return;
      const fingerprint = JSON.stringify(update.value);
      if (baselineRef.current === null) {
        baselineRef.current = fingerprint;
        return;
      }
      if (fingerprint !== baselineRef.current) {
        baselineRef.current = fingerprint;
        startTransition(() => {
          router.refresh();
        });
      }
    },
    { pollMs: POLL_MS },
  );

  useEffect(() => {
    function onVisibilityChange() {
      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
        return;
      }
      const hiddenAt = hiddenAtRef.current;
      hiddenAtRef.current = null;
      if (hiddenAt !== null && Date.now() - hiddenAt >= VISIBILITY_REFRESH_MS) {
        startTransition(() => {
          router.refresh();
        });
      }
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [router]);

  return null;
}
