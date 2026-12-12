import { useEffect, useRef, useState } from "react";
import { copyTextToClipboard } from "@/lib/clipboard";

export function useCopyFeedback({
  keepFailure = false,
  nativeOnly = false,
}: { keepFailure?: boolean; nativeOnly?: boolean } = {}) {
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );

  useEffect(() => {
    if (copyState === "idle" || (keepFailure && copyState === "failed")) return;
    const timer = window.setTimeout(() => setCopyState("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [copyState, keepFailure]);

  async function copyText(value: string) {
    try {
      if (nativeOnly) await navigator.clipboard.writeText(value);
      else await copyTextToClipboard(value);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  return { copyState, copyText };
}

export function useBeatmapIdClipboard(durationMs = 1100) {
  const [copied, setCopied] = useState<{ id: number } | null>(null);
  const latest = useRef(0);

  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(null), durationMs);
    return () => window.clearTimeout(timer);
  }, [copied, durationMs]);

  async function copyId(id: number) {
    const request = ++latest.current;
    try {
      await navigator.clipboard.writeText(String(id));
      // A fresh object restarts the timer when the same ID is copied twice.
      if (request === latest.current) setCopied({ id });
    } catch {
      // The ID pills only show feedback on success.
    }
  }

  return { copiedId: copied?.id ?? null, copyId };
}

export function useBeatmapIdCopyFeedback(beatmapId: number) {
  const { copiedId, copyId } = useBeatmapIdClipboard();
  return { copied: copiedId === beatmapId, copyId: () => copyId(beatmapId) };
}
