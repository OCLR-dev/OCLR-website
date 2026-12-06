"use client";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { classColorVars, type PlayerClass } from "@/lib/player-class";
import type { PlayerRating } from "@/lib/yumu-rating";
import { playerClassLabels } from "@/lib/player-class-labels";
import styles from "./player-class.module.css";

const indexRows: readonly {
  key: "eraIndex" | "draIndex" | "rwsIndex";
  label: string;
}[] = [
  { key: "eraIndex", label: "ERA" },
  { key: "draIndex", label: "DRA" },
  { key: "rwsIndex", label: "RWS" },
];

export function PlayerClassBadge({
  classification,
  indices,
  showNotes = true,
}: {
  classification: PlayerClass | null;
  indices?: PlayerRating;
  showNotes?: boolean;
}) {
  const tr = useAppTranslations();
  const names = playerClassLabels(tr);
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    const button = trigger.current;
    const note = panel.current;
    if (!open || !button || !note) return;
    const viewport = window.visualViewport;

    const position = (event?: Event) => {
      if (event?.target instanceof Node && note.contains(event.target)) return;
      const inset = 12;
      const gap = 6;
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
      const above = Math.min(bottom, Math.max(top, anchor.top - gap));
      const below = Math.max(top, Math.min(bottom, anchor.bottom + gap));
      const roomAbove = above - top;
      const roomBelow = bottom - below;
      const openAbove = roomBelow < note.offsetHeight && roomAbove > roomBelow;
      note.style.maxHeight = `${Math.max(0, openAbove ? roomAbove : roomBelow)}px`;
      note.style.left = `${Math.max(left, Math.min(anchor.left, right - note.offsetWidth))}px`;
      note.style.top = `${openAbove ? above - note.offsetHeight : below}px`;
      note.dataset.positioned = "";
    };

    position();
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    viewport?.addEventListener("resize", position);
    viewport?.addEventListener("scroll", position);
    return () => {
      delete note.dataset.positioned;
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
      viewport?.removeEventListener("resize", position);
      viewport?.removeEventListener("scroll", position);
    };
  }, [open]);

  if (!classification)
    return <span className="small">{tr("Insufficient comparison data")}</span>;
  const fullName = names[classification.code];
  const isEnglish = tr.locale.startsWith("en");
  const label = <span>{isEnglish ? classification.code : fullName}</span>;
  const explanationTitle = `${names[classification.category]} · ${
    isEnglish ? `${fullName} (${classification.code})` : classification.code
  }`;
  const color = classColorVars(classification.category);
  // The unrated class has no indices or comparison population to explain.
  const unrated = classification.category === "UN";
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
  return (
    <div className={styles.evaluation}>
      <button
        ref={trigger}
        type="button"
        popoverTarget={id}
        aria-controls={id}
        aria-expanded={open}
        className={styles.badge}
        data-category={classification.category}
        title={fullName}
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
        onToggle={(event) =>
          setOpen(event.currentTarget.matches(":popover-open"))
        }
      >
        <p className={styles.explanationTitle}>{explanationTitle}</p>
        <p className={styles.explanationNote}>
          {unrated
            ? tr(
                "There are not enough recorded appearances or comparable players to calculate a relative evaluation class.",
              )
            : tr(
                "Relative ERA, DRA and RWS ranks determine this category. Lower rank indices are better; equal values share a midrank.",
              )}
        </p>
        {indices && !unrated && (
          <div className={styles.percentileList}>
            {indexRows.map(({ key, label: metric }) => {
              const raw = indices[key];
              const pct =
                raw === null
                  ? null
                  : Math.max(0, Math.min(100, Math.round((1 - raw) * 100)));
              const topPct =
                raw === null ? null : Math.max(1, Math.round(raw * 100));
              return (
                <div key={key} className={styles.percentileRow}>
                  <span>{metric}</span>
                  <div className={styles.percentileTrack} aria-hidden="true">
                    {pct !== null && (
                      <span
                        className={styles.percentileFill}
                        style={{ width: `${Math.max(4, pct)}%` }}
                      />
                    )}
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
