"use client";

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
import type { PlayoffPlacement } from "@/lib/playoff-placements";
import { doubleBracketMatches } from "@/lib/double-bracket-adapter";
import { displayStatusLabel, hasBothBracketTeams } from "@/lib/match-status-label";

type Round = BracketDisplay["groups"][number]["rounds"][number];
type DisplayMatch = Round["matches"][number];
type ResolvedPlacementSlot = {
  teamId: string | null;
  avatarKey?: string | null;
  label: string;
  sourceMatchId: string | null;
  sourceSlot: number | null;
  outcome: "winner" | "loser";
  line?: "champion";
  kind: "team" | "tbd";
};
type ResolvedPlacement = {
  id: string;
  label: string;
  anchorId: string;
  side: "below" | "right";
  slots: ResolvedPlacementSlot[];
};

const REDUNDANT_LANE_NOTES = new Set([
  "winners bracket",
  "losers bracket",
  "winners bracket final",
  "losers bracket final",
  "grand final",
]);

function teamTrackingKey(slot: {
  teamId: string | null;
  kind: string;
  label: string;
}): string | null {
  if (slot.teamId) return `id:${slot.teamId}`;
  if (slot.kind === "team" && slot.label.trim()) {
    return `name:${slot.label.trim()}`;
  }
  return null;
}

function LegendArrow({ direction }: { direction: "up" | "down" }) {
  return (
    <svg
      className="bracket-legend-arrow"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {direction === "up" ? (
        <>
          <path d="M2 8 L8 2" />
          <path d="M3.5 2 L8 2 L8 6.5" />
        </>
      ) : (
        <>
          <path d="M2 2 L8 8" />
          <path d="M3.5 8 L8 8 L8 3.5" />
        </>
      )}
    </svg>
  );
}

function PlacementIcon({ label }: { label: string }) {
  const rank = Number(label);
  if (Number.isFinite(rank) && rank >= 1 && rank <= 3) {
    const tone = rank === 1 ? "gold" : rank === 2 ? "silver" : "bronze";
    return (
      <span
        className={`bracket-placement-icon is-trophy is-${tone}`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M8 21h8" />
          <path d="M12 17v4" />
          <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
          <path d="M7 6H4v2a3 3 0 0 0 3 3" />
          <path d="M17 6h3v2a3 3 0 0 1-3 3" />
        </svg>
      </span>
    );
  }
  return (
    <span className="bracket-placement-icon is-cross" aria-hidden="true">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
      >
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </span>
  );
}

export function BracketColumns({
  bracket,
  renderMatch,
  teamUrls,
  captainIds,
  hideGroupTabs = false,
  placements,
}: {
  bracket: Pick<BracketDisplay, "editionSlug" | "groups">;
  hideGroupTabs?: boolean;
  teamUrls?: Record<string, string>;
  captainIds?: ReadonlyMap<string, number>;
  placements?: readonly PlayoffPlacement[];
  renderMatch?: (
    match: ResolvedMatch,
    state?: { activeTeamKey: string },
  ) => ReactNode;
}) {
  const tr = useAppTranslations();

  const [groupId, setGroup] = useState(bracket.groups[0].id);
  const [showAllDrops, setShowAllDrops] = useState(false);
  const [selectedTeamKey, setSelectedTeamKey] = useState("");
  const [hoveredMatchId, setHoveredMatchId] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const scrollBox = useRef<HTMLDivElement>(null);
  const dragState = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    left: number;
    top: number;
    moved: boolean;
  } | null>(null);
  const suppressClick = useRef(false);
  const [dragging, setDragging] = useState(false);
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
  const upperLaneIds = new Set(
    lanes?.find((lane) => lane.id === "upper")?.matches.map((m) => String(m.id)) ??
      [],
  );
  const lowerLaneIds = new Set(
    lanes?.find((lane) => lane.id === "lower")?.matches.map((m) => String(m.id)) ??
      [],
  );

  const allMatches = useMemo(
    () => group.rounds.flatMap((round) => round.matches),
    [group],
  );
  const matchLabels = useMemo(
    () => new Map(allMatches.map((match) => [match.id, match.label])),
    [allMatches],
  );
  const matchesByLabel = useMemo(
    () => new Map(allMatches.map((match) => [match.label, match])),
    [allMatches],
  );

  const resolvedPlacements = useMemo(() => {
    if (!placements?.length || flat || !showSources) return [];
    return placements.flatMap((placement): ResolvedPlacement[] => {
      const anchor = matchesByLabel.get(placement.anchor);
      if (!anchor) return [];
      const slots = placement.slots.map((spec): ResolvedPlacementSlot => {
        const source = matchesByLabel.get(spec.match);
        if (!source)
          return {
            teamId: null,
            label: spec.match,
            sourceMatchId: null,
            sourceSlot: null,
            outcome: spec.outcome,
            line: spec.line,
            kind: "tbd",
          };
        const decided =
          source.status === "completed" && source.winnerSlot !== null;
        const winnerSlot =
          decided && source.winnerSlot !== null ? source.winnerSlot : null;
        const slotIndex =
          winnerSlot === null
            ? null
            : spec.outcome === "winner"
              ? winnerSlot
              : 1 - winnerSlot;
        const slot = slotIndex === null ? undefined : source.slots[slotIndex];
        if (slot?.teamId)
          return {
            teamId: slot.teamId,
            avatarKey: slot.avatarKey,
            label: slot.label,
            sourceMatchId: source.id,
            sourceSlot: slotIndex,
            outcome: spec.outcome,
            line: spec.line,
            kind: "team",
          };
        const label = tr(
          spec.outcome === "winner"
            ? "Winner of match {value0}"
            : "Loser of match {value0}",
          { value0: source.label },
        );
        return {
          teamId: null,
          label,
          sourceMatchId: source.id,
          sourceSlot: slotIndex ?? (spec.outcome === "winner" ? 0 : 1),
          outcome: spec.outcome,
          line: spec.line,
          kind: "tbd",
        };
      });
      return [
        {
          id: placement.id,
          label: placement.label,
          anchorId: anchor.id,
          side: placement.side,
          slots,
        },
      ];
    });
  }, [flat, matchesByLabel, placements, showSources, tr]);

  const placementsByAnchor = useMemo(() => {
    const map = new Map<string, ResolvedPlacement[]>();
    for (const placement of resolvedPlacements) {
      if (placement.side !== "below") continue;
      const list = map.get(placement.anchorId) ?? [];
      list.push(placement);
      map.set(placement.anchorId, list);
    }
    return map;
  }, [resolvedPlacements]);
  const sidePlacementsByAnchor = useMemo(() => {
    const map = new Map<string, ResolvedPlacement[]>();
    for (const placement of resolvedPlacements) {
      if (placement.side !== "right") continue;
      const list = map.get(placement.anchorId) ?? [];
      list.push(placement);
      map.set(placement.anchorId, list);
    }
    return map;
  }, [resolvedPlacements]);

  const placementEdges = useMemo(
    () =>
      resolvedPlacements.flatMap((placement) =>
        placement.slots.flatMap((slot, targetSlot) =>
          slot.sourceMatchId
            ? [
                {
                  id: `${placement.id}:${targetSlot}`,
                  sourceId: slot.sourceMatchId,
                  sourceSlot: slot.sourceSlot,
                  targetId: placement.id,
                  targetSlot,
                  kind: "elimination" as const,
                  champion: slot.line === "champion",
                },
              ]
            : [],
        ),
      ),
    [resolvedPlacements],
  );

  const routingEdges = useMemo(() => {
    if (flat) return [];
    const base = showSources
      ? bracketRouting(group).edges
      : group.rounds.flatMap((round) =>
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
    return [...base, ...placementEdges];
  }, [flat, group, placementEdges, showSources]);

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
      for (const placement of resolvedPlacements) {
        if (
          placement.slots.some(
            (slot) => teamTrackingKey(slot) === activeTeamKey,
          )
        ) {
          matches.add(placement.id);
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
  }, [
    activeTeamKey,
    allMatches,
    flat,
    hoveredMatchId,
    resolvedPlacements,
    routingEdges,
  ]);

  useEffect(() => {
    const node = frame.current;
    if (!node || flat) return;
    const observer = new ResizeObserver(() => {
      // Measure against the resting card layout so hover lift never shifts
      // connector endpoints or makes the lines jump while hovering.
      node.setAttribute("data-measuring", "true");
      try {
        const origin = node.getBoundingClientRect();
        const computedGap = parseFloat(getComputedStyle(node).columnGap);
        const columnGap =
          Number.isFinite(computedGap) && computedGap > 0 ? computedGap : 48;
        const upperLane = node.querySelector<HTMLElement>(
          ".bracket-lane-upper",
        );
        const lowerLane = node.querySelector<HTMLElement>(
          ".bracket-lane-lower",
        );
        const corridorMidY =
          separateLanes && upperLane && lowerLane
            ? (upperLane.getBoundingClientRect().bottom -
                origin.top +
                (lowerLane.getBoundingClientRect().top - origin.top)) /
              2
            : null;

        const placementCards = [
          ...node.querySelectorAll<HTMLElement>("[data-placement-id]"),
        ];
        if (placementCards.length) {
          const paddingBottom =
            parseFloat(getComputedStyle(node).paddingBottom) || 0;
          const baseHeight = node.offsetHeight - paddingBottom;
          const lowest = placementCards.reduce(
            (max, card) =>
              Math.max(max, card.getBoundingClientRect().bottom - origin.top),
            0,
          );
          const extra = Math.max(0, Math.ceil(lowest + 16 - baseHeight));
          if (Math.abs(paddingBottom - extra) > 0.5) {
            node.style.paddingBottom = `${extra}px`;
          }
        } else if (node.style.paddingBottom) {
          node.style.paddingBottom = "";
        }

        const cards = new Map(
          [
            ...node.querySelectorAll<HTMLElement>(
              "[data-match-id], [data-placement-id]",
            ),
          ].map((el) => [el.dataset.matchId ?? el.dataset.placementId!, el]),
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
            drop: edge.kind === "loser" || edge.kind === "elimination",
            elimination: edge.kind === "elimination",
            champion: edge.kind === "elimination" ? edge.champion : undefined,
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
        setLines({
          width: node.scrollWidth,
          height: node.scrollHeight,
          paths,
        });
      } finally {
        node.removeAttribute("data-measuring");
      }
    });
    observer.observe(node);
    if (separateLanes) {
      node
        .querySelectorAll("[data-match-id], [data-placement-id]")
        .forEach((card) => observer.observe(card));
    }
    return () => observer.disconnect();
  }, [flat, resolvedPlacements, routingEdges, separateLanes, showAllDrops]);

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

  function renderPlacementCard(placement: ResolvedPlacement) {
    const isActive = !flat && activeMatchIds.has(placement.id);
    const rank = Number(placement.label);
    const tone =
      Number.isFinite(rank) && rank >= 1 && rank <= 3
        ? rank === 1
          ? "gold"
          : rank === 2
            ? "silver"
            : "bronze"
        : "eliminated";
    return (
      <article
        key={placement.id}
        data-placement-id={placement.id}
        data-active={isActive ? "true" : undefined}
        className={`match-card bracket-placement-card is-${tone}`}
        aria-labelledby={`placement-${placement.id}`}
        onMouseEnter={
          !flat && !activeTeamKey
            ? () => setHoveredMatchId(placement.id)
            : undefined
        }
        onMouseLeave={
          !flat && !activeTeamKey
            ? () =>
                setHoveredMatchId((current) =>
                  current === placement.id ? null : current,
                )
            : undefined
        }
        onFocus={
          !flat && !activeTeamKey
            ? () => setHoveredMatchId(placement.id)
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
                    current === placement.id ? null : current,
                  );
                }
              }
            : undefined
        }
      >
        <div className="match-meta bracket-placement-head">
          <div className="match-meta-title">
            <PlacementIcon label={placement.label} />
            <h3 id={`placement-${placement.id}`}>{placement.label}</h3>
          </div>
        </div>
        {placement.slots.map((slot, index) => {
          const isTeamFocused =
            !flat &&
            activeTeamKey !== "" &&
            teamTrackingKey(slot) === activeTeamKey;
          return (
            <div
              key={index}
              data-bracket-slot
              data-team-focus={isTeamFocused ? "true" : undefined}
              className="match-slot"
            >
              <span className="match-slot-main">
                {slot.teamId ? (
                  <span className="match-team-link">
                    <Link
                      className="match-team-avatar-link"
                      href={
                        teamUrls?.[slot.teamId] ??
                        `/tournaments/${bracket.editionSlug}/teams/${slot.teamId}`
                      }
                      aria-label={slot.label}
                    >
                      <TeamAvatar
                        team={{
                          id: slot.teamId,
                          name: slot.label,
                          avatarKey: captainIds ? undefined : slot.avatarKey,
                          captainId: captainIds?.get(slot.teamId),
                        }}
                      />
                    </Link>
                    <span className="match-team-name" title={slot.label}>
                      {slot.label}
                    </span>
                  </span>
                ) : (
                  <span className="match-slot-tbd" title={slot.label}>
                    <span
                      className={`match-source-arrow${slot.outcome === "loser" ? " is-elimination" : ""}`}
                      aria-hidden="true"
                    >
                      {slot.outcome === "loser" ? "↘" : "↗"}
                    </span>
                    <span>{slot.label}</span>
                  </span>
                )}
              </span>
            </div>
          );
        })}
      </article>
    );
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
            const hasBothTeams = hasBothBracketTeams(match);
            const statusTone =
              match.statusTone ??
              (match.status === "completed"
                ? "completed"
                : hasBothTeams
                  ? "pending"
                  : "scheduled");
            const isActive = !flat && activeMatchIds.has(match.id);
            const showLaneDot =
              match.groupTone === undefined && !flat && lane !== undefined;
            const statusLabel =
              match.statusLabel ??
              (match.status === "completed"
                ? tr("Completed")
                : hasBothTeams
                  ? tr("Pending")
                  : tr("Scheduled"));

            const below = placementsByAnchor.get(match.id) ?? [];
            const side = sidePlacementsByAnchor.get(match.id) ?? [];
            return (
              <div className="bracket-match-anchor" key={match.id}>
                <article
                data-match-id={match.id}
                data-group-tone={match.groupTone}
                data-active={isActive ? "true" : undefined}
                data-clickable={match.detailsUrl ? "true" : undefined}
                className="match-card"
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
                  renderMatch(match, { activeTeamKey })
                ) : (
                  <>
                    {match.detailsUrl && (
                      <Link
                        className="match-card-link"
                        href={match.detailsUrl}
                        aria-label={match.label}
                      />
                    )}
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
                      <div className="match-meta-aside">
                        {match.scheduledTime && (
                          <time
                            className="match-meta-time"
                            dateTime={match.scheduledAt}
                            title={match.scheduledTitle ?? match.scheduledTime}
                          >
                            {match.scheduledTime}
                          </time>
                        )}
                        <span
                          className="match-status"
                          data-status-tone={statusTone}
                          title={statusLabel}
                        >
                          {displayStatusLabel(
                            statusLabel,
                            statusTone,
                            tr.locale,
                          )}
                        </span>
                      </div>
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
                              <span className="match-team-link">
                                <Link
                                  className="match-team-avatar-link"
                                  href={
                                    teamUrls?.[slot.teamId] ??
                                    `/tournaments/${bracket.editionSlug}/teams/${slot.teamId}`
                                  }
                                  aria-label={slot.label}
                                >
                                  <TeamAvatar
                                    team={{
                                      id: slot.teamId,
                                      name: slot.label,
                                      avatarKey: captainIds ? undefined : slot.avatarKey,
                                      captainId: captainIds?.get(slot.teamId),
                                    }}
                                  />
                                </Link>
                                <span
                                  className="match-team-name"
                                  title={slot.label}
                                >
                                  {slot.label}
                                </span>
                              </span>
                            ) : value0 && source ? (
                              <span
                                className="match-slot-tbd"
                                title={source}
                              >
                                <span
                                  className={`match-source-arrow${
                                    slot.kind === "loser"
                                      ? " is-drop"
                                      : lane === "lower" ||
                                          (slot.sourceMatchId !== null &&
                                            lowerLaneIds.has(
                                              slot.sourceMatchId,
                                            ))
                                        ? " is-lower"
                                        : ""
                                  }`}
                                  aria-hidden="true"
                                >
                                  {slot.kind === "loser" ? "↘" : "↗"}
                                </span>
                                <span>{source}</span>
                              </span>
                            ) : slot.kind === "tba" || slot.kind === "bye" ? (
                              <span
                                className="match-slot-tbd"
                                title={slot.label}
                              >
                                <span
                                  className="match-source-arrow is-placeholder"
                                  aria-hidden="true"
                                />
                                <span>{slot.label}</span>
                              </span>
                            ) : (
                              <span
                                className="match-team-name"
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
                  </>
                )}
              </article>
                {below.length > 0 && (
                  <div className="bracket-placement-stack">
                    {below.map((placement) => renderPlacementCard(placement))}
                  </div>
                )}
                {side.length > 0 && (
                  <div className="bracket-placement-side">
                    {side.map((placement) => renderPlacementCard(placement))}
                  </div>
                )}
              </div>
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
      {!flat &&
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
                    <span className="bracket-legend-pill is-win">
                      <LegendArrow direction="up" />
                    </span>
                    <span>{tr("Winner advances")}</span>
                  </span>
                  <span className="bracket-legend-item">
                    <span className="bracket-legend-pill is-lower">
                      <LegendArrow direction="up" />
                    </span>
                    <span>{tr("Loser advances")}</span>
                  </span>
                  <span className="bracket-legend-item">
                    {showAllDrops ? (
                      <span className="bracket-legend-line is-drop" />
                    ) : (
                      <span className="bracket-legend-pill is-drop">
                        <LegendArrow direction="down" />
                      </span>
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
        ref={scrollBox}
        data-dragging={dragging ? "true" : undefined}
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          const target = event.target as Element | null;
          if (
            target?.closest(
              "button, input, select, textarea, label, summary, [role='button']",
            )
          )
            return;
          const node = event.currentTarget;
          dragState.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            left: node.scrollLeft,
            top: node.scrollTop,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const drag = dragState.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          const dx = event.clientX - drag.startX;
          const dy = event.clientY - drag.startY;
          if (!drag.moved) {
            if (Math.hypot(dx, dy) < 5) return;
            drag.moved = true;
            setDragging(true);
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }
          event.currentTarget.scrollLeft = drag.left - dx;
          event.currentTarget.scrollTop = drag.top - dy;
          if (event.cancelable) event.preventDefault();
        }}
        onPointerUp={(event) => {
          const drag = dragState.current;
          if (!drag || drag.pointerId !== event.pointerId) return;
          dragState.current = null;
          if (drag.moved) {
            suppressClick.current = true;
            window.setTimeout(() => {
              suppressClick.current = false;
            }, 60);
            setDragging(false);
            event.currentTarget.releasePointerCapture?.(event.pointerId);
          }
        }}
        onPointerCancel={(event) => {
          if (dragState.current?.pointerId !== event.pointerId) return;
          dragState.current = null;
          setDragging(false);
        }}
        onClickCapture={(event) => {
          if (!suppressClick.current) return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div
          className={`bracket-frame${flat ? " bracket-group-grid" : ""}${separateLanes ? " bracket-double" : ""}${resolvedPlacements.length ? " bracket-has-placements" : ""}`}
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
                ({
                  id,
                  sourceId,
                  path,
                  drop,
                  elimination,
                  champion,
                  endX,
                  endY,
                }) => {
                  const isEdgeActive = activeEdgeIds.has(id);
                  const origin = separateLanes
                    ? upperLaneIds.has(String(sourceId))
                      ? "upper"
                      : lowerLaneIds.has(String(sourceId))
                        ? "lower"
                        : undefined
                    : undefined;
                  const originClass = origin ? ` is-origin-${origin}` : "";
                  const eliminationClass = elimination
                    ? " is-elimination"
                    : "";
                  const championClass = champion ? " is-champion" : "";
                  return (
                    <g
                      key={id}
                      data-drop={drop ? "true" : undefined}
                      data-elimination={elimination ? "true" : undefined}
                      data-champion={champion ? "true" : undefined}
                      data-origin={origin}
                      data-active={isEdgeActive ? "true" : undefined}
                    >
                      <path
                        d={path}
                        className={`bracket-connector-path${drop ? " is-drop" : " is-win"}${eliminationClass}${championClass}${originClass}`}
                        data-active={isEdgeActive ? "true" : undefined}
                        strokeDasharray={
                          drop && !champion ? "4 4" : undefined
                        }
                      />
                      {drop && separateLanes && (
                        <circle
                          className={`bracket-connector-dot${eliminationClass}${championClass}${originClass}`}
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
                const hasSidePlacements =
                  lane.id === "final" &&
                  resolvedPlacements.some(
                    (placement) =>
                      placement.side === "right" && ids.has(placement.anchorId),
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
                      {hasSidePlacements && (
                        <div
                          className="bracket-placement-spacer"
                          aria-hidden="true"
                        />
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
