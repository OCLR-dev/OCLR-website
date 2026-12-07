"use client";

import { useEffect, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { isBroadcastPage } from "@/lib/public-navigation";
import styles from "./back-to-top.module.css";

export const BACK_TO_TOP_THRESHOLD = 240;

export function shouldShowBackToTop(scrollY: number): boolean {
  return Number.isFinite(scrollY) && scrollY >= BACK_TO_TOP_THRESHOLD;
}

export function scrollPageToTop(
  win: Pick<Window, "scrollTo" | "matchMedia"> | undefined = typeof window !==
  "undefined"
    ? window
    : undefined,
): void {
  if (!win) return;
  const reducedMotion = Boolean(
    win.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
  );
  win.scrollTo({
    top: 0,
    behavior: reducedMotion ? "auto" : "smooth",
  });
}

export function SiteBackToTop({
  path,
  query,
}: {
  path: string;
  query: Pick<URLSearchParams, "get"> | null;
}) {
  const tr = useAppTranslations();
  const broadcast = isBroadcastPage(path, query?.get("presenter") === "1");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (broadcast) return;
    const sync = () => setVisible(shouldShowBackToTop(window.scrollY));
    sync();
    window.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync, { passive: true });
    return () => {
      window.removeEventListener("scroll", sync);
      window.removeEventListener("resize", sync);
    };
  }, [broadcast, path]);

  if (broadcast) return null;

  const label = tr("Back to top");
  return (
    <button
      type="button"
      className={styles.backToTop}
      data-back-to-top={visible ? "visible" : "hidden"}
      aria-label={label}
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      title={label}
      onClick={() => scrollPageToTop()}
    >
      <svg
        viewBox="0 0 24 24"
        width="20"
        height="20"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={styles.icon}
        aria-hidden="true"
      >
        <path d="M5 5h14" />
        <path d="M12 19V8" />
        <path d="M7 13l5-5 5 5" />
      </svg>
      <span className={styles.tooltip} aria-hidden="true">
        {label}
      </span>
    </button>
  );
}
