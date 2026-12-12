"use client";

import Link from "next/link";
import { useLayoutEffect, useRef } from "react";
import { useAppTranslations } from "@/i18n/shared";

import styles from "./ranking-context.module.css";

/** Context tabs that match the tournament event bar on the public ranking page. */
export function RankingContext({
  current = "performance",
}: {
  current?: "performance" | "career" | "beatmap" | "team";
}) {
  const tr = useAppTranslations();
  const currentLabel =
    current === "team"
      ? tr("Teams")
      : current === "career"
        ? tr("Career")
        : current === "beatmap"
          ? tr("Beatmaps")
          : tr("Performance");
  const context = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const bar = context.current;
    const header = document.querySelector<HTMLElement>(".site-header");
    if (!bar || !header) return;
    const update = () => {
      const hidden =
        window.matchMedia("(max-width: 760px)").matches &&
        header.dataset.scrollHidden === "true";
      const headerHeight = hidden ? 0 : header.getBoundingClientRect().height;
      bar.style.setProperty("--tournament-header-height", `${headerHeight}px`);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(header);
    const visibility = new MutationObserver(update);
    visibility.observe(header, {
      attributes: true,
      attributeFilter: ["data-scroll-hidden"],
    });
    return () => {
      observer.disconnect();
      visibility.disconnect();
    };
  }, []);
  return (
    <div ref={context} className={`event-context ${styles.context}`}>
      <div className="event-identity">
        <Link href="/ranking" className="context-link">
          {tr("Ranking")}
        </Link>
        <span aria-hidden="true">/</span>
        <Link
          href={`/ranking/${current}`}
          className="context-link"
          aria-current="page"
        >
          {currentLabel}
        </Link>
      </div>
      <nav className={styles.tabs} aria-label={tr("Ranking")}>
        <Link
          href="/ranking/performance"
          aria-current={current === "performance" ? "page" : undefined}
        >
          {tr("Performance")}
        </Link>
        <Link
          href="/ranking/team"
          aria-current={current === "team" ? "page" : undefined}
        >
          {tr("Teams")}
        </Link>
        <Link
          href="/ranking/career"
          aria-current={current === "career" ? "page" : undefined}
        >
          {tr("Career")}
        </Link>
        <Link
          href="/ranking/beatmap"
          aria-current={current === "beatmap" ? "page" : undefined}
        >
          {tr("Beatmaps")}
        </Link>
      </nav>
    </div>
  );
}
