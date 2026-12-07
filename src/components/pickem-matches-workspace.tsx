"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import type { PickemFixture, PickemNamedPage } from "@/lib/pickem-types";
import { PickemMatchCard } from "./pickem-match-card";
import { PickemNamedPredictionsPanel } from "./pickem-named-predictions";
import styles from "./pickem.module.css";

const narrowMediaQuery = "(max-width: 56rem)";

function subscribeNarrow(callback: () => void) {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mql = window.matchMedia(narrowMediaQuery);
  mql.addEventListener("change", callback);
  return () => mql.removeEventListener("change", callback);
}

function getNarrowSnapshot() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(narrowMediaQuery).matches;
}

export function PickemMatchesWorkspace({
  slug,
  mainAriaLabel,
  toolbar,
  emptyMessage,
  groups,
  userId,
  signedIn,
  serverNow,
  sidebarDefault,
}: {
  slug: string;
  mainAriaLabel: string;
  toolbar?: ReactNode;
  emptyMessage?: string;
  groups: {
    title: string;
    cards: { card: PickemFixture; matchHref: string }[];
  }[];
  userId: number | null;
  signedIn: boolean;
  serverNow: string;
  sidebarDefault: ReactNode;
}) {
  const inspectorId = useId();
  const [selectedWindowId, setSelectedWindowId] = useState<string | null>(null);
  const [pulsedWindowId, setPulsedWindowId] = useState<string | null>(null);
  const isNarrow = useSyncExternalStore(
    subscribeNarrow,
    getNarrowSnapshot,
    () => false,
  );
  const [cache] = useState<Map<string, PickemNamedPage>>(() => new Map());
  const triggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const pulseTimerRef = useRef<number | null>(null);

  const selectedCard = useMemo(() => {
    if (!selectedWindowId) return null;
    for (const group of groups) {
      const found = group.cards.find(
        (entry) =>
          entry.card.windowId === selectedWindowId &&
          Boolean(entry.card.distribution),
      );
      if (found) return found.card;
    }
    return null;
  }, [groups, selectedWindowId]);

  const closeInspector = useCallback(() => {
    const returnToId = selectedCard?.windowId ?? null;
    setSelectedWindowId(null);
    if (returnToId) {
      requestAnimationFrame(() => {
        triggerRefs.current.get(returnToId)?.focus({ preventScroll: true });
      });
    }
  }, [selectedCard]);

  const jumpToSelectedCard = useCallback(() => {
    if (!selectedCard) return;
    const node = cardRefs.current.get(selectedCard.windowId);
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setPulsedWindowId(selectedCard.windowId);
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsedWindowId(null);
    }, 750);
  }, [selectedCard]);

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedCard) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      closeInspector();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedCard, closeInspector]);

  useEffect(() => {
    if (!selectedCard || !isNarrow) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [selectedCard, isNarrow]);

  const showDesktopInspector = Boolean(selectedCard && !isNarrow);
  const showMobileSheet = Boolean(selectedCard && isNarrow);

  return (
    <div className={styles.layout}>
      <section className={styles.mainColumn} aria-label={mainAriaLabel}>
        {toolbar}
        {emptyMessage && <p className={styles.emptyPanel}>{emptyMessage}</p>}
        {groups.map((group) =>
          group.cards.length ? (
            <section className={styles.group} key={group.title}>
              <div className={styles.groupHeading}>
                <h2>{group.title}</h2>
                <span className={styles.groupCount}>{group.cards.length}</span>
              </div>
              <div className={styles.cards}>
                {group.cards.map(({ card, matchHref }) => {
                  const inspecting = selectedCard?.windowId === card.windowId;
                  return (
                    <PickemMatchCard
                      key={card.windowId}
                      card={card}
                      slug={slug}
                      matchHref={matchHref}
                      signedIn={signedIn}
                      userId={userId}
                      serverNow={serverNow}
                      inspecting={inspecting}
                      pulsing={pulsedWindowId === card.windowId}
                      inspectPanelId={inspectorId}
                      cardRef={(node) => {
                        if (node) cardRefs.current.set(card.windowId, node);
                        else cardRefs.current.delete(card.windowId);
                      }}
                      inspectButtonRef={(node) => {
                        if (node) triggerRefs.current.set(card.windowId, node);
                        else triggerRefs.current.delete(card.windowId);
                      }}
                      onInspectNamed={() =>
                        setSelectedWindowId((current) =>
                          current === card.windowId ? null : card.windowId,
                        )
                      }
                    />
                  );
                })}
              </div>
            </section>
          ) : null,
        )}
      </section>

      <aside className={styles.sidebar}>
        {showDesktopInspector && selectedCard ? (
          <PickemNamedPredictionsPanel
            key={selectedCard.windowId}
            slug={slug}
            card={selectedCard}
            mode="sidebar"
            panelId={inspectorId}
            cache={cache}
            onClose={closeInspector}
            onJumpToCard={jumpToSelectedCard}
          />
        ) : (
          sidebarDefault
        )}
      </aside>

      {showMobileSheet && selectedCard && (
        <div
          className={styles.sheetBackdrop}
          onClick={(event) => {
            if (event.target === event.currentTarget) closeInspector();
          }}
        >
          <div
            className={styles.bottomSheet}
            role="dialog"
            aria-modal="true"
            aria-label={selectedCard.label}
          >
            <div className={styles.sheetHandle} aria-hidden="true" />
            <PickemNamedPredictionsPanel
              key={selectedCard.windowId}
              slug={slug}
              card={selectedCard}
              mode="sheet"
              panelId={inspectorId}
              cache={cache}
              onClose={closeInspector}
            />
          </div>
        </div>
      )}
    </div>
  );
}
