"use client";

import type { CSSProperties } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  playerModBreakdown,
  type ModUsage,
} from "@/lib/player-mod-breakdown";
import type { PlayerMapPerformance } from "@/lib/player-map-performance";
import { getModInfo } from "@/lib/mod-colors";
import { accentForColor } from "@/lib/panel-accent";
import accentStyles from "./panel-accent.module.css";
import styles from "./player-mod-usage.module.css";

const PIE_RADIUS = 37;
const PIE_WIDTH = 20;

/** Round each slice inside its own share so small mods cannot be covered by
 * neighbouring end caps. The corner radius shrinks with narrow slices. */
function roundedSlicePath(start: number, sweep: number) {
  const inner = PIE_RADIUS - PIE_WIDTH / 2;
  const outer = PIE_RADIUS + PIE_WIDTH / 2;
  const end = start + sweep;
  const corner = Math.min(PIE_WIDTH / 2, (sweep * inner) / 2);
  const innerInset = corner / inner;
  const outerInset = corner / outer;
  const point = (radius: number, angle: number) =>
    `${50 + radius * Math.cos(angle)},${50 + radius * Math.sin(angle)}`;

  return [
    `M ${point(outer, start + outerInset)}`,
    `A ${outer} ${outer} 0 ${sweep - 2 * outerInset > Math.PI ? 1 : 0} 1 ${point(outer, end - outerInset)}`,
    `Q ${point(outer, end)} ${point(outer - corner, end)}`,
    `L ${point(inner + corner, end)}`,
    `Q ${point(inner, end)} ${point(inner, end - innerInset)}`,
    `A ${inner} ${inner} 0 ${sweep - 2 * innerInset > Math.PI ? 1 : 0} 0 ${point(inner, start + innerInset)}`,
    `Q ${point(inner, start)} ${point(inner + corner, start)}`,
    `L ${point(outer - corner, start)}`,
    `Q ${point(outer, start)} ${point(outer, start + outerInset)}`,
    "Z",
  ].join(" ");
}

/** A full-circle donut whose slices follow the mod colours used elsewhere. */
function ModPie({
  mods,
  total,
  centerTotal,
  label,
}: {
  mods: ModUsage[];
  total: number;
  centerTotal: number;
  label: string;
}) {
  const activeMods = mods.filter((mod) => mod.count > 0);
  // Reserve a visible rounded arc plus its gap for every nonzero mod. Allocate
  // the smallest shares first, then divide the remainder proportionally.
  // These are display sizes only; labels and counts retain the actual data.
  const minimumShare = Math.min(6.2, 100 / activeMods.length);
  const gap = activeMods.length > 1 ? Math.min(1.2, minimumShare / 5) : 0;
  const shares = new Map<string, number>();
  let remainingShare = 100;
  let remainingCount = total;
  for (const mod of [...activeMods].sort((a, b) => a.count - b.count)) {
    const value = Math.max(
      minimumShare,
      (mod.count / remainingCount) * remainingShare,
    );
    shares.set(mod.mod, value);
    remainingShare -= value;
    remainingCount -= mod.count;
  }
  // Keep the existing mod order after allocating the minimum display sizes.
  const slices = activeMods.reduce<{ mod: ModUsage; value: number; offset: number }[]>(
    (list, mod) => {
      const value = shares.get(mod.mod) ?? 0;
      const previous = list[list.length - 1];
      list.push({
        mod,
        value,
        offset: previous ? previous.offset + previous.value : 0,
      });
      return list;
    },
    [],
  );
  return (
    <svg
      className={styles.pie}
      viewBox="0 0 100 100"
      role="img"
      aria-label={`${label}: ${mods
        .map((mod) => `${mod.mod} ${mod.count}`)
        .join(", ")}`}
    >
      <circle
        className={styles.pieTrack}
        cx="50"
        cy="50"
        r={PIE_RADIUS}
        strokeWidth={PIE_WIDTH}
        fill="none"
      />
      <g className={styles.pieSlices}>
        {slices.map(({ mod, value, offset }) => {
          if (value <= 0) return null;
          const color = getModInfo(mod.mod).bg;
          if (slices.length === 1) {
            return (
              <circle
                key={mod.mod}
                cx="50"
                cy="50"
                r={PIE_RADIUS}
                fill="none"
                stroke={color}
                strokeWidth={PIE_WIDTH}
              />
            );
          }
          const sliceGap = Math.min(gap, value / 2);
          const start = ((offset + sliceGap / 2) / 100) * 2 * Math.PI - Math.PI / 2;
          const sweep = ((value - sliceGap) / 100) * 2 * Math.PI;
          return (
            <path
              key={mod.mod}
              d={roundedSlicePath(start, sweep)}
              fill={color}
            />
          );
        })}
      </g>
      <text
        className={styles.pieValue}
        x="50"
        y="50"
        textAnchor="middle"
        dominantBaseline="central"
      >
        {centerTotal}
      </text>
    </svg>
  );
}

export function PlayerModUsage({
  record,
}: {
  record: PlayerMapPerformance;
}) {
  const tr = useAppTranslations();
  const breakdown = playerModBreakdown(record);
  const listed = breakdown.mods.slice(0, 5);
  const topCount = listed[0]?.count ?? 1;
  // The chart includes NM, while the centre counts only actual mod uses.
  const chartTotal = breakdown.mods.reduce((total, mod) => total + mod.count, 0);
  const topMod = breakdown.mods[0];
  const accent =
    topMod && topMod.count > 0
      ? accentForColor(getModInfo(topMod.mod).bg)
      : undefined;
  return (
    <div
      className={`panel ${styles.card} ${accent ? accentStyles.border : ""}`}
      style={accent}
    >
      {breakdown.mods.length ? (
        <>
          <div className={styles.pieColumn}>
            <div className={styles.pieWrap}>
              <ModPie
                mods={breakdown.mods}
                total={chartTotal}
                centerTotal={breakdown.totalMods}
                label={tr("Mod usage")}
              />
            </div>
            <span className={styles.caption}>{tr("Mod usage")}</span>
          </div>
          <div className={styles.listColumn}>
            <ol className={styles.modList}>
              {listed.map((mod) => {
                const info = getModInfo(mod.mod);
                return (
                  <li key={mod.mod}>
                    <div className={styles.modHead}>
                      <span
                        className={styles.chip}
                        style={{
                          backgroundColor: info.bg,
                          color: info.color,
                        } as CSSProperties}
                      >
                        {mod.mod}
                      </span>
                      <span className={styles.value}>
                        {mod.count}
                        <span className={styles.unit}> {tr("times")}</span>
                      </span>
                    </div>
                    <div className={styles.track} aria-hidden="true">
                      <span
                        style={{
                          width: `${(mod.count / topCount) * 100}%`,
                          backgroundColor: info.bg,
                        }}
                      />
                    </div>
                  </li>
                );
              })}
            </ol>
          </div>
        </>
      ) : (
        <p className={`${styles.empty} notice`}>{tr("No mods recorded yet.")}</p>
      )}
    </div>
  );
}
