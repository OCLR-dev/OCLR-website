import { useLayoutEffect, useRef } from "react";
import type { StandoutBand } from "@/lib/match-standouts-model";
import styles from "./match-standouts.module.css";

export function StandoutTally({
  label,
  entries,
}: {
  label: string;
  entries: {
    label: string;
    count: number;
    bg: string;
    color: string;
    name?: string;
    flow?: boolean;
  }[];
}) {
  return (
    <div className={styles.tally}>
      <span className={styles.tallyLabel}>{label}</span>
      <dl className={styles.tallyList} aria-label={label}>
        {entries.map((entry) => (
          <div className={styles.tallyRow} key={entry.label}>
            <dt
              className={
                entry.flow
                  ? `${styles.tallyBadge} ${styles.tallyBadgeFlow}`
                  : styles.tallyBadge
              }
              style={
                entry.flow
                  ? { backgroundImage: entry.bg, color: entry.color }
                  : { background: entry.bg, color: entry.color }
              }
              title={entry.name}
            >
              {entry.label}
            </dt>
            <dd>{entry.count}</dd>
          </div>
        ))}
      </dl>
      {!entries.length && <span className={styles.tallyEmpty}>—</span>}
    </div>
  );
}

const bandCenters: Record<StandoutBand, number> = {
  poor: 1 / 6,
  okay: 1 / 2,
  good: 3 / 4,
  excellent: 11 / 12,
};

/** Center on the selected segment, then clamp the label to its metric's edges. */
export function BandLabel({
  band,
  children,
}: {
  band?: StandoutBand;
  children: string;
}) {
  const container = useRef<HTMLElement>(null);
  const label = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const box = container.current;
    const text = label.current;
    if (!box || !text) return;
    const align = () => {
      const width = box.getBoundingClientRect().width;
      const textWidth = text.getBoundingClientRect().width;
      const desired = width * (band ? bandCenters[band] : 0.5) - textWidth / 2;
      const max = Math.max(0, width - textWidth);
      text.style.setProperty(
        "--band-offset",
        `${Math.max(0, Math.min(desired, max))}px`,
      );
      text.dataset.align =
        desired < 0 ? "left" : desired > max ? "right" : "center";
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(box);
    observer.observe(text);
    return () => observer.disconnect();
  }, [band, children]);
  return (
    <dd ref={container} className={styles.band}>
      <span ref={label}>{children}</span>
    </dd>
  );
}

export function CardNumber({
  value,
  smallThousands = false,
}: {
  value: string;
  smallThousands?: boolean;
}) {
  const suffixAt = value.search(smallThousands ? /[.,KM%]/ : /[.KM%]/);
  const integer = suffixAt < 0 ? value : value.slice(0, suffixAt);
  const suffix = suffixAt < 0 ? "" : value.slice(suffixAt);
  return (
    <>
      {integer}
      {suffix && <span className={styles.decimal}>{suffix}</span>}
    </>
  );
}
