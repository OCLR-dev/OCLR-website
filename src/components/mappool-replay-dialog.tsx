"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { slotCategory } from "@/lib/mappool-model";
import styles from "./mappool-replay-player.module.css";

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
  const category = slotCategory(slot) ?? undefined;
  const replayerName = replayer?.trim() || null;
  useLayoutEffect(() => {
    const dialog = panel.current;
    if (dialog && !dialog.open) dialog.showModal();
    heading.current?.focus();
  }, []);

  return (
    <dialog
      ref={panel}
      id={id}
      className={styles.viewer}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-map`}
      onClose={onClose}
    >
      <header className={styles.header}>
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
              <p>{map}</p>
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
    </dialog>
  );
}
