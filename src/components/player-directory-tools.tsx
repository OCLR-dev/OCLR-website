"use client";

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import {
  directoryErrors,
  directoryKeys,
  directoryMetrics,
  directoryOptions,
  directorySorts,
  directoryState,
  selectDirectoryPlayers,
  type DirectoryPlayer,
  type DirectoryRangeKey,
} from "@/lib/player-directory";
import styles from "./player-directory-tools.module.css";

const changeEvent = "oclr-player-directory-change";
const filterKeys = directoryKeys.filter((key) => key !== "group");
function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  window.addEventListener(changeEvent, callback);
  return () => {
    window.removeEventListener("popstate", callback);
    window.removeEventListener(changeEvent, callback);
  };
}
const browserQuery = () => window.location.search.slice(1);

function writeDirectoryQuery(
  params: URLSearchParams,
  history: "push" | "replace",
) {
  const query = params.toString();
  const search = query ? `?${query}` : "";
  const location = window.location;
  if (search === location.search) return;

  const href = `${location.pathname}${search}${location.hash}`;
  if (history === "replace") window.history.replaceState(null, "", href);
  else window.history.pushState(null, "", href);
  window.dispatchEvent(new Event(changeEvent));
}

export function usePlayerDirectory<T extends DirectoryPlayer>(
  players: T[],
  {
    grouping = false,
    otrLoading = false,
    teamOrder,
    teamFilters = true,
  }: {
    grouping?: boolean;
    otrLoading?: boolean;
    teamOrder?: string[];
    teamFilters?: boolean;
  } = {},
) {
  const params = useSearchParams();
  // History updates are transitions in Next. Subscribe synchronously as well so
  // controlled checkboxes do not briefly revert while that transition commits.
  const query = useSyncExternalStore(
    subscribe,
    browserQuery,
    () => params?.toString() ?? "",
  );
  const searchParams = new URLSearchParams(query);
  const state = directoryState(searchParams, { grouping, teamFilters });
  const view: "cards" | "list" =
    searchParams.get("view") === "list" ? "list" : "cards";
  const errors = directoryErrors(state);
  const waitingForRating =
    otrLoading &&
    Boolean(state.otrMin || state.otrMax || state.sort.startsWith("otr-"));
  function setView(nextView: "cards" | "list") {
    const next = new URLSearchParams(window.location.search);
    if (nextView === "list") next.set("view", "list");
    else next.delete("view");
    writeDirectoryQuery(next, "push");
  }
  function update(
    values: Partial<typeof state>,
    {
      history = "push",
      reset = false,
    }: {
      history?: "push" | "replace";
      reset?: boolean;
    } = {},
  ) {
    const next = new URLSearchParams(window.location.search);
    // Retain edition/preview context and unrelated legacy display parameters.
    if (reset) {
      filterKeys.forEach((key) => next.delete(key));
      if (errors.includes("filter")) next.delete("group");
    }
    for (const [key, value] of Object.entries(values)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!grouping) next.delete("group");
    if (!teamFilters) {
      next.delete("team");
      next.delete("role");
    }
    next.delete("ranked");
    next.delete("hasPp");
    next.delete("page");
    writeDirectoryQuery(next, history);
  }
  return {
    state,
    view,
    setView,
    teamFilters,
    update,
    rows: waitingForRating
      ? []
      : selectDirectoryPlayers(players, state, teamOrder, { teamFilters }),
    options: directoryOptions(players, teamOrder),
    errors,
    total: new Set(players.map((p) => p.id)).size,
    waitingForRating,
  };
}

export function PlayerDirectoryTools({
  directory,
  grouping = false,
  actions,
  hideStatus = false,
}: {
  directory: ReturnType<typeof usePlayerDirectory>;
  grouping?: boolean;
  actions?: ReactNode;
  hideStatus?: boolean;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const {
    state,
    update,
    rows,
    total,
    options,
    errors,
    waitingForRating,
    teamFilters,
  } = directory;
  const teamLabels = new Map(options.teams.map((team) => [team.id, team.name]));
  if (options.freeAgent || state.team === "free_agent")
    teamLabels.set("free_agent", tr("Free agent"));
  if (state.team && !teamLabels.has(state.team))
    teamLabels.set(state.team, state.team);
  const roles = new Set(options.roles);
  if (state.role) roles.add(state.role);
  const labels = {
    default: tr("Default order"),
    "name-asc": tr("Username A–Z"),
    "name-desc": tr("Username Z–A"),
    "rank-asc": tr("Global rank: best first"),
    "rank-desc": tr("Global rank: reverse order"),
    "otr-desc": tr("o!TR: highest first"),
    "otr-asc": tr("o!TR: lowest first"),
    "sip-desc": tr("SIP: highest first"),
    "sip-asc": tr("SIP: lowest first"),
    "etx-desc": tr("ETX: highest first"),
    "etx-asc": tr("ETX: lowest first"),
  };
  const rangeLabels = {
    rankMin: tr("Global rank minimum (number)"),
    rankMax: tr("Global rank maximum (number)"),
    ppMin: tr("PP minimum"),
    ppMax: tr("PP maximum"),
    otrMin: tr("o!TR minimum"),
    otrMax: tr("o!TR maximum"),
    sipMin: tr("SIP minimum"),
    sipMax: tr("SIP maximum"),
    etxMin: tr("ETX minimum"),
    etxMax: tr("ETX maximum"),
  };
  const metricLabels = {
    rank: tr("Global rank"),
    pp: "PP",
    otr: "o!TR",
    sip: "SIP",
    etx: "ETX",
  };
  const roleLabels: Record<string, string> = {
    player: tr("Player"),
    captain: "Captain",
    coach: tr("Coach"),
    free_agent: tr("Free agent"),
  };
  const active = filterKeys.filter(
    (key) => state[key] && !(key === "sort" && state.sort === "default"),
  );
  const canClear = active.length > 0 || errors.includes("filter");
  const rangeActive = Object.keys(rangeLabels).filter(
    (key) => state[key as DirectoryRangeKey],
  ).length;
  const revealFilters = errors.length > 0 || rangeActive > 0;
  const [expanded, setExpanded] = useState(revealFilters);
  const [advancedOpen, setAdvancedOpen] = useState(revealFilters);
  const [editingMetric, setEditingMetric] = useState<
    (typeof directoryMetrics)[number] | null
  >(null);
  const visibleMetrics = directoryMetrics.filter(
    (metric) =>
      options[metric] ||
      state[`${metric}Min`] ||
      state[`${metric}Max`] ||
      metric === editingMetric,
  );
  const reset = () => update({}, { reset: true });
  const roleLabel = (role: string) =>
    Object.hasOwn(roleLabels, role) ? roleLabels[role] : role;
  const field = (
    metric: (typeof directoryMetrics)[number],
    bound: "Min" | "Max",
  ) => (
    <label className="field">
      <span className="sr-only">{rangeLabels[`${metric}${bound}`]}</span>
      <input
        inputMode={
          metric === "sip"
            ? undefined
            : metric === "rank"
              ? "numeric"
              : "decimal"
        }
        placeholder={bound === "Min" ? tr("Min") : tr("Max")}
        value={state[`${metric}${bound}`]}
        onChange={(e) =>
          update(
            { [`${metric}${bound}`]: e.target.value },
            { history: "replace" },
          )
        }
        aria-invalid={errors.includes(metric) || undefined}
        aria-describedby={errors.length ? `${id}-errors` : undefined}
      />
    </label>
  );
  return (
    <div className={styles.tools}>
      <div className={styles.panel}>
        <div className={styles.controls}>
          <form onSubmit={(e) => e.preventDefault()} className={styles.search}>
            <label className={`field ${styles.searchField}`}>
              <span className="sr-only">{tr("Search players")}</span>
              <input
                type="search"
                name="q"
                maxLength={200}
                value={state.q}
                onChange={(e) =>
                  update({ q: e.target.value }, { history: "replace" })
                }
                placeholder={
                  teamFilters
                    ? tr("Username, osu! ID or team")
                    : tr("Username or osu! ID")
                }
              />
            </label>
            <button
              type="submit"
              className={`secondary ${styles.searchSubmit}`}
              aria-label={tr("Search")}
              title={tr("Search")}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="8" />
                <path d="m21 21-4.3-4.3" />
              </svg>
            </button>
          </form>
          <label className={`field ${styles.selectField}`}>
            <span className="sr-only">{tr("Sort players")}</span>
            <select
              aria-label={tr("Sort players")}
              value={state.sort}
              onChange={(e) => update({ sort: e.target.value })}
            >
              {directorySorts
                .filter((sort) => {
                  const metric = directoryMetrics.find((key) =>
                    sort.startsWith(`${key}-`),
                  );
                  return !metric || options[metric] || sort === state.sort;
                })
                .map((sort) => (
                  <option value={sort} key={sort}>
                    {labels[sort]}
                  </option>
                ))}
            </select>
          </label>
          {teamFilters &&
            (teamLabels.size > 0 || roles.size > 1 || state.role) && (
              <>
                <button
                  type="button"
                  className={`secondary ${styles.toggle}`}
                  aria-expanded={expanded}
                  aria-controls={`${id}-filters`}
                  onClick={() => setExpanded(!expanded)}
                >
                  {tr("Filters")} ({active.length})
                </button>
                <div
                  id={`${id}-filters`}
                  className={`${styles.filters} ${expanded ? styles.expanded : ""}`}
                >
                  {teamLabels.size > 0 && (
                    <label className={`field ${styles.selectField}`}>
                      <span className="sr-only">{tr("Team")}</span>
                      <select
                        aria-label={tr("Team")}
                        value={state.team}
                        onChange={(e) => update({ team: e.target.value })}
                      >
                        <option value="">{tr("All teams")}</option>
                        {[...teamLabels].map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {(roles.size > 1 || state.role !== "") && (
                    <label className={`field ${styles.selectField}`}>
                      <span className="sr-only">{tr("Role")}</span>
                      <select
                        aria-label={tr("Role")}
                        value={state.role}
                        onChange={(e) => update({ role: e.target.value })}
                      >
                        <option value="">{tr("All roles")}</option>
                        {[...roles].map((role) => (
                          <option key={role} value={role}>
                            {roleLabel(role)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </>
            )}
          {actions && <div className={styles.actions}>{actions}</div>}
          {visibleMetrics.length > 0 && (
            <button
              type="button"
              className={`secondary ${styles.advanced}`}
              aria-expanded={advancedOpen}
              aria-controls={`${id}-advanced`}
              onClick={() => setAdvancedOpen(!advancedOpen)}
            >
              <svg
                className={styles.filterIcon}
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                aria-hidden="true"
              >
                <path d="M4 7h9m4 0h3M4 17h3m4 0h9M13 4v6M7 14v6" />
              </svg>
              <span>{tr("Advanced filters")}</span>
              {rangeActive > 0 && (
                <span className={styles.count}>{rangeActive}</span>
              )}
              <svg
                className={styles.chevron}
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
          )}
        </div>
        {visibleMetrics.length > 0 && (
          <div
            id={`${id}-advanced`}
            className={styles.ranges}
            hidden={!advancedOpen}
          >
            {visibleMetrics.map((metric) => (
              <fieldset
                key={metric}
                className={styles.rangeGroup}
                onFocus={() => setEditingMetric(metric)}
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    setEditingMetric(null);
                }}
              >
                <legend>{metricLabels[metric]}</legend>
                <div className={styles.rangeFields}>
                  {field(metric, "Min")}
                  <span className={styles.rangeSeparator} aria-hidden="true">
                    –
                  </span>
                  {field(metric, "Max")}
                </div>
              </fieldset>
            ))}
          </div>
        )}
        {(!hideStatus || canClear || active.length > 0) && (
          <div className={styles.footer}>
            {active.length > 0 && (
              <ul className={styles.applied} aria-label={tr("Applied filters")}>
                {active.map((key) => (
                  <li key={key}>
                    <button
                      type="button"
                      className={`secondary ${styles.appliedPill}`}
                      onClick={() =>
                        update({ [key]: key === "sort" ? "default" : "" })
                      }
                    >
                      {
                        {
                          q: tr("Search players"),
                          team: tr("Team"),
                          role: tr("Role"),
                          sort: tr("Sort players"),
                          ...rangeLabels,
                        }[key]
                      }
                      {`: ${key === "sort" ? (labels[state.sort as keyof typeof labels] ?? state.sort) : key === "team" ? teamLabels.get(state.team) : key === "role" ? roleLabel(state.role) : state[key]}`}{" "}
                      <span aria-hidden="true">×</span>
                      <span className="sr-only"> {tr("Remove filter")}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {(!hideStatus || canClear) && (
              <div className={styles.status}>
                {!hideStatus && (
                  <p
                    className="muted"
                    role="status"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {waitingForRating
                      ? tr("Loading o!TR ratings…")
                      : `${rows.length} / ${total} ${tr("Players")}`}
                  </p>
                )}
                {canClear && (
                  <button
                    type="button"
                    className={`secondary ${styles.clearBtn}`}
                    onClick={reset}
                  >
                    {tr("Clear filters")}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {grouping && (
        <div className="event-tabs">
          <button
            type="button"
            aria-pressed={state.group === "list"}
            onClick={() => update({ group: "list" })}
          >
            {tr("Registration list")}
          </button>
          <button
            type="button"
            aria-pressed={state.group === "team"}
            onClick={() => update({ group: "team" })}
          >
            {tr("Team groups")}
          </button>
        </div>
      )}
      {errors.length > 0 && (
        <div id={`${id}-errors`} role="alert">
          {errors.includes("rank") && (
            <p>
              {tr(
                "Enter whole global rank numbers of at least 1, with minimum no greater than maximum.",
              )}
            </p>
          )}
          {errors.includes("pp") && (
            <p>
              {tr(
                "Enter nonnegative PP numbers, with minimum no greater than maximum.",
              )}
            </p>
          )}
          {errors.includes("otr") && (
            <p>
              {tr(
                "Enter nonnegative o!TR numbers, with minimum no greater than maximum.",
              )}
            </p>
          )}
          {(errors.includes("sip") || errors.includes("etx")) && (
            <p>
              {tr(
                "Enter valid rating bounds, with minimum no greater than maximum.",
              )}
            </p>
          )}
          {(errors.includes("sort") || errors.includes("filter")) && (
            <p>{tr("Choose valid player filters and sorting.")}</p>
          )}
        </div>
      )}
      {rows.length === 0 && !waitingForRating && (
        <div className="notice">
          <p>
            {total === 0
              ? tr("No public players are available for this season yet.")
              : tr("No players match your search.")}
          </p>
          {canClear && (
            <button type="button" onClick={reset}>
              {tr("Clear filters")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
