"use client";

import { InfoNote } from "./info-note";
import { TeamAvatar } from "./team-avatar";
import { useAppTranslations } from "@/i18n/shared";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "./pending-link";
import type { BracketDisplay, ResolvedMatch } from "@/lib/bracket-model";
import {
  buildConnectorPaths,
  orderLaneRoundMatches,
  type ConnectorMeasurement,
  type ConnectorPath,
} from "@/lib/bracket-connectors";
import { bracketRouting } from "@/lib/bracket-routing";
import { doubleBracketMatches } from "@/lib/double-bracket-adapter";

type Round = BracketDisplay["groups"][number]["rounds"][number];
type DisplayMatch = Round["matches"][number];

const REDUNDANT_LANE_NOTES = new Set([
  "winners bracket",
  "losers bracket",
  "winners bracket final",
  "losers bracket final",
  "grand final",
]);

function teamTrackingKey(slot: DisplayMatch["slots"][number]): string | null {
  if (slot.teamId) return `id:${slot.teamId}`;
  if (slot.kind === "team" && slot.label.trim()) {
    return `name:${slot.label.trim()}`;
  }
  return null;
}

export function BracketColumns({
  bracket,
  renderMatch,
  teamUrls,
  captainIds,
  hideGroupTabs = false,
}: {
  bracket: Pick<BracketDisplay, "editionSlug" | "groups">;
  hideGroupTabs?: boolean;
  teamUrls?: Record<string, string>;
  captainIds?: ReadonlyMap<string, number>;
  renderMatch?: (match: ResolvedMatch) => ReactNode;
}) {
  const tr = useAppTranslations();

  const [groupId, setGroup] = useState(bracket.groups[0].id);
  const [showAllDrops, setShowAllDrops] = useState(false);
  const [selectedTeamKey, setSelectedTeamKey] = useState("");
  const [hoveredMatchId, setHoveredMatchId] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{
    width: number;
    height: number;
    paths: ConnectorPath[];
  }>({ width: 0, height: 0, paths: [] });

  const group =
    bracket.groups.find((g) => g.id === groupId) ?? bracket.groups[0];
  const flat = group.layout === "grid";
  const showSources = group.showAdvancement === true;
  const double = showSources && !flat ? doubleBracketMatches(group) : null;
  const grandFinal = double?.upper.find((match) => !match.nextMatchId);
  const separateLanes = grandFinal !== undefined;
  const lanes =
    double && grandFinal
      ? [
          {
            id: "upper" as const,
            label: tr("Winners bracket"),
            matches: double.upper.filter((match) => match.id !== grandFinal.id),
          },
          {
            id: "lower" as const,
            label: tr("Losers bracket"),
            matches: double.lower,
          },
          {
            id: "final" as const,
            label: tr("Grand final"),
            matches: [grandFinal],
          },
        ]
      : null;

  const allMatches = useMemo(
    () => group.rounds.flatMap((round) => round.matches),
    [group],
  );
  const matchLabels = useMemo(
    () => new Map(allMatches.map((match) => [match.id, match.label])),
    [allMatches],
  );

  const routingEdges = useMemo(() => {
    if (flat) return [];
    if (showSources) return bracketRouting(group).edges;
    return group.rounds.flatMap((round) =>
      round.matches.flatMap((match) =>
        match.slots.flatMap((slot, targetSlot) =>
          slot.sourceMatchId
            ? [
                {
                  id: `${match.id}:${targetSlot}`,
                  sourceId: slot.sourceMatchId,
                  sourceSlot: null as 0 | 1 | null,
                  targetId: match.id,
                  targetSlot,
                  kind: "appearance" as const,
                },
              ]
            : [],
        ),
      ),
    );
  }, [flat, group, showSources]);

  const hasDropEdges = useMemo(
    () => routingEdges.some((edge) => edge.kind === "loser"),
    [routingEdges],
  );

  const trackableTeams = useMemo(() => {
    if (flat) return [];
    const byKey = new Map<string, string>();
    for (const match of allMatches) {
      for (const slot of match.slots) {
        const key = teamTrackingKey(slot);
        if (key && !byKey.has(key)) {
          byKey.set(key, slot.label);
        }
      }
    }
    return [...byKey.entries()].map(([key, label]) => ({ key, label }));
  }, [allMatches, flat]);

  const activeTeamKey = trackableTeams.some((t) => t.key === selectedTeamKey)
    ? selectedTeamKey
    : "";

  const localizedLaneNotes = useMemo(() => {
    const entries = new Set(REDUNDANT_LANE_NOTES);
    for (const label of [
      tr("Winners bracket"),
      tr("Losers bracket"),
      tr("Winners bracket final"),
      tr("Losers bracket final"),
      tr("Grand final"),
    ]) {
      entries.add(label.trim().toLocaleLowerCase());
    }
    return entries;
  }, [tr]);

  const { activeMatchIds, activeEdgeIds, hasFocus } = useMemo(() => {
    if (flat) {
      return {
        activeMatchIds: new Set<string>(),
        activeEdgeIds: new Set<string>(),
        hasFocus: false,
      };
    }
    if (activeTeamKey) {
      const matches = new Set<string>();
      for (const match of allMatches) {
        if (match.slots.some((slot) => teamTrackingKey(slot) === activeTeamKey)) {
          matches.add(match.id);
        }
      }
      const edges = new Set<string>();
      for (const edge of routingEdges) {
        if (matches.has(edge.sourceId) && matches.has(edge.targetId)) {
          edges.add(edge.id);
        }
      }
      return {
        activeMatchIds: matches,
        activeEdgeIds: edges,
        hasFocus: matches.size > 0,
      };
    }
    if (hoveredMatchId) {
      const matches = new Set<string>([hoveredMatchId]);
      const edges = new Set<string>();
      for (const edge of routingEdges) {
        if (
          edge.sourceId === hoveredMatchId ||
          edge.targetId === hoveredMatchId
        ) {
          edges.add(edge.id);
          matches.add(edge.sourceId);
          matches.add(edge.targetId);
        }
      }
      return {
        activeMatchIds: matches,
        activeEdgeIds: edges,
        hasFocus: true,
      };
    }
    return {
      activeMatchIds: new Set<string>(),
      activeEdgeIds: new Set<string>(),
      hasFocus: false,
    };
  }, [activeTeamKey, allMatches, flat, hoveredMatchId, routingEdges]);

  useEffect(() => {
    const node = frame.current;
    if (!node || flat) return;
    const observer = new ResizeObserver(() => {
      const origin = node.getBoundingClientRect();
      const computedGap = parseFloat(getComputedStyle(node).columnGap);
      const columnGap =
        Number.isFinite(computedGap) && computedGap > 0 ? computedGap : 48;
      const upperLane = node.querySelector<HTMLElement>(".bracket-lane-upper");
      const lowerLane = node.querySelector<HTMLElement>(".bracket-lane-lower");
      const corridorMidY =
        separateLanes && upperLane && lowerLane
          ? (upperLane.getBoundingClientRect().bottom -
              origin.top +
              (lowerLane.getBoundingClientRect().top - origin.top)) /
            2
          : null;

      const cards = new Map(
        [...node.querySelectorAll<HTMLElement>("[data-match-id]")].map((el) => [
          el.dataset.matchId!,
          el,
        ]),
      );

      const measurements: ConnectorMeasurement[] = [];
      for (const edge of routingEdges) {
        const source = cards.get(edge.sourceId);
        const target = cards
          .get(edge.targetId)
          ?.querySelectorAll("[data-bracket-slot]")[edge.targetSlot];
        if (!source || !target) continue;

        const sourceSlots = source.querySelectorAll("[data-bracket-slot]");
        let sourceAnchor: Element = source;
        if (edge.sourceSlot !== null && sourceSlots[edge.sourceSlot]) {
          sourceAnchor = sourceSlots[edge.sourceSlot];
        } else if (separateLanes && sourceSlots.length >= 2) {
          // Separate winner and loser exits vertically on pending matches so
          // solid and dashed lines never overlap leaving the source card.
          sourceAnchor =
            edge.kind === "loser" ? sourceSlots[1] : sourceSlots[0];
        }

        const a = sourceAnchor.getBoundingClientRect();
        const b = target.getBoundingClientRect();
        const sBox = source.getBoundingClientRect();
        measurements.push({
          id: edge.id,
          sourceId: edge.sourceId,
          targetId: edge.targetId,
          drop: edge.kind === "loser",
          x1: sBox.right - origin.left,
          y1: a.top + a.height / 2 - origin.top,
          x2: b.left - origin.left,
          y2: b.top + b.height / 2 - origin.top,
        });
      }

      const paths = buildConnectorPaths(measurements, {
        separateLanes,
        columnGap,
        corridorMidY,
      });
      setLines({ width: node.scrollWidth, height: node.scrollHeight, paths });
    });
    observer.observe(node);
    if (separateLanes) {
      node
        .querySelectorAll("[data-match-id]")
        .forEach((card) => observer.observe(card));
    }
    return () => observer.disconnect();
  }, [flat, routingEdges, separateLanes, showAllDrops]);

  function scrollToLane(laneId: "upper" | "lower" | "final") {
    const laneEl = frame.current?.querySelector<HTMLElement>(
      `.bracket-lane-${laneId}`,
    );
    laneEl?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }

  function resolveVisibleNote(match: DisplayMatch): string | null {
    if (!match.note) return null;
    if (separateLanes) {
      const normalized = match.note.trim().toLocaleLowerCase();
      if (localizedLaneNotes.has(normalized)) return null;
    }
    return match.note;
  }

  function renderRound(round: Round, lane?: string, column?: number) {
    const headingId = `round-${group.id}-${lane ? `${lane}-` : ""}${round.id}`;
    // An archived stage can span several columns with the same heading.
    // Include their match codes so each region has a distinct name.
    const labelledBy = group.rounds.some(
      (other) => other.id !== round.id && other.label === round.label,
    )
      ? [headingId, ...round.matches.map((match) => `match-${match.id}`)].join(
          " ",
        )
      : headingId;
    return (
      <section
        className="bracket-round"
        key={round.id}
        style={column ? { gridColumn: column } : undefined}
        aria-labelledby={lane === "final" ? undefined : labelledBy}
      >
        {lane === undefined ? (
          <h2 id={headingId}>{round.label}</h2>
        ) : lane !== "final" ? (
          <p className="bracket-round-label" id={headingId}>
            {round.label}
          </p>
        ) : null}
        <div className="round-matches">
          {round.matches.map((match) => {
            const groupTag =
              match.groupLabel &&
              !match.label
                .trim()
                .toLocaleLowerCase()
                .startsWith(match.groupLabel.trim().toLocaleLowerCase())
                ? match.groupLabel.trim()
                : null;
            const visibleNote = resolveVisibleNote(match);
            const statusTone =
              match.statusTone ??
              (match.status === "completed" ? "completed" : "pending");
            const isActive = !flat && activeMatchIds.has(match.id);
            const showLaneDot =
              match.groupTone === undefined && !flat && lane !== undefined;

            return (
              <article
                data-match-id={match.id}
                data-group-tone={match.groupTone}
                data-active={isActive ? "true" : undefined}
                className="match-card"
                key={match.id}
                aria-labelledby={`match-${match.id}`}
                onMouseEnter={
                  !flat && !activeTeamKey
                    ? () => setHoveredMatchId(match.id)
                    : undefined
                }
                onMouseLeave={
                  !flat && !activeTeamKey
                    ? () =>
                        setHoveredMatchId((current) =>
                          current === match.id ? null : current,
                        )
                    : undefined
                }
                onFocus={
                  !flat && !activeTeamKey
                    ? () => setHoveredMatchId(match.id)
                    : undefined
                }
                onBlur={
                  !flat && !activeTeamKey
                    ? (event) => {
                        if (
                          !event.currentTarget.contains(
                            event.relatedTarget as Node | null,
                          )
                        ) {
                          setHoveredMatchId((current) =>
                            current === match.id ? null : current,
                          );
                        }
                      }
                    : undefined
                }
              >
                {renderMatch ? (
                  renderMatch(match)
                ) : (
                  <>
                    <div className="match-meta">
                      <div className="match-meta-title">
                        {match.groupTone !== undefined && (
                          <span className="group-swatch" aria-hidden="true" />
                        )}
                        {showLaneDot && (
                          <span
                            className="bracket-lane-dot"
                            aria-hidden="true"
                          />
                        )}
                        {groupTag && (
                          <span className="match-group-tag">{groupTag}</span>
                        )}
                        <h3 id={`match-${match.id}`}>{match.label}</h3>
                      </div>
                      <span
                        className="match-status"
                        data-status-tone={statusTone}
                      >
                        {match.statusLabel ??
                          (match.status === "completed"
                            ? tr("Completed")
                            : tr("Pending"))}
                      </span>
                    </div>
                    {match.slots.map((slot, index) => {
                      const value0 =
                        showSources && slot.sourceMatchId
                          ? matchLabels.get(slot.sourceMatchId)
                          : undefined;
                      const source =
                        value0 && slot.kind === "winner"
                          ? tr("Winner of match {value0}", { value0 })
                          : value0 && slot.kind === "loser"
                            ? tr("Loser of match {value0}", { value0 })
                            : slot.groupSeed;
                      const isTeamFocused =
                        !flat &&
                        activeTeamKey !== "" &&
                        teamTrackingKey(slot) === activeTeamKey;
                      const showDropOriginBadge =
                        separateLanes &&
                        showSources &&
                        slot.kind === "loser" &&
                        Boolean(value0) &&
                        Boolean(slot.teamId);

                      return (
                        <div
                          key={index}
                          data-bracket-slot
                          data-team-focus={isTeamFocused ? "true" : undefined}
                          className={`match-slot ${match.winnerSlot === index ? "match-winner" : match.status === "completed" && match.winnerSlot !== null ? "match-loser" : ""}`}
                        >
                          <span className="match-slot-main">
                            {slot.teamId ? (
                              <Link
                                className="match-team-link"
                                href={
                                  teamUrls?.[slot.teamId] ??
                                  `/tournaments/${bracket.editionSlug}/teams/${slot.teamId}`
                                }
                              >
                                <TeamAvatar
                                  team={{
                                    id: slot.teamId,
                                    name: slot.label,
                                    avatarKey: captainIds ? undefined : slot.avatarKey,
                                    captainId: captainIds?.get(slot.teamId),
                                  }}
                                />
                                <span
                                  className="match-team-name"
                                  title={slot.label}
                                >
                                  {slot.label}
                                </span>
                              </Link>
                            ) : value0 && source ? (
                              <span
                                className="match-slot-tbd"
                                title={source}
                              >
                                <span
                                  className={`match-source-arrow${slot.kind === "loser" ? " is-drop" : ""}`}
                                  aria-hidden="true"
                                >
                                  {slot.kind === "loser" ? "↘" : "↗"}
                                </span>
                                <span>{source}</span>
                              </span>
                            ) : (
                              <span
                                className={
                                  slot.kind === "tba" || slot.kind === "bye"
                                    ? "match-slot-tbd"
                                    : "match-team-name"
                                }
                                title={slot.label}
                              >
                                {slot.label}
                              </span>
                            )}
                            {slot.groupSeed && (
                              <span className="match-seed-chip">
                                {slot.groupSeed}
                              </span>
                            )}
                            {showDropOriginBadge && value0 && (
                              <span
                                className="match-drop-origin"
                                aria-hidden="true"
                                title={source}
                              >
                                ↘ {value0}
                              </span>
                            )}
                            {match.winnerSlot === index && (
                              <span className="sr-only">
                                {" "}
                                {tr(" (winner)")}
                              </span>
                            )}
                            {source &&
                              (slot.teamId || !value0) &&
                              source !== slot.groupSeed && (
                                <span className="sr-only">{source}</span>
                              )}
                          </span>
                          <strong
                            className="match-score"
                            aria-label={tr("Score {value0}", {
                              value0: match.scores[index] ?? "unreported",
                            })}
                          >
                            {match.scores[index] ?? "—"}
                          </strong>
                        </div>
                      );
                    })}
                    {visibleNote && (
                      <p className="match-note">{visibleNote}</p>
                    )}
                    {(match.detailsUrl || match.scheduledTime) && (
                      <p
                        className={
                          match.scheduledTime
                            ? "match-note match-schedule"
                            : "match-note"
                        }
                      >
                        {match.scheduledTime && (
                          <time>{match.scheduledTime}</time>
                        )}
                        {match.detailsUrl && (
                          <Link className="text-link" href={match.detailsUrl}>
                            {tr("Match details")}
                          </Link>
                        )}
                      </p>
                    )}
                  </>
                )}
              </article>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <>
      {!renderMatch && !hideGroupTabs && (
        <div
          className="bracket-tabs"
          role="group"
          aria-label={tr("Bracket sections")}
        >
          {bracket.groups.map((g) => (
            <button
              key={g.id}
              type="button"
              className={g.id === group.id ? "" : "secondary"}
              aria-pressed={g.id === group.id}
              onClick={() => setGroup(g.id)}
            >
              {g.label}
            </button>
          ))}
        </div>
      )}
      {!flat && renderMatch && (
        <InfoNote>
          {" "}
          <p className="muted small">
            {tr(
              "Scroll across rounds. Switch to Schedule for a chronological list.",
            )}
          </p>
        </InfoNote>
      )}
      {!flat &&
        !renderMatch &&
        (separateLanes || trackableTeams.length >= 2) && (
          <div className="bracket-toolbar">
            <div className="bracket-toolbar-group">
              {lanes && (
                <div
                  className="bracket-lane-jumps"
                  role="group"
                  aria-label={tr("Bracket sections")}
                >
                  {lanes.map((lane) => (
                    <button
                      key={lane.id}
                      type="button"
                      className={`bracket-jump-btn bracket-jump-${lane.id}`}
                      onClick={() => scrollToLane(lane.id)}
                    >
                      <span
                        className="bracket-lane-dot"
                        aria-hidden="true"
                      />
                      <span>{lane.label}</span>
                    </button>
                  ))}
                </div>
              )}
              {separateLanes && hasDropEdges && (
                <div className="bracket-legend" aria-hidden="true">
                  <span className="bracket-legend-item">
                    <span className="bracket-legend-line is-win" />
                    <span>{tr("Winner advances")}</span>
                  </span>
                  <span className="bracket-legend-item">
                    {showAllDrops ? (
                      <span className="bracket-legend-line is-drop" />
                    ) : (
                      <span className="bracket-legend-pill">↘</span>
                    )}
                    <span>{tr("Drops to losers")}</span>
                  </span>
                </div>
              )}
            </div>
            <div className="bracket-toolbar-group">
              {trackableTeams.length >= 2 && (
                <label className="bracket-team-tracker">
                  <span>{tr("Track team")}</span>
                  <select
                    value={activeTeamKey}
                    onChange={(event) => {
                      setSelectedTeamKey(event.target.value);
                      setHoveredMatchId(null);
                    }}
                  >
                    <option value="">{tr("All teams")}</option>
                    {trackableTeams.map((team) => (
                      <option key={team.key} value={team.key}>
                        {team.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {separateLanes && hasDropEdges && (
                <button
                  type="button"
                  className="bracket-drop-toggle"
                  aria-pressed={showAllDrops}
                  onClick={() => setShowAllDrops((current) => !current)}
                >
                  {tr("Show drop lines")}
                </button>
              )}
            </div>
          </div>
        )}
      <div
        className={`bracket-scroll${flat ? " bracket-group-scroll" : ""}`}
        role="region"
        aria-label={
          flat
            ? group.label
            : tr("{value0} bracket; scroll horizontally", {
                value0: group.label,
              })
        }
        tabIndex={0}
      >
        <div
          className={`bracket-frame${flat ? " bracket-group-grid" : ""}${separateLanes ? " bracket-double" : ""}`}
          data-drop-mode={
            separateLanes ? (showAllDrops ? "bus" : "clean") : undefined
          }
          data-has-focus={hasFocus ? "true" : undefined}
          ref={frame}
        >
          {!flat && (
            <svg
              className="bracket-connectors"
              width={lines.width}
              height={lines.height}
              aria-hidden="true"
            >
              {lines.paths.map(
                ({ id, path, drop, endX, endY }) => {
                  const isEdgeActive = activeEdgeIds.has(id);
                  return (
                    <g
                      key={id}
                      data-drop={drop ? "true" : undefined}
                      data-active={isEdgeActive ? "true" : undefined}
                    >
                      <path
                        d={path}
                        className={`bracket-connector-path${drop ? " is-drop" : " is-win"}`}
                        data-active={isEdgeActive ? "true" : undefined}
                        strokeDasharray={drop ? "4 4" : undefined}
                      />
                      {drop && separateLanes && (
                        <circle
                          className="bracket-connector-dot"
                          data-active={isEdgeActive ? "true" : undefined}
                          cx={endX}
                          cy={endY}
                          r={2.5}
                        />
                      )}
                    </g>
                  );
                },
              )}
            </svg>
          )}
          {lanes
            ? lanes.map((lane) => {
                const ids = new Set(
                  lane.matches.map((match) => String(match.id)),
                );
                const headingId = `bracket-${group.id}-${lane.id}`;
                const laneRounds = group.rounds
                  .map((round, index) => ({
                    round,
                    column: lane.id === "final" ? undefined : index + 1,
                    matches: round.matches.filter((match) => ids.has(match.id)),
                  }))
                  .filter((entry) => entry.matches.length > 0);
                const orderedColumns = orderLaneRoundMatches(
                  laneRounds.map((entry) => entry.matches),
                  ids,
                );
                return (
                  <section
                    className={`bracket-lane bracket-lane-${lane.id}`}
                    aria-labelledby={headingId}
                    key={lane.id}
                  >
                    <h2 id={headingId} className="bracket-lane-heading">
                      {lane.label}
                    </h2>
                    <div className="bracket-lane-rounds">
                      {laneRounds.map((entry, idx) =>
                        renderRound(
                          { ...entry.round, matches: orderedColumns[idx] },
                          lane.id,
                          entry.column,
                        ),
                      )}
                    </div>
                  </section>
                );
              })
            : (() => {
                if (flat || !showSources) {
                  return group.rounds.map((round) => renderRound(round));
                }
                const allIds = new Set(allMatches.map((match) => match.id));
                const ordered = orderLaneRoundMatches(
                  group.rounds.map((round) => round.matches),
                  allIds,
                );
                return group.rounds.map((round, idx) =>
                  renderRound({ ...round, matches: ordered[idx] }),
                );
              })()}
        </div>
      </div>
    </>
  );
}
