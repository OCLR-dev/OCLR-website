"use client";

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
import { autoPreviewMod, slotCategory } from "@/lib/mappool-model";
import styles from "./mappool-replay-player.module.css";

type ReplayHudHandlers = {
  onWake: () => void;
  onLeave: () => void;
  onHeaderHover: (hovered: boolean) => void;
};

type ReplayDialogContextValue = {
  getContainer: () => HTMLDialogElement | null;
  blurHeading: () => void;
  setHudIdle: (idle: boolean) => void;
  registerHudHandlers: (handlers: ReplayHudHandlers | null) => void;
};

const ReplayDialogContext = createContext<ReplayDialogContextValue | null>(null);

export function useReplayDialogContext() {
  return useContext(ReplayDialogContext);
}

export function formatReplayMapLabel(
  title: string,
  difficulty?: string | null,
) {
  return [title.trim(), difficulty?.trim() ?? ""].filter(Boolean).join(" · ");
}

export function MappoolReplayDialog({
  id,
  slot,
  map,
  replayer,
  autoPreview = false,
  headerActions,
  onClose,
  children,
}: {
  id: string;
  slot: string;
  map: string;
  replayer?: string | null;
  autoPreview?: boolean;
  headerActions?: ReactNode;
  onClose: () => void;
  children: ReactNode;
}) {
  const tr = useAppTranslations();
  const panel = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const hudHandlers = useRef<ReplayHudHandlers | null>(null);
  const [hudIdle, setHudIdle] = useState(false);
  const category = slotCategory(slot) ?? undefined;
  const fixedMod = autoPreview ? autoPreviewMod(slot) : null;
  const replayerName = replayer?.trim() || null;
  const cleanMap = map.trim().replace(/\s*·\s*$/, "");

  useLayoutEffect(() => {
    const dialog = panel.current;
    if (dialog && !dialog.open) dialog.showModal();
    heading.current?.focus();
  }, []);

  const getContainer = useCallback(() => panel.current, []);
  const blurHeading = useCallback(() => {
    if (document.activeElement === heading.current) heading.current?.blur();
  }, []);
  const registerHudHandlers = useCallback(
    (handlers: ReplayHudHandlers | null) => {
      hudHandlers.current = handlers;
    },
    [],
  );
  const contextValue = useMemo<ReplayDialogContextValue>(
    () => ({ getContainer, blurHeading, setHudIdle, registerHudHandlers }),
    [getContainer, blurHeading, registerHudHandlers],
  );

  return (
    <dialog
      ref={panel}
      id={id}
      className={styles.viewer}
      data-hud-idle={hudIdle ? "true" : undefined}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-map`}
      onPointerMove={() => {
        if (hudHandlers.current) hudHandlers.current.onWake();
        else setHudIdle(false);
      }}
      onPointerLeave={() => {
        hudHandlers.current?.onLeave();
      }}
      onClose={onClose}
    >
      <ReplayDialogContext.Provider value={contextValue}>
        <header
          className={styles.header}
          onPointerEnter={() => {
            if (hudHandlers.current) hudHandlers.current.onHeaderHover(true);
            else setHudIdle(false);
          }}
          onPointerLeave={() => {
            hudHandlers.current?.onHeaderHover(false);
          }}
          onClick={(event) => event.stopPropagation()}
        >
          <div className={styles.brand}>
            <span
              className={styles.slotBadge}
              data-category={category}
              aria-hidden="true"
            >
              {slot}
            </span>
            <div className={styles.heading}>
              <h3 ref={heading} tabIndex={-1} id={`${id}-title`}>
                {autoPreview
                  ? tr("Auto preview · {slot}", { slot })
                  : tr("Replay player for {value0}", { value0: slot })}
              </h3>
              <div id={`${id}-map`} className={styles.metaRow}>
                <p>{cleanMap}</p>
                {fixedMod && fixedMod !== "NM" && (
                  <span
                    className={styles.modChip}
                    data-mod={fixedMod}
                    aria-hidden="true"
                  >
                    {fixedMod === "DT" ? "DT 1.5×" : fixedMod}
                  </span>
                )}
                {replayerName && (
                  <span className={styles.replayer}>
                    <span className={styles.replayerLabel}>
                      {tr("Replayer")}
                    </span>
                    <strong className={styles.replayerName}>
                      {replayerName}
                    </strong>
                  </span>
                )}
              </div>
            </div>
          </div>
          <div className={styles.headerRight}>
            {headerActions}
            <button
              type="button"
              className={`secondary ${styles.closeBtn}`}
              aria-label={tr("Close player")}
              title={tr("Close player")}
              onClick={() => panel.current?.close()}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </header>
        <div className={styles.body}>{children}</div>
      </ReplayDialogContext.Provider>
    </dialog>
  );
}
