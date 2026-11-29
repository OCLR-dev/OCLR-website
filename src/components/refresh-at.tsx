"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

export function RefreshAt({ time }: { time: number }) {
  const router = useRouter();
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    const refreshAtBoundary = () => {
      const remaining = time - Date.now();
      if (remaining <= 0) router.refresh();
      else
        timeout = setTimeout(
          refreshAtBoundary,
          Math.min(remaining, 2_147_483_647),
        );
    };
    refreshAtBoundary();
    return () => clearTimeout(timeout);
  }, [time, router]);
  return null;
}
