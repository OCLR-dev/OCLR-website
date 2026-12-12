import type { ReactNode } from "react";
import styles from "./fixture-controls.module.css";

export function FixtureFilterChip({
  label,
  count,
  tone,
  pressed,
  onClick,
}: {
  label: string;
  count?: number;
  tone?: "warn" | "danger";
  pressed: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`secondary ${styles.quickChip}`}
      data-tone={tone}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {count === undefined ? label : <span>{label}</span>}
      {count !== undefined && <span className={styles.chipCount}>{count}</span>}
    </button>
  );
}

export function FixtureRoundToggle({
  name,
  count,
  collapsed,
  onToggle,
  children,
}: {
  name: string;
  count: number;
  collapsed: boolean;
  onToggle: () => void;
  children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={styles.roundToggle}
      aria-expanded={!collapsed}
      onClick={onToggle}
    >
      <span className={styles.roundChevron} aria-hidden="true">
        {collapsed ? "▸" : "▾"}
      </span>
      <span>{name}</span>
      <span className={styles.roundCount}>{count}</span>
      {children}
    </button>
  );
}
