"use client";

import { useMemo, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { WikiGalleryFigure } from "@/lib/wiki-articles";
import { countLiruCards, LiruGalleryPanel } from "./liru-card-display";
import { WikiGalleryPreview } from "./wiki-gallery-preview";
import cardStyles from "./liru-card-display.module.css";
import styles from "./liru-gallery-catalog.module.css";

type RarityFilter = "ALL" | WikiGalleryFigure["rarity"];
const PAGE_SIZE = 18;
const RARITY_FILTERS: readonly RarityFilter[] = ["ALL", "UR", "SSR", "SR", "R"];

export function LiruGalleryCatalog({
  figures,
  id = "liru-card-catalog",
}: {
  figures: WikiGalleryFigure[];
  id?: string;
}) {
  const tr = useAppTranslations();
  const [rarity, setRarity] = useState<RarityFilter>("ALL");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [previewKey, setPreviewKey] = useState<string | null>(null);

  const counts = useMemo(() => countLiruCards(figures), [figures]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return figures.filter((figure) => {
      if (rarity !== "ALL" && figure.rarity !== rarity) return false;
      if (needle) {
        const text =
          `${figure.caption} ${figure.alt} ${figure.rarity}`.toLowerCase();
        if (!text.includes(needle)) return false;
      }
      return true;
    });
  }, [figures, rarity, query]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = filtered.slice(
    safePage * PAGE_SIZE,
    (safePage + 1) * PAGE_SIZE,
  );
  const hasFilters = rarity !== "ALL" || query.trim().length > 0;

  function applyRarity(next: RarityFilter) {
    setRarity(next);
    setPage(0);
    setPreviewKey(null);
  }

  function applyQuery(next: string) {
    setQuery(next);
    setPage(0);
    setPreviewKey(null);
  }

  function changePage(nextPage: number) {
    setPreviewKey(null);
    setPage(nextPage);
  }

  return (
    <LiruGalleryPanel
      id={id}
      headingId="liru-card-catalog-title"
      title={tr("Full card catalog")}
      headerContent={
        <span className={styles.countMeta}>
          {tr("Showing {shown} of {total} cards", {
            shown: filtered.length,
            total: figures.length,
          })}
        </span>
      }
    >
      <div className={styles.toolbar}>
        <div
          className={styles.filters}
          role="group"
          aria-label={tr("Filter catalog by rarity")}
        >
          {RARITY_FILTERS.map((key) => {
            const count = key === "ALL" ? figures.length : counts[key];
            const label = key === "ALL" ? tr("All") : key;
            return (
              <button
                key={key}
                type="button"
                className={styles.filterBtn}
                aria-pressed={rarity === key}
                onClick={() => applyRarity(key)}
              >
                <span>{label}</span>
                <span>({count})</span>
              </button>
            );
          })}
        </div>
        <div className={styles.searchWrap}>
          <input
            type="search"
            className={styles.searchInput}
            aria-label={tr("Search Liru cards")}
            placeholder={tr("Search outfits by name or theme…")}
            value={query}
            onChange={(event) => applyQuery(event.target.value)}
          />
          {hasFilters && (
            <button
              type="button"
              className={styles.filterBtn}
              onClick={() => {
                setRarity("ALL");
                setQuery("");
                setPage(0);
                setPreviewKey(null);
              }}
            >
              {tr("Clear filters")}
            </button>
          )}
        </div>
      </div>

      {visible.length > 0 ? (
        <ul className={cardStyles.cards} role="list">
          {visible.map((figure) => {
            const key = `${figure.src}:${figure.rarity}`;
            return (
              <li
                className={cardStyles.card}
                key={key}
                data-rarity={figure.rarity}
              >
                <div className={cardStyles.surface}>
                  <WikiGalleryPreview
                    figure={figure}
                    open={previewKey === key}
                    onOpenChange={(open) => setPreviewKey(open ? key : null)}
                  />
                </div>
                <div className={cardStyles.caption}>
                  <span className={cardStyles.name} aria-hidden="true">
                    {figure.caption}
                  </span>
                  <span className={styles.rarityTag} aria-hidden="true">
                    {figure.rarity}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className={styles.empty}>
          {tr("No Liru cards match the current search or rarity filter.")}
        </p>
      )}

      {pages > 1 && (
        <div className={cardStyles.pagination}>
          <button
            type="button"
            className="secondary"
            disabled={safePage === 0}
            onClick={() => changePage(safePage - 1)}
          >
            {tr("← Previous")}
          </button>
          <span role="status">
            {tr("Page {page} of {pages}", { page: safePage + 1, pages })}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={safePage === pages - 1}
            onClick={() => changePage(safePage + 1)}
          >
            {tr("Next →")}
          </button>
        </div>
      )}
    </LiruGalleryPanel>
  );
}
