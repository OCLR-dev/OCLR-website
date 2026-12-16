"use client";

import compact from "./compact-controls.module.css";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAppTranslations } from "@/i18n/shared";

// Keep this in sync with the compact table's min-width in the shared stylesheet.
const COMPACT_TABLE_MIN_WIDTH_REM = 75;

export type LeaderboardView = "cards" | "compact";

type LeaderboardViewControls = {
  view: LeaderboardView;
  /** A visitor choice; it overrides the responsive default from then on. */
  setView: (view: LeaderboardView) => void;
  /** Applies the default measured by the board until the visitor chooses. */
  setDefaultView: (view: LeaderboardView) => void;
};

const LeaderboardViewContext = createContext<LeaderboardViewControls | null>(
  null,
);

/**
 * Lets a page move the cards/compact switch into its own heading while the
 * board below keeps reading the same choice.
 */
export function LeaderboardViewProvider({ children }: { children: ReactNode }) {
  const [view, setViewState] = useState<LeaderboardView>("cards");
  const pinned = useRef(false);
  const setView = useCallback((next: LeaderboardView) => {
    pinned.current = true;
    setViewState(next);
  }, []);
  const setDefaultView = useCallback((next: LeaderboardView) => {
    if (pinned.current) return;
    setViewState(next);
  }, []);
  const controls = useMemo<LeaderboardViewControls>(
    () => ({ view, setView, setDefaultView }),
    [view, setView, setDefaultView],
  );
  return (
    <LeaderboardViewContext value={controls}>{children}</LeaderboardViewContext>
  );
}

export function LeaderboardViewControl({
  view,
  setView,
  className,
  highlightActive = false,
}: Pick<LeaderboardViewControls, "view" | "setView"> & {
  className?: string;
  highlightActive?: boolean;
}) {
  const tr = useAppTranslations();
  return (
    <div
      className={`event-pills ${compact.segments} ${className ?? ""}`}
      role="group"
      aria-label={tr("Display mode")}
    >
      {(["cards", "compact"] as const).map((mode) => (
        <button
          key={mode}
          type="button"
          className={highlightActive && view === mode ? undefined : "secondary"}
          aria-pressed={view === mode}
          onClick={() => setView(mode)}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            aria-hidden="true"
            focusable="false"
          >
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path
              d={mode === "cards" ? "M3 12h18" : "M3 9h18M3 15h18M9 3v18"}
            />
          </svg>
          {mode === "cards" ? tr("Rich Card") : tr("Compact table")}
        </button>
      ))}
    </div>
  );
}

/** Heading-level display switch; renders only inside a view provider. */
export function LeaderboardViewToggle({ className }: { className?: string }) {
  const controls = useContext(LeaderboardViewContext);
  if (!controls) return null;
  return (
    <LeaderboardViewControl
      view={controls.view}
      setView={controls.setView}
      className={className}
      highlightActive
    />
  );
}

export function useLeaderboardView() {
  const headingControls = useContext(LeaderboardViewContext);
  const [localView, setLocalView] = useState<LeaderboardView>("cards");
  const view = headingControls?.view ?? localView;
  const boardRef = useRef<HTMLDivElement>(null);

  function setView(next: LeaderboardView) {
    if (headingControls) headingControls.setView(next);
    else setLocalView(next);
  }

  // Pages with a provider follow the available width until the visitor chooses.
  const setDefaultView = headingControls?.setDefaultView;
  useLayoutEffect(() => {
    if (!setDefaultView) return;
    const board = boardRef.current;
    if (!board) return;
    const update = () => {
      const rootSize =
        Number.parseFloat(
          getComputedStyle(document.documentElement).fontSize,
        ) || 16;
      // Include the table wrapper's 1px border on each side.
      const required = COMPACT_TABLE_MIN_WIDTH_REM * rootSize + 2;
      setDefaultView(board.clientWidth >= required ? "compact" : "cards");
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(board);
    return () => observer.disconnect();
  }, [setDefaultView]);

  return {
    boardRef,
    hasHeadingControls: headingControls !== null,
    view,
    setView,
  };
}
