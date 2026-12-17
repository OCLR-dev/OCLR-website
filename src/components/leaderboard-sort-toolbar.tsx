import {
  Fragment,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  LeaderboardViewControl,
  type useLeaderboardView,
} from "./leaderboard-view";
import type { LeaderboardSort } from "./use-leaderboard-list";
import { fitSortRows } from "@/lib/leaderboard-sort";
import styles from "./player-leaderboard-cards.module.css";

type Column = { key: string; label: string; trophy?: string };

export function LeaderboardSortToolbar<T extends Column>({
  columns,
  label,
  display,
  activeSort,
  toggleSort,
  renderIcon,
}: {
  columns: T[];
  label: string;
  display: Omit<ReturnType<typeof useLeaderboardView>, "boardRef">;
  activeSort: LeaderboardSort<T["key"]>;
  toggleSort: (key: T["key"]) => void;
  renderIcon?: (column: T) => ReactNode;
}) {
  const tr = useAppTranslations();
  const sortDescriptionId = useId();
  return (
    <>
      <span id={sortDescriptionId} className="sr-only" role="status">
        {activeSort.dir === "asc"
          ? tr("Sorted ascending")
          : tr("Sorted descending")}
      </span>
      {!display.hasHeadingControls && (
        <div className={styles.viewToolbar}>
          <LeaderboardViewControl
            view={display.view}
            setView={display.setView}
            className={styles.viewControl}
          />
        </div>
      )}
      {display.view === "cards" && (
        <SortRows columns={columns} label={label}>
          {(column) => {
            const active = activeSort.key === column.key;
            return (
              <button
                type="button"
                className={styles.sortButton}
                data-active={active || undefined}
                aria-pressed={active}
                aria-describedby={active ? sortDescriptionId : undefined}
                onClick={() => toggleSort(column.key)}
              >
                <span className={styles.label}>
                  {renderIcon?.(column)}
                  {column.label}
                </span>
                <span
                  className={styles.arrow}
                  data-active={active || undefined}
                  aria-hidden="true"
                >
                  {active ? (activeSort.dir === "asc" ? "▲" : "▼") : "↕"}
                </span>
              </button>
            );
          }}
        </SortRows>
      )}
    </>
  );
}

export function LeaderboardSortHeader<Key extends string>({
  column,
  activeSort,
  toggleSort,
  align,
  nameColumn,
  groupStart,
  showInactiveArrow,
  icon,
}: {
  column: { key: Key; label: string };
  activeSort: LeaderboardSort<Key>;
  toggleSort: (key: Key) => void;
  align?: string;
  nameColumn?: boolean;
  groupStart?: boolean;
  showInactiveArrow?: boolean;
  icon?: ReactNode;
}) {
  const active = activeSort.key === column.key;
  const ascending = activeSort.dir === "asc";
  return (
    <th
      scope="col"
      data-column={column.key}
      data-align={align}
      data-group-start={groupStart ? "true" : undefined}
      className={nameColumn ? styles.playerCell : undefined}
      aria-sort={active ? (ascending ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        className={styles.tableSort}
        onClick={() => toggleSort(column.key)}
      >
        {icon}
        <span>{column.key === "uid" ? "UID" : column.label}</span>
        {(active || showInactiveArrow) && (
          <span
            className={styles.tableArrow}
            data-active={active ? "true" : undefined}
            aria-hidden="true"
          >
            {active ? (ascending ? "▲" : "▼") : "↕"}
          </span>
        )}
      </button>
    </th>
  );
}

function SortRows<T extends Column>({
  columns,
  label,
  children,
}: {
  columns: T[];
  label: string;
  children: (column: T) => ReactNode;
}) {
  const labelKey = JSON.stringify(
    columns.map(({ key, label, trophy }) => [key, label, trophy]),
  );
  const sortBarRef = useRef<HTMLDivElement>(null);
  const [sortRowSizes, setSortRowSizes] = useState<number[] | null>(null);

  useLayoutEffect(() => {
    const bar = sortBarRef.current;
    if (!bar) return;
    let widths: number[] | undefined;
    let frame = 0;
    let cancelled = false;

    const update = () => {
      const buttons = [...bar.querySelectorAll("button")];
      if (!widths || widths.length !== buttons.length) {
        // Settled rows stretch each button. Measure its natural width instead.
        for (const button of buttons) button.style.flex = "0 0 auto";
        try {
          widths = buttons.map(
            (button) => button.getBoundingClientRect().width,
          );
        } finally {
          for (const button of buttons) button.style.removeProperty("flex");
        }
        if (!widths.length || widths.some((width) => width <= 0)) {
          widths = undefined;
          return;
        }
      }
      const computed = getComputedStyle(bar);
      const gap = Number.parseFloat(computed.columnGap) || 0;
      const chrome =
        (Number.parseFloat(computed.paddingLeft) || 0) +
        (Number.parseFloat(computed.paddingRight) || 0) +
        (Number.parseFloat(computed.borderLeftWidth) || 0) +
        (Number.parseFloat(computed.borderRightWidth) || 0);
      const available = Math.max(
        0,
        bar.getBoundingClientRect().width - chrome,
      );
      const next = fitSortRows(widths, gap, available);
      setSortRowSizes((current) =>
        current?.length === next.length &&
        current.every((size, index) => size === next[index])
          ? current
          : next,
      );
    };
    function schedule() {
      if (cancelled) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(update);
    }
    function remeasure() {
      widths = undefined;
      schedule();
    }

    update();
    const observer = new ResizeObserver(schedule);
    observer.observe(bar);
    // Viewport changes can alter button padding even if the bar stays the same width.
    window.addEventListener("resize", remeasure);
    void document.fonts.ready.then(remeasure);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("resize", remeasure);
    };
  }, [labelKey]);

  const rowStarts = new Set<number>();
  let offset = 0;
  for (const size of sortRowSizes ?? []) {
    offset += size;
    rowStarts.add(offset);
  }
  return (
    <div
      ref={sortBarRef}
      className={styles.sortBar}
      role="toolbar"
      aria-label={label}
      data-measuring={sortRowSizes ? undefined : true}
    >
      {columns.map((column, index) => (
        <Fragment key={column.key}>
          {rowStarts.has(index) && (
            <span className={styles.sortBreak} aria-hidden="true" />
          )}
          {children(column)}
        </Fragment>
      ))}
    </div>
  );
}
