"use client";
import { useAppTranslations } from "@/i18n/shared";
import { useEffect } from "react";
// Each tab group has one active panel and supports the standard arrow/Home/End keys.
export function WorkspaceTabs<T extends string>({
  id,
  label,
  items,
  value,
  onChange,
  appearance = "segmented",
  panelId,
}: {
  id: string;
  label: string;
  items: { value: T; label: string; literal?: boolean; empty?: boolean }[];
  value: T;
  onChange: (value: T) => void;
  appearance?: "segmented" | "line";
  panelId?: (value: T) => string;
}) {
  const tr = useAppTranslations();
  // Reveal a restored/deep-linked tab horizontally without moving the page.
  useEffect(() => {
    const tab = document.getElementById(`${id}-${value}`);
    const strip = tab?.parentElement;
    if (!tab || !strip) return;
    const reveal = () => {
      const itemBounds = tab.getBoundingClientRect();
      const stripBounds = strip.getBoundingClientRect();
      if (itemBounds.left < stripBounds.left)
        strip.scrollLeft += itemBounds.left - stripBounds.left;
      else if (itemBounds.right > stripBounds.right)
        strip.scrollLeft += itemBounds.right - stripBounds.right;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [id, value]);
  return (
    <div
      className="workspace-tabs"
      data-appearance={appearance}
      role="tablist"
      aria-label={tr(label)}
    >
      {items.map((item, index) => (
        <button
          type="button"
          role="tab"
          id={`${id}-${item.value}`}
          aria-controls={panelId?.(item.value) ?? `${id}-panel`}
          aria-selected={value === item.value}
          data-empty={item.empty ? "true" : undefined}
          tabIndex={value === item.value ? 0 : -1}
          key={item.value}
          onClick={() => onChange(item.value)}
          onKeyDown={(event) => {
            const next =
              event.key === "ArrowRight"
                ? (index + 1) % items.length
                : event.key === "ArrowLeft"
                  ? (index + items.length - 1) % items.length
                  : event.key === "Home"
                    ? 0
                    : event.key === "End"
                      ? items.length - 1
                      : null;
            if (next === null) return;
            event.preventDefault();
            onChange(items[next].value);
            document.getElementById(`${id}-${items[next].value}`)?.focus();
          }}
        >
          {item.literal ? item.label : tr(item.label)}
        </button>
      ))}
    </div>
  );
}
