"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type FocusEvent as ReactFocusEvent,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import { Avatar } from "./avatar";
import styles from "./player-hover-card.module.css";

const HOVER_CLOSE_DELAY = 160;

/**
 * One roster avatar that previews the player and links to their profile.
 * Hover opens for a mouse, a tap opens for touch, and keyboard focus opens too.
 */
export function PlayerHoverCard({
  osuId,
  username,
  avatarUrl,
  captain,
  vice,
  tier,
}: {
  osuId: number;
  username: string;
  avatarUrl?: string;
  captain?: boolean;
  vice?: boolean;
  tier?: number | null;
}) {
  const tr = useAppTranslations();
  const roleLabel = captain
    ? tr("Captain")
    : vice
      ? tr("Vice Captain")
      : tier
        ? `T${tier}`
        : null;
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const closeTimer = useRef<number | null>(null);
  const label = roleLabel ? `${username} · ${roleLabel}` : username;

  const cancelClose = useCallback(() => {
    if (closeTimer.current === null) return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }, []);

  const position = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;
    const anchor = trigger.getBoundingClientRect();
    const rect = panel.getBoundingClientRect();
    const margin = 8;
    const gap = 8;
    const left = Math.min(
      Math.max(margin, anchor.left + anchor.width / 2 - rect.width / 2),
      window.innerWidth - rect.width - margin,
    );
    const below = anchor.bottom + gap;
    const above = anchor.top - rect.height - gap;
    // Prefer the space above the roster avatar, matching the preview card.
    const top = above >= margin ? above : below;
    panel.style.left = `${left}px`;
    panel.style.top = `${Math.max(margin, top)}px`;
  }, []);

  const show = useCallback(() => {
    cancelClose();
    const panel = panelRef.current;
    if (!panel || panel.matches(":popover-open")) return;
    panel.showPopover();
    position();
  }, [cancelClose, position]);

  const hide = useCallback(() => {
    cancelClose();
    const panel = panelRef.current;
    if (panel?.matches(":popover-open")) panel.hidePopover();
  }, [cancelClose]);

  const scheduleClose = useCallback(() => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      hide();
    }, HOVER_CLOSE_DELAY);
  }, [cancelClose, hide]);

  useEffect(() => () => cancelClose(), [cancelClose]);

  useEffect(() => {
    if (!open) return;
    const update = () => position();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
    };
  }, [open, position]);

  function handlePointerEnter(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse") show();
  }

  function handlePointerLeave(event: ReactPointerEvent<HTMLElement>) {
    if (event.pointerType === "mouse") scheduleClose();
  }

  function handleTriggerBlur(event: ReactFocusEvent<HTMLButtonElement>) {
    if (panelRef.current?.contains(event.relatedTarget as Node | null)) return;
    hide();
  }

  function handlePanelBlur(event: ReactFocusEvent<HTMLSpanElement>) {
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    hide();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label={`${label} · ${tr("Player profile")}`}
        aria-expanded={open}
        aria-controls={id}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        onFocus={show}
        onBlur={handleTriggerBlur}
        onClick={(event) => {
          // The compact roster sits inside the team link; never navigate there.
          event.preventDefault();
          event.stopPropagation();
          show();
        }}
      >
        <Avatar
          osuId={osuId}
          username={username}
          avatarUrl={avatarUrl}
        />
      </button>
      <span
        ref={panelRef}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={tr("Player profile")}
        className={styles.panel}
        onToggle={(event) => setOpen(event.currentTarget.matches(":popover-open"))}
        onPointerEnter={cancelClose}
        onPointerLeave={handlePointerLeave}
        onBlur={handlePanelBlur}
      >
        <Link
          prefetch={false}
          href={`/players/${osuId}`}
          className={styles.card}
        >
          <span className={styles.avatarFrame}>
            <Avatar
              osuId={osuId}
              username={username}
              avatarUrl={avatarUrl}
            />
          </span>
          <span className={styles.name}>{username}</span>
          {roleLabel && <span className={styles.role}>{roleLabel}</span>}
        </Link>
      </span>
    </>
  );
}
