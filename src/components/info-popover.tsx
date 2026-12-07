"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { InfoTrigger } from "./profile-info";

// A short grace period lets the pointer cross the gap between the trigger and
// the note without the note closing underneath it.
const HOVER_CLOSE_DELAY = 160;

/** Shared explanation: hover to preview, click/tap or keyboard to keep open. */
export function InfoPopover({
  label,
  trigger,
  triggerClassName,
  panelClassName,
  children,
}: {
  label: string;
  trigger?: ReactNode;
  triggerClassName?: string;
  panelClassName?: string;
  children: ReactNode;
}) {
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // Whether the pointer opened the current note. Click/keyboard notes stay open
  // when the pointer moves away; hover notes close again like the old tooltip.
  const hoverOpened = useRef(false);
  const closeTimer = useRef<number | null>(null);

  const cancelPendingClose = useCallback(() => {
    if (closeTimer.current === null) return;
    window.clearTimeout(closeTimer.current);
    closeTimer.current = null;
  }, []);

  const handlePointerEnter = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Touch taps must keep toggling on click; only a hovering mouse opens the
    // note by itself.
    if (event.pointerType !== "mouse") return;
    cancelPendingClose();
    const note = panel.current;
    if (!note || note.matches(":popover-open")) return;
    hoverOpened.current = true;
    note.showPopover();
  };

  const handlePointerLeave = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || !hoverOpened.current) return;
    cancelPendingClose();
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      const note = panel.current;
      if (!note || !note.matches(":popover-open")) return;
      // Keyboard focus inside the note keeps it open while the pointer leaves.
      if (note.contains(document.activeElement)) return;
      hoverOpened.current = false;
      note.hidePopover();
    }, HOVER_CLOSE_DELAY);
  };

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
  }, []);

  useLayoutEffect(() => {
    const button = triggerRef.current;
    const note = panel.current;
    if (!open || !button || !note) return;
    const header = document.querySelector("header.site-header");
    const viewport = window.visualViewport;

    const update = () => {
      const inset = 12;
      const gap = 8;
      const left = (viewport?.offsetLeft ?? 0) + inset;
      const viewportTop = viewport?.offsetTop ?? 0;
      const top =
        Math.max(viewportTop, header?.getBoundingClientRect().bottom ?? 0) +
        inset;
      const right =
        left +
        (viewport?.width ?? document.documentElement.clientWidth) -
        2 * inset;
      const bottom =
        viewportTop + (viewport?.height ?? window.innerHeight) - inset;
      const anchor = button.getBoundingClientRect();

      note.style.setProperty(
        "--bws-note-width",
        `${Math.max(0, right - left)}px`,
      );
      const width = note.offsetWidth;
      const height = note.scrollHeight + note.offsetHeight - note.clientHeight;
      const above = Math.min(bottom, Math.max(top, anchor.top - gap));
      const below = Math.max(top, Math.min(bottom, anchor.bottom + gap));
      const roomAbove = above - top;
      const roomBelow = bottom - below;
      const openAbove = roomAbove >= height || roomAbove > roomBelow;
      const room = openAbove ? roomAbove : roomBelow;

      note.style.setProperty("--bws-note-height", `${Math.max(0, room)}px`);
      note.style.left = `${Math.max(left, Math.min(anchor.left + (anchor.width - width) / 2, right - width))}px`;
      note.style.top = `${openAbove ? above - note.offsetHeight : below}px`;
      note.dataset.placement = openAbove ? "top" : "bottom";
      note.dataset.positioned = "";
    };
    update();
    note.addEventListener("toggle", update, true);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update);
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    return () => {
      delete note.dataset.positioned;
      delete note.dataset.placement;
      note.removeEventListener("toggle", update, true);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update);
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
    };
  }, [open]);

  const handleTriggerClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    // A mouse click always lands on a trigger the pointer already hovered,
    // so the note is open; let clicking it keep the note instead of
    // toggling it away.
    if (hoverOpened.current) {
      event.preventDefault();
      hoverOpened.current = false;
      cancelPendingClose();
    }
  };

  return (
    <div
      className="bws-card-note"
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
    >
      {trigger !== undefined ? (
        <button
          ref={triggerRef}
          type="button"
          popoverTarget={id}
          className={triggerClassName}
          aria-label={label}
          aria-expanded={open}
          aria-controls={id}
          onClick={handleTriggerClick}
        >
          {trigger}
        </button>
      ) : (
        <InfoTrigger
          ref={triggerRef}
          popoverTarget={id}
          onOpenLabel={label}
          onClick={handleTriggerClick}
        />
      )}
      <div
        ref={panel}
        id={id}
        className={
          panelClassName
            ? `bws-card-note-panel ${panelClassName}`
            : "bws-card-note-panel"
        }
        role="note"
        aria-label={label}
        popover="auto"
        onToggle={(event) => {
          const isOpen = event.currentTarget.matches(":popover-open");
          setOpen(isOpen);
          if (!isOpen) {
            hoverOpened.current = false;
            cancelPendingClose();
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}
