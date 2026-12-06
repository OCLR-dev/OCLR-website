"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import styles from "./player-contacts.module.css";

export function ContactCopyButton({
  kind,
  value,
  icon,
  compactFeedback = false,
}: {
  kind: "qq" | "discord";
  value: string;
  icon?: ReactNode;
  compactFeedback?: boolean;
}) {
  const tr = useAppTranslations();
  const [feedback, setFeedback] = useState<{
    status: "copied" | "failed";
  } | null>(null);
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => setFeedback(null), 2400);
    return () => window.clearTimeout(timer);
  }, [feedback]);
  const isQq = kind === "qq";
  const displayValue = isQq ? value : `@${value}`;
  const copyLabel = isQq ? tr("Copy QQ number") : tr("Copy Discord username");
  const copyFailed = feedback?.status === "failed";
  const errorLabel = isQq
    ? tr("Could not copy the QQ number.")
    : tr("Could not copy the username.");
  const feedbackLabel = copyFailed
    ? errorLabel
    : feedback
      ? tr("Copied")
      : "";

  async function copyValue() {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback({ status: "copied" });
    } catch {
      setFeedback({ status: "failed" });
    }
  }
  return (
    <>
      <button
        type="button"
        className={styles.control}
        title={copyFailed ? errorLabel : copyLabel}
        aria-label={`${copyLabel} · ${displayValue}`}
        onClick={copyValue}
      >
        {icon}
        <span>{displayValue}</span>
        <svg
          className={`${styles.copyFeedback} ${compactFeedback ? styles.compactFeedback : ""}`}
          data-visible={Boolean(feedback)}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          {copyFailed ? (
            <>
              <circle cx="12" cy="12" r="9" />
              <path d="M12 8v4m0 4h.01" />
            </>
          ) : (
            <>
              <rect x="9" y="9" width="12" height="12" rx="2.5" />
              <path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1" />
            </>
          )}
        </svg>
      </button>
      <span role="status" className="sr-only">
        {feedbackLabel}
      </span>
    </>
  );
}
