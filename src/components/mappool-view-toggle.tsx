"use client";

import { useAppTranslations } from "@/i18n/shared";
import { selectFragment, useUrlFragment } from "./url-fragment";
import styles from "./public-mappools.module.css";

const views = ["cards", "compact"] as const;
type View = (typeof views)[number];

export function mappoolFragment(poolId: string, view?: View) {
  const pool = `#pool-${encodeURIComponent(poolId)}`;
  return view ? `${pool}/${view}` : pool;
}

export function useMappoolView(poolId: string): View {
  return useUrlFragment() === mappoolFragment(poolId, "compact")
    ? "compact"
    : "cards";
}

export function MappoolViewToggle({
  poolId,
  name,
  view,
  onChange,
}: {
  poolId: string;
  name: string;
  view: View;
  onChange: () => void;
}) {
  const tr = useAppTranslations();

  return (
    <div
      className={`event-pills map-view-control ${styles.viewControl}`}
      role="group"
      aria-label={tr("{value0}: map view", { value0: name })}
    >
      {views.map((value) => {
        const fragment = mappoolFragment(poolId, value);
        return (
          <button
            className="secondary"
            key={value}
            id={fragment.slice(1)}
            type="button"
            aria-pressed={view === value}
            onClick={() => {
              onChange();
              selectFragment(fragment);
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              aria-hidden="true"
              focusable="false"
            >
              <rect x="3" y="3" width="18" height="18" rx="2" />
              <path
                d={value === "cards" ? "M3 12h18" : "M3 9h18M3 15h18M9 3v18"}
              />
            </svg>
            {value === "cards" ? tr("Map cards") : tr("Compact table")}
          </button>
        );
      })}
    </div>
  );
}
