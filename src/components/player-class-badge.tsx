"use client";
import {
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  classColorVars,
  type PlayerClass,
  type PlayerClassIndices,
} from "@/lib/player-class";
import { RATING_COLORS } from "@/lib/rating-colors";
import {
  playerClassCategoryDescriptions,
  playerClassLabels,
  playerClassRefinementDescriptions,
} from "@/lib/player-class-labels";
import styles from "./player-class.module.css";

const indexRows: readonly {
  key: "eraIndex" | "draIndex" | "rwsIndex";
  label: string;
}[] = [
  { key: "eraIndex", label: "player_class_index_era" },
  { key: "draIndex", label: "player_class_index_dra" },
  { key: "rwsIndex", label: "player_class_index_rws" },
];

// Low to high: bottom third, middle third, next sixth, top sixth.
const percentileBands = ["poor", "okay", "good", "excellent"] as const;
type PercentileBand = (typeof percentileBands)[number];
const percentileColors: Record<PercentileBand, readonly [string, string]> = {
  excellent: RATING_COLORS.blue,
  good: RATING_COLORS.green,
  okay: RATING_COLORS.yellow,
  poor: RATING_COLORS.red,
};

/** A class rank index runs from 0 (best) to 1 (worst). */
function percentileBand(raw: number): PercentileBand {
  const index = Math.max(0, Math.min(1, raw));
  return index <= 1 / 6
    ? "excellent"
    : index <= 1 / 3
      ? "good"
      : index <= 2 / 3
        ? "okay"
        : "poor";
}

export function PlayerClassBadge({
  classification,
  indices,
  showNotes = true,
}: {
  classification: PlayerClass | null;
  indices?: PlayerClassIndices;
  showNotes?: boolean;
}) {
  const tr = useAppTranslations();
  const names = playerClassLabels(tr);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  // Whether the pointer (not a click or the keyboard) opened the card, so
  // pointer movement should close it again.
  const hoverOpened = useRef(false);
  const [open, setOpen] = useState(false);

  const showExplanation = () => {
    hoverOpened.current = true;
    const note = panel.current;
    if (!note || note.matches(":popover-open")) return;
    note.showPopover();
  };

  const hideExplanation = useCallback(() => {
    const note = panel.current;
    if (!note || !note.matches(":popover-open")) return;
    // Keyboard focus inside the card keeps it open while the pointer leaves.
    const active = document.activeElement;
    if (active instanceof Node && note.contains(active)) return;
    note.hidePopover();
  }, []);

  // The hover region is a 品 shape: the badge, the 6px gap under or over it
  // (badge width only), and the card. Keeping the pointer anywhere in it
  // leaves the card open.
  const pointerInRegion = useCallback((x: number, y: number) => {
    const button = trigger.current;
    const note = panel.current;
    if (!button || !note) return false;
    const anchor = button.getBoundingClientRect();
    const card = note.getBoundingClientRect();
    const inRect = (rect: DOMRect) =>
      x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
    if (inRect(anchor) || inRect(card)) return true;
    const cardBelow = card.top >= anchor.bottom;
    // A one-pixel slack bridges integer pointer coordinates and fractional
    // layout boundaries while crossing the gap.
    const slack = 1;
    return (
      x >= anchor.left - slack &&
      x <= anchor.right + slack &&
      y >= (cardBelow ? anchor.bottom : card.bottom) - slack &&
      y <= (cardBelow ? card.top : anchor.top) + slack
    );
  }, []);

  useLayoutEffect(() => {
    const button = trigger.current;
    const note = panel.current;
    if (!open || !button || !note) return;
    const viewport = window.visualViewport;

    const position = (event?: Event) => {
      if (event?.target instanceof Node && note.contains(event.target)) return;
      const inset = 12;
      const left = (viewport?.offsetLeft ?? 0) + inset;
      const top = (viewport?.offsetTop ?? 0) + inset;
      const right =
        left +
        (viewport?.width ?? document.documentElement.clientWidth) -
        2 * inset;
      const bottom = top + (viewport?.height ?? window.innerHeight) - 2 * inset;
      note.style.maxWidth = `${Math.max(0, right - left)}px`;
      note.style.maxHeight = `${Math.max(0, bottom - top)}px`;
      const anchor = button.getBoundingClientRect();
      const gap = 6;
      const above = Math.min(bottom, Math.max(top, anchor.top - gap));
      const below = Math.max(top, Math.min(bottom, anchor.bottom + gap));
      const roomAbove = above - top;
      const roomBelow = bottom - below;
      const openAbove = roomBelow < note.offsetHeight && roomAbove > roomBelow;
      note.style.maxHeight = `${Math.max(0, openAbove ? roomAbove : roomBelow)}px`;
      // Keep the card centred on its badge, then nudge it back inside the
      // viewport when the badge sits near an edge.
      note.style.left = `${Math.max(
        left,
        Math.min(
          anchor.left + (anchor.width - note.offsetWidth) / 2,
          right - note.offsetWidth,
        ),
      )}px`;
      note.style.top = `${openAbove ? above - note.offsetHeight : below}px`;
      note.dataset.positioned = "";
    };

    // Native light dismiss covers most cases, but touch browsers can keep the
    // popover open after a tap outside it. Close it explicitly for pointer
    // taps anywhere outside the badge and the card.
    const dismissOutside = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (note.contains(target) || button.contains(target)) return;
      if (note.matches(":popover-open")) note.hidePopover();
    };

    // Close a hover-opened card as soon as the pointer leaves the 品 region.
    // pointermove covers leaving the gap sideways, where the wrapper no longer
    // emits a pointerleave.
    const trackPointer = (event: PointerEvent) => {
      if (event.pointerType !== "mouse" && event.pointerType !== "pen") return;
      if (!hoverOpened.current) return;
      if (pointerInRegion(event.clientX, event.clientY)) return;
      hideExplanation();
    };

    position();
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("pointermove", trackPointer, true);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      delete note.dataset.positioned;
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("pointermove", trackPointer, true);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open, hideExplanation, pointerInRegion]);

  if (!classification)
    return <span className="small">{tr("Insufficient comparison data")}</span>;
  const fullName = names[classification.code];
  const isEnglish = tr.locale.startsWith("en");
  const label = <span>{isEnglish ? classification.code : fullName}</span>;
  // The unrated class has no indices or comparison population to explain.
  const unrated = classification.category === "UN";
  const explanationTitle = unrated
    ? `${fullName} · ${classification.code}`
    : `${fullName} (${names[classification.category]}) · ${classification.code}`;
  const color = classColorVars(classification.category);
  if (!showNotes)
    return (
      <span
        className={`${styles.badge} ${styles.static}`}
        data-category={classification.category}
        title={fullName}
        style={color}
      >
        {label}
      </span>
    );
  const categoryDescriptions = playerClassCategoryDescriptions(tr);
  const refinementDescriptions = playerClassRefinementDescriptions(tr);
  return (
    <div
      className={styles.evaluation}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse" || event.pointerType === "pen")
          showExplanation();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "mouse" && event.pointerType !== "pen")
          return;
        // The badge's own box ends at the gap, so moving toward the card
        // leaves the wrapper while still inside the hover region.
        if (pointerInRegion(event.clientX, event.clientY)) return;
        hideExplanation();
      }}
    >
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-controls={id}
        aria-expanded={open}
        className={styles.badge}
        data-category={classification.category}
        style={color}
      >
        {label}
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        role="note"
        tabIndex={0}
        aria-label={explanationTitle}
        className={styles.explanation}
        onToggle={(event) => {
          const isOpen = event.currentTarget.matches(":popover-open");
          if (!isOpen) hoverOpened.current = false;
          setOpen(isOpen);
        }}
      >
        <p className={styles.explanationTitle}>{explanationTitle}</p>
        <p className={styles.explanationNote}>
          {categoryDescriptions[classification.category]}
        </p>
        <p className={styles.explanationNote}>
          {refinementDescriptions[classification.code]}
        </p>
        {indices && !unrated && (
          <div className={styles.percentileList}>
            {indexRows.map(({ key, label: metric }) => {
              const raw = indices[key];
              const known = raw !== null && Number.isFinite(raw);
              const band = known ? percentileBand(raw) : null;
              const palette = band ? percentileColors[band] : null;
              const position = known
                ? Math.max(0, Math.min(100, (1 - raw) * 100))
                : null;
              const topPct = known ? Math.max(1, Math.round(raw * 100)) : null;
              return (
                <div key={key} className={styles.percentileRow}>
                  <span>{tr(metric)}</span>
                  <div
                    className={styles.percentileTrack}
                    aria-hidden="true"
                    style={
                      palette && position !== null
                        ? ({
                            "--stat-from": palette[0],
                            "--stat-to": palette[1],
                            "--stat-position": `${position}%`,
                          } as CSSProperties)
                        : undefined
                    }
                  >
                    {percentileBands.map((segment) => (
                      <span
                        key={segment}
                        className={styles.percentileSegment}
                        data-active={segment === band ? "true" : undefined}
                      />
                    ))}
                    {band && <span className={styles.percentileMarker} />}
                  </div>
                  <strong>
                    {topPct === null
                      ? "—"
                      : tr("Top {value0}%", { value0: topPct })}
                  </strong>
                </div>
              );
            })}
          </div>
        )}
        <p className={styles.policyMeta}>{classification.policy}</p>
      </div>
    </div>
  );
}
