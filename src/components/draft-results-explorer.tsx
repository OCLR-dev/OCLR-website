"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { Avatar } from "./avatar";
import { DraftTierBadge } from "./draft-tier-badge";
import styles from "./draft-results.module.css";

const teamColorPalette = [
  "#7c3aed",
  "#2563eb",
  "#db2777",
  "#0d9488",
  "#d97706",
  "#4f46e5",
  "#e11d48",
  "#059669",
  "#9333ea",
  "#0284c7",
  "#ea580c",
  "#65a30d",
];

export type DraftExplorerMember = {
  osuId: number;
  username: string;
  href: string;
  tier?: number;
  roleLabel?: string;
};

export type DraftExplorerRoster = {
  teamId: string;
  teamName: string;
  teamHref?: string;
  active?: boolean;
  members: DraftExplorerMember[];
};

export type DraftExplorerPick = {
  id: string;
  round?: number;
  position: number;
  player: { osuId: number; username: string };
  playerHref: string;
  teamId: string;
  teamName: string;
  teamHref?: string;
};

export type DraftExplorerTierGroup = {
  key: string;
  title: string;
  tier?: number;
  members: (DraftExplorerMember & {
    teamId?: string;
    teamName?: string;
    teamHref?: string;
  })[];
};

export type DraftExplorerPoolPlayer = {
  osuId: number;
  username: string;
  href: string;
};

export type DraftExplorerStatus = {
  label: string;
  tone: "complete" | "live" | "pending";
  isActiveTurn?: boolean;
  turnHeading?: string;
  turnCaptain?: string;
  turnIndex?: number;
  turnCount?: number;
  connectionText?: string;
  connected?: boolean;
  recordingUrl?: string;
};

type ViewTab = "rosters" | "picks" | "pool";

export function DraftResultsExplorer({
  rosters,
  picks = [],
  tierGroups,
  pool,
  status,
  defaultTab = "rosters",
}: {
  rosters: DraftExplorerRoster[];
  picks?: DraftExplorerPick[];
  tierGroups?: DraftExplorerTierGroup[];
  pool?: DraftExplorerPoolPlayer[];
  status?: DraftExplorerStatus;
  defaultTab?: "rosters" | "picks";
}) {
  const tr = useAppTranslations();
  const hasRosters = rosters.length > 0;
  const hasTierGroups = Boolean(tierGroups && tierGroups.length > 0);
  const hasPool = Boolean(pool && pool.length > 0);
  const initialTab: ViewTab =
    defaultTab === "rosters" && hasRosters ? "rosters" : "picks";

  const [tab, setTab] = useState<ViewTab>(initialTab);
  const [query, setQuery] = useState("");
  const [roundFilter, setRoundFilter] = useState<string>("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");

  const teamColors = useMemo(() => {
    const map = new Map<string, string>();
    const ids = new Set<string>();
    for (const r of rosters) ids.add(r.teamId);
    for (const p of picks) ids.add(p.teamId);
    let idx = 0;
    for (const id of ids) {
      map.set(id, teamColorPalette[idx % teamColorPalette.length]);
      idx += 1;
    }
    return map;
  }, [rosters, picks]);

  const teamOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const r of rosters) seen.set(r.teamId, r.teamName);
    for (const p of picks) {
      if (!seen.has(p.teamId)) seen.set(p.teamId, p.teamName);
    }
    return [...seen.entries()].map(([id, name]) => ({ id, name }));
  }, [rosters, picks]);

  const groupedRounds = useMemo(() => {
    const map = new Map<number | undefined, DraftExplorerPick[]>();
    for (const pick of picks) {
      const bucket = map.get(pick.round) ?? [];
      bucket.push(pick);
      map.set(pick.round, bucket);
    }
    const sorted = [...map.entries()]
      .sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity))
      .map(([round, list]) => ({
        round,
        picks: [...list].sort((a, b) => a.position - b.position),
      }));
    return sorted.map((entry, index) => {
      const prev = index > 0 ? sorted[index - 1] : null;
      const isReversed = Boolean(
        prev &&
          prev.picks.length > 1 &&
          entry.picks.length > 1 &&
          entry.picks[0].teamId === prev.picks[prev.picks.length - 1].teamId,
      );
      return { ...entry, isReversed };
    });
  }, [picks]);

  const roundCount = groupedRounds.filter((r) => r.round !== undefined).length;
  const q = query.trim().toLowerCase();

  const filteredRosters = useMemo(() => {
    if (!q) return rosters;
    return rosters.filter(
      (r) =>
        r.teamName.toLowerCase().includes(q) ||
        r.members.some((m) => m.username.toLowerCase().includes(q)),
    );
  }, [rosters, q]);

  const filteredRounds = useMemo(() => {
    return groupedRounds
      .filter(
        (r) =>
          roundFilter === "all" || String(r.round ?? "unassigned") === roundFilter,
      )
      .map((r) => ({
        ...r,
        picks: r.picks.filter((p) => {
          const teamOk = teamFilter === "all" || p.teamId === teamFilter;
          const qOk =
            !q ||
            p.player.username.toLowerCase().includes(q) ||
            p.teamName.toLowerCase().includes(q);
          return teamOk && qOk;
        }),
      }))
      .filter((r) => r.picks.length > 0);
  }, [groupedRounds, roundFilter, teamFilter, q]);

  const filteredTierGroups = useMemo(() => {
    if (!tierGroups) return [];
    if (!q && teamFilter === "all") return tierGroups;
    return tierGroups
      .map((g) => ({
        ...g,
        members: g.members.filter((m) => {
          const teamOk = teamFilter === "all" || m.teamId === teamFilter;
          const qOk =
            !q ||
            m.username.toLowerCase().includes(q) ||
            (m.teamName?.toLowerCase().includes(q) ?? false);
          return teamOk && qOk;
        }),
      }))
      .filter((g) => g.members.length > 0);
  }, [tierGroups, teamFilter, q]);

  const filteredPool = useMemo(() => {
    if (!pool) return [];
    if (!q) return pool;
    return pool.filter((p) => p.username.toLowerCase().includes(q));
  }, [pool, q]);

  const progressPct =
    status?.turnCount && status.turnCount > 0
      ? Math.min(
          100,
          Math.round(
            (Math.min((status.turnIndex ?? 0) + 1, status.turnCount) /
              status.turnCount) *
              100,
          ),
        )
      : 0;

  const totalTierPlayers = tierGroups
    ? tierGroups.reduce((sum, g) => sum + g.members.length, 0)
    : 0;

  return (
    <div className={styles.explorer}>
      {/* Summary Strip */}
      <section
        className={styles.summaryStrip}
        aria-label={tr("Draft summary")}
      >
        <div className={styles.summaryLeft}>
          {status && (
            <span className={styles.statusPill} data-tone={status.tone}>
              {status.label}
            </span>
          )}
          <div className={styles.summaryStats}>
            {rosters.length > 0 && (
              <span>
                {tr("{count, plural, one {# team} other {# teams}}", {
                  count: rosters.length,
                })}
              </span>
            )}
            {roundCount > 0 && (
              <>
                {rosters.length > 0 && (
                  <span className={styles.summaryDot} aria-hidden="true" />
                )}
                <span>
                  {tr("{count, plural, one {# round} other {# rounds}}", {
                    count: roundCount,
                  })}
                </span>
              </>
            )}
            {!hasTierGroups && (
              <>
                {(rosters.length > 0 || roundCount > 0) && (
                  <span className={styles.summaryDot} aria-hidden="true" />
                )}
                <span>
                  {status?.turnCount
                    ? tr("{picked} / {total} picks", {
                        picked: picks.length,
                        total: status.turnCount,
                      })
                    : tr("{count, plural, one {# pick} other {# picks}}", {
                        count: picks.length,
                      })}
                </span>
              </>
            )}
            {hasPool && pool && (
              <>
                <span className={styles.summaryDot} aria-hidden="true" />
                <span>
                  {tr(
                    "{count, plural, one {# player in pool} other {# players in pool}}",
                    { count: pool.length },
                  )}
                </span>
              </>
            )}
          </div>
        </div>

        {(status?.connectionText || status?.recordingUrl) && (
          <div className={styles.summaryRight}>
            {status.connectionText && (
              <p
                className={styles.connectionStatus}
                role="status"
                data-connected={status.connected}
              >
                {status.connectionText}
              </p>
            )}
            {status.recordingUrl && (
              <a
                className={styles.recordingLink}
                href={status.recordingUrl}
                target="_blank"
                rel="noreferrer"
              >
                {tr("Watch draft recording")} ↗
              </a>
            )}
          </div>
        )}
      </section>

      {/* Live Turn Highlight (only while draft is active / paused / setup) */}
      {status?.isActiveTurn && status.turnHeading && (
        <section
          className={styles.liveTurnBanner}
          aria-label={tr("Current draft turn")}
        >
          <div className={styles.liveTurnLeft}>
            <div className={styles.liveTurnMeta}>
              <span>{status.label}</span>
              {status.turnCaptain && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {tr("Captain {value0}", { value0: status.turnCaptain })}
                  </span>
                </>
              )}
            </div>
            <h2 className={styles.liveTurnHeading}>{status.turnHeading}</h2>
          </div>
          {status.turnCount ? (
            <div className={styles.liveTurnProgress}>
              <span className={styles.liveTurnProgressLabel}>
                {tr("Pick {value0} of {value1}", {
                  value0: Math.min((status.turnIndex ?? 0) + 1, status.turnCount),
                  value1: status.turnCount,
                })}{" "}
                ({progressPct}%)
              </span>
              <div className={styles.liveProgressTrack} aria-hidden="true">
                <div
                  className={styles.liveProgressFill}
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          ) : null}
        </section>
      )}

      {/* Unified View Switcher + Search + Team Filter */}
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label={tr("Draft views")}>
          {hasRosters && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === "rosters"}
              onClick={() => setTab("rosters")}
            >
              <span>{tr("Team rosters")}</span>
              <span className={styles.tabCount}>{rosters.length}</span>
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={tab === "picks"}
            onClick={() => setTab("picks")}
          >
            <span>
              {hasTierGroups ? tr("Tier allocations") : tr("Pick order")}
            </span>
            <span className={styles.tabCount}>
              {hasTierGroups ? totalTierPlayers : picks.length}
            </span>
          </button>
          {hasPool && pool && (
            <button
              type="button"
              role="tab"
              aria-selected={tab === "pool"}
              onClick={() => setTab("pool")}
            >
              <span>{tr("Remaining published pool")}</span>
              <span className={styles.tabCount}>{pool.length}</span>
            </button>
          )}
        </div>

        <div className={styles.filters}>
          <input
            type="search"
            className={styles.searchInput}
            placeholder={tr("Search player or team…")}
            aria-label={tr("Search player or team…")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {tab === "picks" && teamOptions.length > 1 && (
            <select
              className={styles.teamSelect}
              aria-label={tr("Filter by team")}
              value={teamFilter}
              onChange={(event) => setTeamFilter(event.target.value)}
            >
              <option value="all">
                {tr("All teams ({count})", { count: teamOptions.length })}
              </option>
              {teamOptions.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Tab Panel 1: Team Rosters */}
      {hasRosters && (
        <section
          role="tabpanel"
          hidden={tab !== "rosters"}
          aria-label={tr("Team rosters")}
        >
          {filteredRosters.length ? (
            <div className={styles.rostersGrid}>
              {filteredRosters.map((roster) => {
                const dotColor =
                  teamColors.get(roster.teamId) ?? teamColorPalette[0];
                return (
                  <article
                    key={roster.teamId}
                    className={styles.rosterCard}
                    data-active={roster.active || undefined}
                  >
                    <header className={styles.rosterCardHead}>
                      <div className={styles.teamTitleWrap}>
                        <span
                          className={styles.teamDot}
                          style={{ background: dotColor }}
                          aria-hidden="true"
                        />
                        <h3>
                          {roster.teamHref ? (
                            <Link href={roster.teamHref}>{roster.teamName}</Link>
                          ) : (
                            roster.teamName
                          )}
                        </h3>
                      </div>
                      <span
                        className={styles.rosterSize}
                        data-active={roster.active || undefined}
                      >
                        {roster.active
                          ? tr("Picking")
                          : tr("{count, plural, one {# player} other {# players}}", {
                              count: roster.members.length,
                            })}
                      </span>
                    </header>
                    <ul className={styles.rosterMembers} role="list">
                      {roster.members.map((member) => {
                        const matched =
                          Boolean(q) &&
                          member.username.toLowerCase().includes(q);
                        return (
                          <li
                            key={`${roster.teamId}:${member.osuId}:${member.tier ?? member.roleLabel ?? ""}`}
                            className={styles.memberRow}
                            data-captain={member.tier === 0 || undefined}
                            data-match={matched || undefined}
                          >
                            <span
                              className={styles.memberAvatar}
                              aria-hidden="true"
                            >
                              <Avatar
                                osuId={member.osuId}
                                username={member.username}
                              />
                            </span>
                            <Link
                              className={styles.memberName}
                              href={member.href}
                              prefetch={false}
                              title={member.username}
                            >
                              {member.username}
                            </Link>
                            {member.tier !== undefined ? (
                              <DraftTierBadge tier={member.tier} />
                            ) : member.roleLabel ? (
                              <span className={styles.roleFallbackBadge}>
                                {member.roleLabel}
                              </span>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </article>
                );
              })}
            </div>
          ) : (
            <p className={styles.emptyNotice}>
              {tr("No teams or players match your search.")}
            </p>
          )}
        </section>
      )}

      {/* Tab Panel 2: Pick Order (or Final Tiers for legacy archives) */}
      <section
        role="tabpanel"
        hidden={tab !== "picks"}
        aria-label={
          hasTierGroups ? tr("Tier allocations") : tr("Published pick history")
        }
        aria-live={status ? "polite" : undefined}
        aria-relevant={status ? "additions" : undefined}
      >
        {hasTierGroups ? (
          filteredTierGroups.length ? (
            <div className={`archive-draft ${styles.roundsStack}`}>
              {filteredTierGroups.map((group) => (
                <section
                  key={group.key}
                  className={`archive-draft-round ${styles.roundCard}`}
                >
                  <header className={styles.roundCardHeader}>
                    <div className={styles.roundTitleGroup}>
                      <h2>{group.title}</h2>
                      {group.tier !== undefined && (
                        <DraftTierBadge tier={group.tier} />
                      )}
                    </div>
                    <span className={styles.roundMeta}>
                      {tr(
                        "{count, plural, one {# player} other {# players}}",
                        { count: group.members.length },
                      )}
                    </span>
                  </header>
                  <ul className={styles.tierPlayersGrid} role="list">
                    {group.members.map((member) => (
                      <li
                        key={`${group.key}:${member.osuId}`}
                        className={styles.tierPlayerItem}
                      >
                        <span
                          className={styles.pickAvatar}
                          aria-hidden="true"
                        >
                          <Avatar
                            osuId={member.osuId}
                            username={member.username}
                          />
                        </span>
                        <div className={styles.tierPlayerMeta}>
                          <Link
                            className={styles.pickPlayerLink}
                            href={member.href}
                            prefetch={false}
                          >
                            {member.username}
                          </Link>
                          {member.teamName &&
                            (member.teamHref ? (
                              <Link
                                className={styles.tierPlayerTeam}
                                href={member.teamHref}
                              >
                                {member.teamName}
                              </Link>
                            ) : (
                              <span className={styles.tierPlayerTeam}>
                                {member.teamName}
                              </span>
                            ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
            </div>
          ) : (
            <p className={styles.emptyNotice}>
              {tr("No players match your filter.")}
            </p>
          )
        ) : (
          <>
            {groupedRounds.length > 1 && (
              <div
                className={styles.roundPills}
                role="group"
                aria-label={tr("Filter by round")}
              >
                <button
                  type="button"
                  aria-pressed={roundFilter === "all"}
                  onClick={() => setRoundFilter("all")}
                >
                  {tr("All rounds")}
                </button>
                {groupedRounds.map((entry) => {
                  const value = String(entry.round ?? "unassigned");
                  return (
                    <button
                      key={value}
                      type="button"
                      aria-pressed={roundFilter === value}
                      onClick={() => setRoundFilter(value)}
                    >
                      {entry.round === undefined
                        ? tr("Pick history")
                        : tr("Round {round}", { round: entry.round })}
                    </button>
                  );
                })}
              </div>
            )}
            {picks.length === 0 ? (
              <div className="archive-draft">
                <p className={styles.emptyNotice}>
                  {tr("No picks published yet.")}
                </p>
              </div>
            ) : filteredRounds.length ? (
              <div className={`archive-draft ${styles.roundsStack}`}>
                {filteredRounds.map((entry) => (
                  <section
                    key={entry.round ?? "unassigned"}
                    className={`archive-draft-round ${styles.roundCard}`}
                  >
                    <header className={styles.roundCardHeader}>
                      <div className={styles.roundTitleGroup}>
                        <h2>
                          {entry.round === undefined
                            ? tr("Pick history")
                            : tr("Round {round}", { round: entry.round })}
                        </h2>
                        {entry.round !== undefined && (
                          <DraftTierBadge tier={entry.round} />
                        )}
                      </div>
                      <span className={styles.roundMeta}>
                        {entry.round !== undefined && (
                          <>
                            {entry.isReversed
                              ? tr("Reverse snake order")
                              : tr("Forward order")}
                            {" · "}
                          </>
                        )}
                        {tr("{count, plural, one {# pick} other {# picks}}", {
                          count: entry.picks.length,
                        })}
                      </span>
                    </header>
                    <ol
                      className={`archive-draft-picks ${styles.picksGrid}`}
                      role="list"
                    >
                      {entry.picks.map((pick) => {
                        const dotColor =
                          teamColors.get(pick.teamId) ?? teamColorPalette[0];
                        const matched =
                          Boolean(q) ||
                          (teamFilter !== "all" && teamFilter === pick.teamId);
                        return (
                          <li
                            key={pick.id}
                            value={pick.position}
                            className={styles.pickRow}
                            data-match={matched || undefined}
                          >
                            <span
                              className={styles.pickNumber}
                              aria-label={tr("Pick {pick}", {
                                pick: pick.position,
                              })}
                            >
                              {String(pick.position).padStart(2, "0")}
                            </span>
                            <span
                              className={styles.pickAvatar}
                              aria-hidden="true"
                            >
                              <Avatar
                                osuId={pick.player.osuId}
                                username={pick.player.username}
                              />
                            </span>
                            <div className={styles.pickIdentity}>
                              <Link
                                className={styles.pickPlayerLink}
                                href={pick.playerHref}
                                prefetch={false}
                                title={pick.player.username}
                              >
                                {pick.player.username}
                              </Link>
                              <span className={styles.pickMobileTeam}>
                                <span
                                  className={styles.chipDot}
                                  style={{ background: dotColor }}
                                  aria-hidden="true"
                                />
                                {pick.teamHref ? (
                                  <Link href={pick.teamHref}>
                                    {pick.teamName}
                                  </Link>
                                ) : (
                                  <span>{pick.teamName}</span>
                                )}
                              </span>
                            </div>
                            {pick.teamHref ? (
                              <Link
                                className={styles.pickTeamChip}
                                href={pick.teamHref}
                                title={pick.teamName}
                              >
                                <span
                                  className={styles.chipDot}
                                  style={{ background: dotColor }}
                                  aria-hidden="true"
                                />
                                <span className={styles.pickTeamChipText}>
                                  {pick.teamName}
                                </span>
                              </Link>
                            ) : (
                              <span
                                className={styles.pickTeamChip}
                                title={pick.teamName}
                              >
                                <span
                                  className={styles.chipDot}
                                  style={{ background: dotColor }}
                                  aria-hidden="true"
                                />
                                <span className={styles.pickTeamChipText}>
                                  {pick.teamName}
                                </span>
                              </span>
                            )}
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                ))}
              </div>
            ) : (
              <p className={styles.emptyNotice}>
                {tr("No picks match your filter.")}
              </p>
            )}
          </>
        )}
      </section>

      {/* Tab Panel 3: Remaining Published Pool */}
      {hasPool && pool && (
        <section
          role="tabpanel"
          hidden={tab !== "pool"}
          aria-label={tr("Remaining published pool")}
        >
          {filteredPool.length ? (
            <ul className={styles.poolGrid} role="list">
              {filteredPool.map((p) => (
                <li key={p.osuId}>
                  <Link
                    className={styles.poolCard}
                    href={p.href}
                    prefetch={false}
                    title={p.username}
                  >
                    <span className={styles.memberAvatar} aria-hidden="true">
                      <Avatar osuId={p.osuId} username={p.username} />
                    </span>
                    <span className={styles.poolCardName}>{p.username}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.emptyNotice}>
              {tr("No players match your search.")}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
