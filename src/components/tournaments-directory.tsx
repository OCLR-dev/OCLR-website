"use client";

import Link from "next/link";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { EmptyState } from "./ui";
import "./tournaments-directory.css";

export type TournamentDirectoryLink = {
  href: string;
  label: string;
  group: string;
  exact: boolean;
};

export type TournamentDirectoryRow = {
  slug: string;
  name: string;
  season: string | null;
  status: string;
  published: boolean;
  registrationState: string;
  registrationLabel: string;
  registrationWindow: string;
  updatedLabel: string;
  links: TournamentDirectoryLink[];
};

const ongoingLinkOrder = [
  "/matches",
  "/mappools",
  "/mappool-workbench",
  "/teams",
  "/streaming",
  "/registrations",
  "/settings",
  "/rounds",
  "/draft",
  "/captains",
  "/awards",
  "/pickem",
];

const archiveLinkOrder = [
  "/archive",
  "/statistics",
  "/mappools",
  "/matches",
  "/settings",
];

function selectQuickLinks(
  slug: string,
  links: TournamentDirectoryLink[],
  priority: string[],
  limit: number,
) {
  const prefix = `/admin/tournaments/${slug}`;
  const candidates = links.filter((link) => !link.exact);
  const rank = (href: string) => {
    const suffix = href.startsWith(prefix) ? href.slice(prefix.length) : href;
    const index = priority.indexOf(suffix);
    return index === -1 ? priority.length : index;
  };
  return [...candidates]
    .sort((a, b) => rank(a.href) - rank(b.href))
    .slice(0, limit);
}

export function TournamentsDirectory({
  rows,
  canCreate,
  initialQuery = "",
  initialVisibility = "",
}: {
  rows: TournamentDirectoryRow[];
  canCreate: boolean;
  initialQuery?: string;
  initialVisibility?: string;
}) {
  const tr = useAppTranslations();
  const [query, setQuery] = useState(initialQuery);
  const [visibility, setVisibility] = useState(
    initialVisibility === "published" || initialVisibility === "draft"
      ? initialVisibility
      : "",
  );
  const [statusFilter, setStatusFilter] = useState<
    "" | "ongoing" | "completed"
  >("");

  const normalizedQuery = query.trim().toLowerCase();
  const hasFilters = Boolean(normalizedQuery || visibility || statusFilter);

  const totalOngoing = rows.filter(
    (r) => r.status !== "completed" || !r.published,
  ).length;
  const totalDrafts = rows.filter((r) => !r.published).length;
  const totalCompleted = rows.filter(
    (r) => r.status === "completed" && r.published,
  ).length;

  const filtered = rows.filter((r) => {
    if (
      normalizedQuery &&
      !`${r.name} ${r.slug} ${r.season ?? ""}`
        .toLowerCase()
        .includes(normalizedQuery)
    ) {
      return false;
    }
    if (visibility === "published" && !r.published) return false;
    if (visibility === "draft" && r.published) return false;
    const isArchive = r.status === "completed" && r.published;
    if (statusFilter === "ongoing" && isArchive) return false;
    if (statusFilter === "completed" && !isArchive) return false;
    return true;
  });

  const ongoing = filtered.filter(
    (r) => r.status !== "completed" || !r.published,
  );
  const completed = filtered.filter(
    (r) => r.status === "completed" && r.published,
  );

  function clearFilters() {
    setQuery("");
    setVisibility("");
    setStatusFilter("");
  }

  function registrationTone(state: string) {
    if (state === "open") return "ok";
    if (state === "paused" || state === "unavailable") return "warn";
    if (state === "upcoming") return "info";
    return undefined;
  }

  return (
    <div className="tournaments-workspace">
      <section
        className="tournaments-kpi-strip"
        aria-label={tr("Tournament overview")}
      >
        <div className="tournaments-kpi-card">
          <span className="tournaments-kpi-label">
            {tr("Assigned editions")}
          </span>
          <strong className="tournaments-kpi-value">{rows.length}</strong>
          <span className="tournaments-kpi-sub">
            {tr("Authorized workspaces")}
          </span>
        </div>
        <div className="tournaments-kpi-card">
          <span className="tournaments-kpi-label">
            {tr("Active & upcoming")}
          </span>
          <strong className="tournaments-kpi-value">{totalOngoing}</strong>
          <span className="tournaments-kpi-sub">
            {tr("Pinned with quick shortcuts")}
          </span>
        </div>
        <div className="tournaments-kpi-card">
          <span className="tournaments-kpi-label">{tr("Private drafts")}</span>
          <strong className="tournaments-kpi-value">{totalDrafts}</strong>
          <span className="tournaments-kpi-sub">
            {tr("Hidden from public pages")}
          </span>
        </div>
        <div className="tournaments-kpi-card">
          <span className="tournaments-kpi-label">
            {tr("Completed editions")}
          </span>
          <strong className="tournaments-kpi-value">{totalCompleted}</strong>
          <span className="tournaments-kpi-sub">
            {tr("Archived tournament records")}
          </span>
        </div>
      </section>

      <section
        className="tournaments-command-bar"
        aria-label={tr("Filter tournaments")}
      >
        <div className="tournaments-filter-controls">
          <input
            type="search"
            className="tournaments-search-input"
            aria-label={tr("Search tournaments")}
            placeholder={tr("Search name, slug, or season…")}
            maxLength={100}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div
            className="tournaments-vis-pills"
            role="group"
            aria-label={tr("Visibility")}
          >
            {(
              [
                ["", tr("All")],
                ["published", tr("Published")],
                ["draft", tr("Draft")],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value || "all"}
                type="button"
                aria-pressed={visibility === value}
                onClick={() => setVisibility(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <select
            className="tournaments-status-select"
            aria-label={tr("Filter by status")}
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "" | "ongoing" | "completed")
            }
          >
            <option value="">{tr("All statuses")}</option>
            <option value="ongoing">{tr("Active & upcoming")}</option>
            <option value="completed">{tr("Completed editions")}</option>
          </select>
        </div>
        <div className="tournaments-command-right">
          {hasFilters && (
            <>
              <span className="small muted">
                {tr("Showing {shown} of {total}", {
                  shown: filtered.length,
                  total: rows.length,
                })}
              </span>
              <button
                type="button"
                className="secondary tournaments-clear-btn"
                onClick={clearFilters}
              >
                {tr("Clear filters")}
              </button>
            </>
          )}
          {canCreate && (
            <Link
              className="button primary tournaments-create-btn"
              href="/admin/tournaments/new"
            >
              {tr("Create tournament")}
            </Link>
          )}
        </div>
      </section>

      {ongoing.length > 0 && (
        <section
          className="tournaments-section"
          aria-labelledby="tournaments-ongoing-heading"
        >
          <div className="tournaments-section-head">
            <h2 id="tournaments-ongoing-heading">
              <span>{tr("Active & upcoming tournaments")}</span>
              <span className="tournaments-count-chip">{ongoing.length}</span>
            </h2>
          </div>
          <div className="tournaments-featured-grid">
            {ongoing.map((r) => {
              const accent = !r.published
                ? "draft"
                : r.status === "active"
                  ? "active"
                  : "upcoming";
              const shortcuts = selectQuickLinks(
                r.slug,
                r.links,
                ongoingLinkOrder,
                6,
              );
              return (
                <article
                  className="panel tournaments-featured-card"
                  data-accent={accent}
                  key={r.slug}
                >
                  <div className="tournaments-card-top">
                    <div className="tournaments-card-identity">
                      <div className="tournaments-card-eyebrow">
                        <span className="tournaments-pill" data-tone="season">
                          {r.season
                            ? tr("Season {value0}", { value0: r.season })
                            : r.slug}
                        </span>
                        <span className="tournaments-slug">/{r.slug}</span>
                      </div>
                      <h2>{r.name}</h2>
                    </div>
                    <div className="tournaments-card-badges">
                      <span
                        className="tournaments-pill"
                        data-tone={r.published ? "ok" : "warn"}
                      >
                        <span
                          className="tournaments-status-dot"
                          aria-hidden="true"
                        />
                        {r.published ? tr("Published") : tr("Draft")}
                      </span>
                      <span
                        className="tournaments-pill"
                        data-tone={r.status === "active" ? "ok" : "info"}
                      >
                        {tr(r.status)}
                      </span>
                    </div>
                  </div>
                  <dl className="tournaments-meta-strip">
                    <div className="tournaments-meta-cell">
                      <dt>{tr("Registration")}</dt>
                      <dd>
                        <span
                          className="tournaments-pill"
                          data-tone={registrationTone(r.registrationState)}
                        >
                          {r.registrationLabel}
                        </span>
                      </dd>
                    </div>
                    <div className="tournaments-meta-cell">
                      <dt>{tr("Opens / closes")}</dt>
                      <dd>{r.registrationWindow}</dd>
                    </div>
                    <div className="tournaments-meta-cell">
                      <dt>{tr("Last modified")}</dt>
                      <dd>{r.updatedLabel}</dd>
                    </div>
                  </dl>
                  <div className="tournaments-card-footer">
                    <div className="tournaments-quick-links">
                      {shortcuts.map((link) => (
                        <Link
                          key={link.href}
                          className="tournaments-quick-chip"
                          href={link.href}
                        >
                          {tr(link.label)}
                        </Link>
                      ))}
                    </div>
                    <Link
                      className="button primary tournaments-open-btn"
                      href={`/admin/tournaments/${r.slug}`}
                    >
                      {tr("Open tournament")}
                      <span className="sr-only"> {r.name}</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {completed.length > 0 && (
        <section
          className="tournaments-section"
          aria-labelledby="tournaments-completed-heading"
        >
          <div className="tournaments-section-head">
            <h2 id="tournaments-completed-heading">
              <span>{tr("Completed editions")}</span>
              <span className="tournaments-count-chip">{completed.length}</span>
            </h2>
          </div>
          <div className="tournaments-archive-grid">
            {completed.map((r) => {
              const shortcuts = selectQuickLinks(
                r.slug,
                r.links,
                archiveLinkOrder,
                3,
              );
              return (
                <article
                  className="panel tournaments-archive-card"
                  key={r.slug}
                >
                  <div className="tournaments-archive-top">
                    <div className="tournaments-archive-head">
                      <span className="tournaments-pill" data-tone="season">
                        {r.season ? `S${r.season}` : r.slug}
                      </span>
                      <span className="tournaments-pill">
                        {r.published ? tr("Published") : tr("Draft")} ·{" "}
                        {tr(r.status)}
                      </span>
                    </div>
                    <h2>{r.name}</h2>
                    <div className="tournaments-archive-meta">
                      <span className="tournaments-slug">/{r.slug}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {tr("Last modified")}: {r.updatedLabel}
                      </span>
                    </div>
                  </div>
                  <div className="tournaments-archive-foot">
                    <div className="tournaments-quick-links">
                      {shortcuts.map((link) => (
                        <Link
                          key={link.href}
                          className="tournaments-quick-chip"
                          href={link.href}
                        >
                          {tr(link.label)}
                        </Link>
                      ))}
                    </div>
                    <Link
                      className="button secondary tournaments-open-btn"
                      href={`/admin/tournaments/${r.slug}`}
                    >
                      {tr("Open tournament")}
                      <span className="sr-only"> {r.name}</span>
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {filtered.length === 0 && (
        <EmptyState title={tr("No matching tournaments")}>
          {hasFilters ? (
            <button type="button" className="secondary" onClick={clearFilters}>
              {tr("Clear filters")}
            </button>
          ) : canCreate ? (
            tr("Create a private edition to begin, or clear the filters.")
          ) : (
            tr(
              "Your authorized tournament workspaces will appear here when assigned.",
            )
          )}
        </EmptyState>
      )}
    </div>
  );
}
