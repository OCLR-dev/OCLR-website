"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { seasonArtworkPair } from "@/lib/season-artwork";
import type { SeasonFilterOption } from "@/lib/season-filter";
import { SeasonArtworkBackdrop } from "./season-artwork-backdrop";
import styles from "./season-filter.module.css";

// Include the backdrop's 8px overscan on each side of the 170px × 80px card.
const cardArtworkBox = { width: 186, height: 96 };

export type SeasonCountUnit = "teams" | "players" | "maps";

export function SeasonFilter({
  options,
  totalCount,
  selected,
  basePath,
  countUnit,
  onSelect,
}: {
  options: SeasonFilterOption[];
  totalCount: number;
  selected: string | null;
  basePath: string;
  countUnit: SeasonCountUnit;
  /** Let a parent switch in place; return without navigating otherwise. */
  onSelect?: (
    event: MouseEvent<HTMLAnchorElement>,
    slug: string | null,
  ) => void;
}) {
  const tr = useAppTranslations();
  if (options.length < 2) return null;
  const countText = (count: number) =>
    countUnit === "players"
      ? tr("{count} players", { count })
      : countUnit === "maps"
        ? tr("{count} maps", { count })
        : tr("{count} teams", { count });
  const hrefFor = (slug: string | null) =>
    slug ? `${basePath}?season=${encodeURIComponent(slug)}` : basePath;
  return (
    <section className={styles.filter} aria-label={tr("Season")}>
      <ul
        className={styles.row}
        data-filtered={selected !== null || undefined}
        aria-label={tr("Season")}
      >
        <li>
          <Link
            className={styles.card}
            href={basePath}
            prefetch={false}
            aria-current={selected === null ? "page" : undefined}
            onClick={(event) => onSelect?.(event, null)}
          >
            <span className={styles.label}>{tr("All seasons")}</span>
            <span className={styles.meta}>{countText(totalCount)}</span>
          </Link>
        </li>
        {options.map((option) => {
          const artwork = seasonArtworkPair(option.appearance);
          const current = option.slug === selected;
          return (
            <li key={option.slug}>
              <Link
                className={styles.card}
                href={hrefFor(option.slug)}
                prefetch={false}
                aria-current={current ? "page" : undefined}
                onClick={(event) => onSelect?.(event, option.slug)}
              >
                {artwork && (
                  <SeasonArtworkBackdrop
                    artwork={artwork}
                    className={styles.art}
                    {...cardArtworkBox}
                  />
                )}
                <span className={styles.label}>{option.label}</span>
                <span className={styles.meta}>{countText(option.count)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
