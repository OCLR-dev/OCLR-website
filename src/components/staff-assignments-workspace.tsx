"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import type { StaffRole } from "@/lib/staff-role-model";
import { Avatar } from "./avatar";
import { InfoNote } from "./info-note";
import { StaffReadOnlyContext } from "./staff-read-only";
import {
  RevokeRole,
  StaffPublicVisibility,
  StaffRoleForm,
} from "./staff-role-form";
import { EmptyState } from "./ui";
import "./staff-workspace.css";

export type StaffEditionOption = {
  slug: string;
  name: string;
  published: boolean;
};

export type StaffGrantRow = {
  id: string;
  userId: number;
  username: string;
  role: StaffRole;
  editionSlug: string | null;
  aboutPublished: boolean;
  grantedBy: number;
  grantedAt: string;
  revokedAt: string | null;
};

export type StaffAssignmentGroup = {
  key: string;
  userId: number;
  username: string;
  editionSlug: string | null;
  canManage: boolean;
  rows: StaffGrantRow[];
};

const allRoles: StaffRole[] = [
  "admin",
  "developer",
  "mappooler",
  "tester",
  "replayer",
  "referee",
  "streamer",
  "commentator",
  "mapper",
  "designer",
];

function formatUtcStamp(iso: string, locale: string) {
  const date = new Date(iso);
  return `${new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

export function StaffAssignmentsWorkspace({
  selectedEdition,
  editions,
  writeScopes,
  totalGrantCount,
  groups,
  revokedRows,
}: {
  selectedEdition: string;
  editions: StaffEditionOption[];
  writeScopes: string[] | null;
  totalGrantCount: number;
  groups: StaffAssignmentGroup[];
  revokedRows: StaffGrantRow[];
}) {
  const tr = useAppTranslations();
  const roleLabels: Record<StaffRole, string> = {
    admin: tr("Admin"),
    mappooler: tr("Mappooler"),
    tester: tr("Tester"),
    replayer: tr("Replayer"),
    referee: tr("Referee"),
    streamer: tr("Streamer"),
    commentator: tr("Commentator"),
    mapper: tr("mapper"),
    designer: tr("Designer"),
    developer: tr("Developer"),
  };

  const [query, setQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [visibilityFilter, setVisibilityFilter] = useState("");

  const editionMap = new Map(editions.map((e) => [e.slug, e]));
  const scopeName = (slug: string | null) =>
    slug ? (editionMap.get(slug)?.name ?? slug) : tr("Global — all editions");

  const activeRoleCount = groups.reduce((sum, g) => sum + g.rows.length, 0);
  const globalGroupCount = groups.filter((g) => g.editionSlug === null).length;
  const publicRoleCount = groups.reduce(
    (sum, g) => sum + g.rows.filter((r) => r.aboutPublished).length,
    0,
  );
  const privateRoleCount = activeRoleCount - publicRoleCount;

  const roleCounts = new Map<StaffRole, number>();
  for (const g of groups) {
    for (const r of g.rows) {
      roleCounts.set(r.role, (roleCounts.get(r.role) ?? 0) + 1);
    }
  }

  const normalizedQuery = query.trim().toLowerCase();
  const hasFilters = Boolean(
    normalizedQuery || scopeFilter || roleFilter || visibilityFilter,
  );

  const visibleGroups = groups.filter((g) => {
    if (normalizedQuery) {
      const hay = `${g.username} ${g.userId}`.toLowerCase();
      if (!hay.includes(normalizedQuery)) return false;
    }
    if (scopeFilter === "__global__") {
      if (g.editionSlug !== null) return false;
    } else if (scopeFilter) {
      if (g.editionSlug !== scopeFilter) return false;
    }
    if (roleFilter) {
      if (!g.rows.some((r) => r.role === roleFilter)) return false;
    }
    if (visibilityFilter === "public") {
      if (!g.rows.some((r) => r.aboutPublished)) return false;
    } else if (visibilityFilter === "private") {
      if (!g.rows.some((r) => !r.aboutPublished)) return false;
    }
    return true;
  });

  function clearFilters() {
    setQuery("");
    setScopeFilter("");
    setRoleFilter("");
    setVisibilityFilter("");
  }

  function visibilityState(row: StaffGrantRow): {
    state: "public" | "pending" | "private";
    text: string;
  } {
    if (!row.aboutPublished || row.revokedAt) {
      return { state: "private", text: tr("Private") };
    }
    const editionPublished =
      !row.editionSlug || Boolean(editionMap.get(row.editionSlug)?.published);
    return editionPublished
      ? { state: "public", text: tr("Public") }
      : {
          state: "pending",
          text: tr("Hidden until tournament publication"),
        };
  }

  const editionChoices = editions.map((e) => ({ slug: e.slug, name: e.name }));

  return (
    <div className="staff-workspace">
      <section className="staff-kpi-strip" aria-label={tr("Staff summary")}>
        <div className="staff-kpi-card">
          <span className="staff-kpi-label">{tr("Active assignments")}</span>
          <strong className="staff-kpi-value">{groups.length}</strong>
          <span className="staff-kpi-sub">
            {tr("{count} active roles", { count: activeRoleCount })}
          </span>
        </div>
        <div className="staff-kpi-card">
          <span className="staff-kpi-label">{tr("Global staff")}</span>
          <strong className="staff-kpi-value">{globalGroupCount}</strong>
          <span className="staff-kpi-sub">{tr("Global — all editions")}</span>
        </div>
        <div className="staff-kpi-card">
          <span className="staff-kpi-label">{tr("Public on About")}</span>
          <strong className="staff-kpi-value">{publicRoleCount}</strong>
          <span className="staff-kpi-sub">
            {tr("{count} private", { count: privateRoleCount })}
          </span>
        </div>
        <div className="staff-kpi-card">
          <span className="staff-kpi-label">{tr("Revoked history")}</span>
          <strong className="staff-kpi-value">{revokedRows.length}</strong>
          <span className="staff-kpi-sub">{tr("Retained for audit")}</span>
        </div>
      </section>

      <StaffRoleForm
        key={selectedEdition || "all"}
        initialEdition={
          selectedEdition &&
          (!writeScopes || writeScopes.includes(selectedEdition))
            ? selectedEdition
            : ""
        }
        editions={editionChoices}
        scopes={writeScopes}
      />

      <section className="staff-assignments staff-roster-frame">
        <div className="staff-roster-head">
          <h2>{tr("Role assignments")}</h2>
          {groups.length > 0 && (
            <div className="staff-vis-legend" aria-hidden="true">
              <span>
                <span className="staff-vis-dot" data-public="true" />
                {tr("Public")}
              </span>
              <span>
                <span className="staff-vis-dot" data-public="false" />
                {tr("Private")}
              </span>
            </div>
          )}
        </div>

        {groups.length > 0 && (
          <div
            className="staff-filter-bar"
            role="region"
            aria-label={tr("Filter staff assignments")}
          >
            <input
              type="search"
              className="staff-filter-search"
              aria-label={tr("Search username or osu! ID…")}
              placeholder={tr("Search username or osu! ID…")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <select
              className="staff-filter-select"
              aria-label={tr("Filter by scope")}
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
            >
              <option value="">{tr("All scopes")}</option>
              <option value="__global__">{tr("Global — all editions")}</option>
              {editions.map((e) => (
                <option key={e.slug} value={e.slug}>
                  {e.name}
                </option>
              ))}
            </select>
            <select
              className="staff-filter-select"
              aria-label={tr("Filter by role")}
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
            >
              <option value="">{tr("All roles")}</option>
              {allRoles
                .filter((role) => (roleCounts.get(role) ?? 0) > 0)
                .map((role) => (
                  <option key={role} value={role}>
                    {roleLabels[role]} ({roleCounts.get(role)})
                  </option>
                ))}
            </select>
            <select
              className="staff-filter-select"
              aria-label={tr("Filter by visibility")}
              value={visibilityFilter}
              onChange={(e) => setVisibilityFilter(e.target.value)}
            >
              <option value="">{tr("All visibility")}</option>
              <option value="public">{tr("Includes public on About")}</option>
              <option value="private">{tr("Includes private roles")}</option>
            </select>
            <div className="staff-filter-meta">
              <span>
                {hasFilters
                  ? tr("Showing {shown} of {total}", {
                      shown: visibleGroups.length,
                      total: groups.length,
                    })
                  : tr("{count} assignments", { count: groups.length })}
              </span>
              {hasFilters && (
                <button
                  type="button"
                  className="secondary staff-filter-clear"
                  onClick={clearFilters}
                >
                  {tr("Clear filters")}
                </button>
              )}
            </div>
          </div>
        )}

        <div className="staff-roster-list">
          {!totalGrantCount && (
            <EmptyState title={tr("No persistent assignments")}>
              {tr(
                "Bootstrap administrators are configured on the server and do not appear here.",
              )}
            </EmptyState>
          )}

          {groups.length > 0 && visibleGroups.length === 0 && (
            <div className="staff-filtered-empty">
              <p className="muted">
                {tr("No staff assignments match the current filters.")}
              </p>
              <button
                type="button"
                className="secondary"
                onClick={clearFilters}
              >
                {tr("Clear filters")}
              </button>
            </div>
          )}

          {visibleGroups.map((group) => (
            <article className="panel staff-role-group" key={group.key}>
              <header className="staff-role-identity">
                <Avatar osuId={group.userId} username={group.username} />
                <div className="staff-role-identity-details">
                  <div className="staff-identity-topline">
                    <h3>
                      {group.username}
                      <span className="staff-uid-chip"> · {group.userId}</span>
                    </h3>
                    <p
                      className="staff-role-scope"
                      data-global={
                        group.editionSlug === null ? "true" : undefined
                      }
                    >
                      <span className="muted">{tr("Scope")}</span>{" "}
                      <strong>{scopeName(group.editionSlug)}</strong>
                    </p>
                  </div>
                  <p className="staff-role-summary">
                    <span className="muted">{tr("Saved roles")}</span>
                    <span className="staff-role-badges">
                      {group.rows.map((g) => (
                        <strong
                          key={g.id}
                          className="staff-role-badge"
                          data-role={g.role}
                        >
                          <span
                            className="staff-vis-dot"
                            data-public={g.aboutPublished ? "true" : "false"}
                            aria-hidden="true"
                          />
                          <span>{roleLabels[g.role]}</span>
                        </strong>
                      ))}
                    </span>
                  </p>
                </div>
              </header>

              <StaffReadOnlyContext value={!group.canManage}>
                <div className="staff-drawer-stack">
                  <details
                    className="staff-role-editor"
                    aria-label={`${tr("Edit roles")} · ${group.username} · ${group.userId}`}
                  >
                    <summary>{tr("Edit roles")}</summary>
                    <div className="staff-drawer-body">
                      <StaffRoleForm
                        scopes={writeScopes}
                        editions={editionChoices}
                        existing={{
                          userId: group.userId,
                          editionSlug: group.editionSlug,
                          grants: group.rows.map((g) => ({
                            id: g.id,
                            role: g.role,
                          })),
                        }}
                      />
                    </div>
                  </details>
                  <details
                    className="staff-role-publication"
                    aria-label={tr("About visibility and revocation")}
                  >
                    <summary>
                      {tr("About visibility and revocation")} (
                      {group.rows.length})
                    </summary>
                    <div className="staff-drawer-body">
                      <InfoNote>
                        <p className="muted staff-role-help">
                          {tr(
                            "These actions apply to saved roles independently of the role selection above.",
                          )}
                        </p>
                      </InfoNote>
                      {group.rows.map((g) => {
                        const vis = visibilityState(g);
                        return (
                          <div className="staff-role-row" key={g.id}>
                            <div className="staff-role-row-info">
                              <strong
                                className="staff-role-badge"
                                data-role={g.role}
                              >
                                {roleLabels[g.role]}
                              </strong>
                              <p
                                className="muted staff-vis-status"
                                data-vis={vis.state}
                              >
                                {tr("About:")} {vis.text}
                              </p>
                            </div>
                            <div className="staff-role-actions">
                              <StaffPublicVisibility
                                id={g.id}
                                username={group.username}
                                role={g.role}
                                scope={g.editionSlug}
                                published={g.aboutPublished}
                              />
                              <RevokeRole
                                id={g.id}
                                username={group.username}
                                role={g.role}
                                scope={g.editionSlug}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </details>
                </div>
              </StaffReadOnlyContext>
            </article>
          ))}
        </div>
      </section>

      {revokedRows.length > 0 && (
        <details className="staff-revoked-archive">
          <summary>
            {tr("Revoked assignments ({count})", { count: revokedRows.length })}
          </summary>
          <div className="staff-revoked-list">
            {revokedRows.map((g) => (
              <div className="staff-revoked-row" key={g.id}>
                <div className="staff-revoked-identity">
                  <Avatar osuId={g.userId} username={g.username} />
                  <strong>{g.username}</strong>
                  <span className="staff-uid-chip">{g.userId}</span>
                  <span className="staff-role-badge" data-role={g.role}>
                    {roleLabels[g.role]}
                  </span>
                  <span className="staff-role-scope">
                    {scopeName(g.editionSlug)}
                  </span>
                  <span className="staff-revoked-tag">{tr("Revoked")}</span>
                </div>
                <span className="staff-revoked-audit">
                  {tr("Granted by osu! ID ")}
                  {g.grantedBy} {tr(" on")}{" "}
                  <time dateTime={g.grantedAt}>
                    {formatUtcStamp(g.grantedAt, tr.locale)}
                  </time>
                </span>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
