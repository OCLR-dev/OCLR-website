"use client";

import controls from "./compact-controls.module.css";
import { useAppTranslations } from "@/i18n/shared";
import { useEffect, useSyncExternalStore } from "react";
import styles from "./public-mappools.module.css";

const views = ["cards", "compact"] as const;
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

export function useMappoolSelection(
  poolIds: string[],
  references: {
    resolve: (reference: string) => string | undefined;
    referenceFor: (id: string) => string;
  },
  initialPoolId?: string,
) {
  const [search, hash] = useMappoolLocation(initialPoolId);
  const requestedPool = new URLSearchParams(search).get("pool");
  const resolvedPool =
    requestedPool === null ? undefined : references.resolve(requestedPool);
  const invalidPool = requestedPool !== null && !resolvedPool;
  const firstPool = poolIds[0];
  const firstReference = firstPool && references.referenceFor(firstPool);

  useEffect(() => {
    if (!invalidPool || !firstReference) return;
    const url = new URL(window.location.href);
    // Ignore a stale effect if another selection already changed the address.
    if (url.searchParams.get("pool") !== requestedPool) return;
    url.searchParams.set("pool", firstReference);
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    window.dispatchEvent(new Event(VIEW_CHANGE_EVENT));
  }, [invalidPool, firstReference, requestedPool]);

  return invalidPool
    ? firstPool
    : (resolvedPool ??
        poolIds.find((id) => mappoolFragment(id) === hash.split("/")[0]) ??
        (initialPoolId ? references.resolve(initialPoolId) : undefined));
}

export function useMappoolView(poolId: string): View {
  const [search, hash] = useMappoolLocation();
  const compact = new URLSearchParams(search).get("compact");
  // Keep existing shared links readable; new links use the query parameter.
  return compact === "true" ||
    (compact === null &&
      (hash === mappoolFragment(poolId, "compact") ||
        hash.endsWith("/compact")))
    ? "compact"
    : "cards";
}

export function mappoolViewHref(href: string, view: View) {
  const url = new URL(href, "https://oclr.invalid");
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

export function selectMappool(reference: string, view: View) {
  const url = new URL(
    mappoolViewHref(window.location.href, view),
    window.location.origin,
  );
  url.searchParams.set("pool", reference);
  if (url.hash.startsWith("#pool-")) url.hash = "";
  selectLocation(url);
}

/** Switch the view without changing the selected pool. */
export function selectMappoolView(view: View) {
  const url = new URL(window.location.href);
  if (view === "compact") {
    url.searchParams.set("compact", "true");
  } else {
    url.searchParams.delete("compact");
    if (url.hash.endsWith("/compact"))
      url.hash = url.hash.slice(0, -"/compact".length);
  }
  selectLocation(url);
}

export function MappoolViewToggle({
  poolReference,
  name,
  view,
  className,
  plain = false,
  highlightActive = false,
}: {
  poolReference?: string;
  name: string;
  view: View;
  className?: string;
  /** Skip the map-specific theme scope so the control matches the leaderboard. */
  plain?: boolean;
  /** Use the primary button material for the selected view. */
  highlightActive?: boolean;
}) {
  const tr = useAppTranslations();

  return (
    <div
      className={`event-pills ${controls.segments} mappool-view-toggle${plain ? "" : " map-view-control"} ${styles.viewControl} ${className ?? ""}`}
      role="group"
      aria-label={tr("{value0}: map view", { value0: name })}
    >
      {views.map((value) => {
        return (
          <button
            className={
              highlightActive && view === value ? undefined : "secondary"
            }
            key={value}
            type="button"
            aria-pressed={view === value}
            onClick={() =>
              poolReference
                ? selectMappool(poolReference, value)
                : selectMappoolView(value)
            }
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
            {value === "cards" ? tr("Rich Card") : tr("Compact table")}
          </button>
        );
      })}
    </div>
  );
}

/** Heading-level switch for pages whose pool is resolved from the address. */
export function MappoolPageViewToggle() {
  const tr = useAppTranslations();
  const view = useMappoolView("");
  return (
    <MappoolViewToggle
      plain
      highlightActive
      className={styles.headingView}
      name={tr("Mappools")}
      view={view}
    />
  );
}
