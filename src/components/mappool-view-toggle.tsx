"use client";

import { useAppTranslations } from "@/i18n/shared";
import { useEffect, useSyncExternalStore } from "react";
import styles from "./public-mappools.module.css";

const views = ["cards", "compact", "spreadsheet"] as const;
type View = (typeof views)[number];

export function mappoolFragment(poolId: string, view?: View) {
  const pool = `#pool-${encodeURIComponent(poolId)}`;
  return view ? `${pool}/${view}` : pool;
}

const VIEW_CHANGE_EVENT = "mappoolviewchange";

function subscribeToView(onChange: () => void) {
  window.addEventListener(VIEW_CHANGE_EVENT, onChange);
  window.addEventListener("popstate", onChange);
  window.addEventListener("hashchange", onChange);
  return () => {
    window.removeEventListener(VIEW_CHANGE_EVENT, onChange);
    window.removeEventListener("popstate", onChange);
    window.removeEventListener("hashchange", onChange);
  };
}

const readViewLocation = () =>
  `${window.location.search}\n${window.location.hash}`;
function useMappoolLocation(initialPoolId?: string) {
  const serverLocation = initialPoolId
    ? `?pool=${encodeURIComponent(initialPoolId)}\n`
    : "\n";
  return useSyncExternalStore(
    subscribeToView,
    readViewLocation,
    () => serverLocation,
  ).split("\n");
}

export function useMappoolSelection(poolIds: string[], initialPoolId?: string) {
  const [search, hash] = useMappoolLocation(initialPoolId);
  const requestedPool = new URLSearchParams(search).get("pool");
  const invalidPool =
    requestedPool !== null && !poolIds.includes(requestedPool);
  const firstPool = poolIds[0];

  useEffect(() => {
    if (!invalidPool || !firstPool) return;
    const url = new URL(window.location.href);
    // Ignore a stale effect if another selection already changed the address.
    if (url.searchParams.get("pool") !== requestedPool) return;
    url.searchParams.set("pool", firstPool);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    window.dispatchEvent(new Event(VIEW_CHANGE_EVENT));
  }, [invalidPool, firstPool, requestedPool]);

  return invalidPool
    ? firstPool
    : (requestedPool ??
        poolIds.find((id) => mappoolFragment(id) === hash.split("/")[0]));
}

export function useMappoolView(poolId: string): View {
  const [search, hash] = useMappoolLocation();
  const query = new URLSearchParams(search);
  if (query.get("view") === "spreadsheet") return "spreadsheet";
  const compact = query.get("compact");
  // Keep existing shared links readable; new links use the query parameter.
  return compact === "true" ||
    (compact === null && hash === mappoolFragment(poolId, "compact"))
    ? "compact"
    : "cards";
}

export function mappoolViewHref(href: string, view: View) {
  const url = new URL(href, "https://oclr.invalid");
  if (view === "spreadsheet") url.searchParams.set("view", "spreadsheet");
  else if (url.searchParams.get("view") === "spreadsheet")
    url.searchParams.delete("view");
  if (view === "compact") url.searchParams.set("compact", "true");
  else url.searchParams.delete("compact");
  return `${url.pathname}${url.search}${url.hash}`;
}

function selectLocation(url: URL) {
  const oldURL = window.location.href;
  if (url.href === oldURL) return;
  // Native history updates the view without navigation or anchor scrolling.
  window.history.pushState(null, "", `${url.pathname}${url.search}${url.hash}`);
  window.dispatchEvent(new Event(VIEW_CHANGE_EVENT));
  if (new URL(oldURL).hash !== url.hash) {
    window.dispatchEvent(
      new HashChangeEvent("hashchange", { oldURL, newURL: url.href }),
    );
  }
}

export function selectMappool(poolId: string, view: View) {
  const url = new URL(
    mappoolViewHref(window.location.href, view),
    window.location.origin,
  );
  url.searchParams.set("pool", poolId);
  if (url.hash.startsWith("#pool-")) url.hash = "";
  selectLocation(url);
}

export function MappoolViewToggle({
  poolId,
  name,
  view,
}: {
  poolId: string;
  name: string;
  view: View;
}) {
  const tr = useAppTranslations();
  const labels = {
    cards: tr("Map cards"),
    compact: tr("Compact table"),
    spreadsheet: tr("Spreadsheet"),
  };
  const iconPaths = {
    cards: "M3 12h18",
    compact: "M3 9h18M3 15h18M9 3v18",
    spreadsheet: "M3 9h18M3 15h18M9 3v18M15 3v18",
  };

  return (
    <div
      className={`event-pills map-view-control ${styles.viewControl}`}
      role="group"
      aria-label={tr("{value0}: map view", { value0: name })}
    >
      {views.map((value) => {
        return (
          <button
            className="secondary"
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() => selectMappool(poolId, value)}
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
              <path d={iconPaths[value]} />
            </svg>
            {labels[value]}
          </button>
        );
      })}
    </div>
  );
}
