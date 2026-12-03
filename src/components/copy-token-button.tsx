"use client";

import { useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";

export function CopyTokenButton({ value }: { value: string }) {
  const tr = useAppTranslations();
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    return () => clearTimeout(timer.current);
  }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-live="polite"
    >
      {copied ? tr("Copied") : tr("Copy token")}
    </button>
  );
}
