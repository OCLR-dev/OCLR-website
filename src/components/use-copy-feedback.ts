import { useEffect, useState } from "react";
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

export function useBeatmapIdCopyFeedback(beatmapId: number) {
  const [copied, setCopied] = useState(false);

  async function copyId() {
    try {
      await navigator.clipboard.writeText(String(beatmapId));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1100);
    } catch {
      // The ID pills only show feedback on success.
    }
  }

  return { copied, copyId };
}
