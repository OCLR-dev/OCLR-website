"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  formatRefereeKeyRuleCopyText,
  type RefereeKeyRuleItem,
} from "@/lib/referee-key-rules-model";
import styles from "./referee-key-rules-widget.module.css";

export function RefereeKeyRulesWidget({
  roundName,
  items,
}: {
  roundName: string;
  items: readonly RefereeKeyRuleItem[];
}) {
  const tr = useAppTranslations();
  const baseId = useId();
  const panelId = `${baseId}-panel`;
  const titleId = `${baseId}-title`;
  const launcherRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [open, setOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      setOpen(false);
      launcherRef.current?.focus({ preventScroll: true });
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  function collapse() {
    setOpen(false);
    launcherRef.current?.focus({ preventScroll: true });
  }

  async function copyItem(item: RefereeKeyRuleItem) {
    const text = formatRefereeKeyRuleCopyText(item);
    setCopyFailed(false);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(item.id);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedId((current) => (current === item.id ? null : current));
      }, 1800);
    } catch {
      setCopyFailed(true);
    }
  }

  return (
    <div className={styles.dock}>
      {open && (
        <section
          id={panelId}
          className={styles.panel}
          role="region"
          aria-labelledby={titleId}
        >
          <header className={styles.header}>
            <div className={styles.headerTitleGroup}>
              <h2 id={titleId}>{tr("Key rules")}</h2>
              <span className={styles.roundTag} title={roundName}>
                {roundName}
              </span>
            </div>
            <button
              type="button"
              className={styles.collapseBtn}
              aria-label={tr("Collapse key rules")}
              title={tr("Collapse")}
              onClick={collapse}
            >
              ×
            </button>
          </header>
          <div className={styles.body}>
            {items.length > 0 ? (
              <ol className={styles.list}>
                {items.map((item, index) => {
                  const copied = copiedId === item.id;
                  return (
                    <li key={item.id} className={styles.item}>
                      <div className={styles.itemHead}>
                        <div className={styles.itemMeta}>
                          <span className={styles.itemIndex} aria-hidden="true">
                            {index + 1}
                          </span>
                          <span className={styles.itemTitle}>{item.title}</span>
                        </div>
                        <button
                          type="button"
                          className={styles.copyBtn}
                          data-copied={copied ? "true" : undefined}
                          aria-label={tr("Copy rule {title}", {
                            title: item.title,
                          })}
                          onClick={() => copyItem(item)}
                        >
                          {copied ? tr("Copied") : tr("Copy")}
                        </button>
                      </div>
                      <p className={styles.itemContent}>{item.content}</p>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className={styles.empty}>
                {tr(
                  "No key rules have been saved for this round yet. Authorized admins can configure them in Round management.",
                )}
              </p>
            )}
            {copyFailed && (
              <p className={styles.copyFallback} role="status">
                {tr("Clipboard unavailable. Select the text and copy manually.")}
              </p>
            )}
            <span className="sr-only" role="status">
              {copiedId ? tr("Copied") : ""}
            </span>
          </div>
        </section>
      )}
      <button
        ref={launcherRef}
        type="button"
        className={styles.launcher}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={() => setOpen((value) => !value)}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 20 20"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 3.5h10a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 15V5A1.5 1.5 0 0 1 5 3.5Z" />
          <path d="M6.75 7.25h6.5M6.75 10.25h6.5M6.75 13.25h4" />
        </svg>
        <span>{tr("Key rules")}</span>
        <span
          className={styles.countBadge}
          data-empty={items.length === 0 ? "true" : undefined}
        >
          {items.length}
        </span>
        <svg
          className={styles.chevron}
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M4 9.5 8 5.5l4 4" />
        </svg>
      </button>
    </div>
  );
}
