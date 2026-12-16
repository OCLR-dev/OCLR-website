"use client";

import controls from "./compact-controls.module.css";
import Link from "next/link";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type CSSProperties,
} from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  countDominanceConnections,
  dominanceStandalonePlayers,
  type DominanceGraph,
  type DominanceLink,
} from "@/lib/player-dominance-model";
import {
  dominanceLinkKey,
  dominanceLabelOpacity,
  dominanceFocusView,
  dominanceInterpolateView,
  dominanceNodeBounds,
  dominanceNodeRadius,
  dominanceSvgNumber,
  DOMINANCE_SPACING_SCALE,
  layoutDominanceGraph,
} from "@/lib/player-dominance-layout";
import { dominanceDrawingGraph } from "@/lib/player-dominance-selection";
import { dominanceTierDescription } from "@/lib/player-dominance-label";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { observeViewport } from "./observe-viewport";
import styles from "./player-dominance-graph.module.css";

type View = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };
type PositionedNode = ReturnType<typeof layoutDominanceGraph>[number] & {
  factionCode: string;
  factionColor: string;
  concealed: boolean;
};

// Assign in full-graph faction order (A, B, …), never by player UID or filter.
// Cycle the 26-colour palette for larger graphs.
const FACTION_COLORS = [
  "#E3002B",
  "#009A44",
  "#0072CE",
  "#FFD100",
  "#8B2FC9",
  "#FF6B00",
  "#009B9E",
  "#00A3E0",
  "#FF4F5E",
  "#78BE20",
  "#E6007E",
  "#FCE300",
  "#6C3FA0",
  "#FF8C42",
  "#00529B",
  "#8C583A",
  "#00A878",
  "#6A1B6B",
  "#F58220",
  "#2E3192",
  "#D91E48",
  "#6E7B8B",
  "#E5A910",
  "#9E2A6F",
  "#1D428A",
  "#7A6A53",
];

// The smallest (24-unit) node reaches an 18px diameter at this scale.
const avatarDetailScale = 0.75;

const DominanceGraphNode = memo(function DominanceGraphNode({
  node,
  prefix,
  selected,
  dimmed,
  isolated,
  showDetail,
  moved,
  onSelect,
}: {
  node: PositionedNode;
  prefix: string;
  selected: boolean;
  dimmed: boolean;
  isolated: boolean;
  showDetail: boolean;
  moved: RefObject<boolean>;
  onSelect: (id: number) => void;
}) {
  const tr = useAppTranslations();
  const { id, x, y, username, factionColor } = node;
  const radius = dominanceNodeRadius(node);
  const tier = dominanceTierDescription(node, tr);
  const label = `${username} · ${id} · ${tier} · ${isolated ? tr("Isolated player") : node.concealed ? tr("Concealed player") : node.root ? tr("Root player") : node.cyclic ? tr("Cycle member") : tr("Faction member")}`;
  const src = cachedImageUrl(`https://a.ppy.sh/${id}`);
  const [keyboardFocused, setKeyboardFocused] = useState(false);
  const [inViewport, setInViewport] = useState(false);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  const [visibleSrc, setVisibleSrc] = useState<string | null>(null);
  const observeCircle = useCallback(
    (circle: SVGCircleElement | null) => {
      if (!showDetail || !circle) return;
      const stop = observeViewport(circle, setInViewport);
      if (!stop) setInViewport(true);
      return () => {
        stop?.();
        setInViewport(false);
      };
    },
    [showDetail],
  );
  const active = selected || keyboardFocused || (showDetail && inViewport);
  // Keep the initial behind the photo so slow and failed requests have a fallback.
  useEffect(() => {
    if (!active || loadedSrc === src) return;
    const image = new Image();
    image.onload = () => setLoadedSrc(src);
    image.src = src;
    return () => {
      image.onload = null;
    };
  }, [active, loadedSrc, src]);
  return (
    <g
      transform={`translate(${dominanceSvgNumber(x)} ${dominanceSvgNumber(y)})`}
      className={styles.node}
      data-dimmed={dimmed}
      role="button"
      tabIndex={0}
      aria-label={label}
      aria-pressed={selected}
      onClick={() => {
        if (!moved.current) onSelect(id);
      }}
      onFocus={(event) =>
        setKeyboardFocused(event.currentTarget.matches(":focus-visible"))
      }
      onBlur={() => setKeyboardFocused(false)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onSelect(id);
        }
      }}
    >
      <title>{label}</title>
      <circle ref={observeCircle} r={radius} fill={factionColor} />
      <text
        textAnchor="middle"
        dominantBaseline="central"
        fontSize={radius}
        fill="#fff"
        aria-hidden="true"
      >
        {Array.from(username)[0]}
      </text>
      <image
        className={styles.avatar}
        data-loaded={active && visibleSrc === src}
        href={loadedSrc === src ? src : undefined}
        x={-radius}
        y={-radius}
        width={radius * 2}
        height={radius * 2}
        preserveAspectRatio="xMidYMid slice"
        clipPath={`url(#${prefix}-avatar-${id})`}
        onLoad={() => setVisibleSrc(src)}
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
      />
      <circle
        r={radius + 2}
        fill="none"
        className={selected ? styles.selectedRing : styles.focusRing}
      />
      <text
        className={styles.nodeName}
        y={radius + 22}
        textAnchor="middle"
        aria-hidden="true"
      >
        {username}
      </text>
      <text
        className={styles.nodeTier}
        y={radius + 44}
        textAnchor="middle"
        aria-hidden="true"
      >
        {node.tierLabel ?? tier}
      </text>
    </g>
  );
});

// Keep camera updates in the SVG unless the avatar detail level changes.
const DominanceDrawing = memo(function DominanceDrawing({
  graph,
  prefix,
  selectedId,
  showAvatarDetail,
  isolated,
  moved,
  onSelect,
}: {
  graph: {
    nodes: PositionedNode[];
    links: Array<DominanceLink & { dimmed: boolean }>;
    highlightedIds: Set<number> | null;
  };
  prefix: string;
  selectedId: number | null;
  showAvatarDetail: boolean;
  isolated: Set<number>;
  moved: RefObject<boolean>;
  onSelect: (id: number) => void;
}) {
  const tr = useAppTranslations();
  const byId = useMemo(
    () => new Map(graph.nodes.map((node) => [node.id, node])),
    [graph],
  );
  const cycleSizes = useMemo(() => {
    const sizes = new Map<number, number>();
    for (const node of graph.nodes) {
      if (node.cycleId !== null)
        sizes.set(node.cycleId, (sizes.get(node.cycleId) ?? 0) + 1);
    }
    return sizes;
  }, [graph]);
  return (
    <>
      <defs>
        <marker
          id={`${prefix}-arrow`}
          viewBox="0 0 8 8"
          refX="7"
          refY="4"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
          markerUnits="userSpaceOnUse"
        >
          <path d="M0,0 L8,4 L0,8 Z" fill="context-stroke" />
        </marker>
        {graph.nodes.map((node) => (
          <clipPath key={node.id} id={`${prefix}-avatar-${node.id}`}>
            <circle r={dominanceNodeRadius(node) - 1} />
          </clipPath>
        ))}
      </defs>
      {/* Context edges are drawn first, with the selected player's links on top. */}
      {graph.links.map((link) => {
        const source = byId.get(link.source)!;
        const target = byId.get(link.target)!;
        const reciprocalCycle =
          source.cycleId !== null &&
          source.cycleId === target.cycleId &&
          cycleSizes.get(source.cycleId) === 2;
        const dx = target.x - source.x,
          dy = target.y - source.y;
        const length = Math.hypot(dx, dy) || 1;
        const sr = dominanceNodeRadius(source) + 2,
          er = dominanceNodeRadius(target) + 4;
        // Two-player cycles use opposing curves so both arrows remain visible.
        const control = {
          x: (source.x + target.x) / 2 - dy * 0.3,
          y: (source.y + target.y) / 2 + dx * 0.3,
        };
        const startDirection = reciprocalCycle
          ? {
              x: control.x - source.x,
              y: control.y - source.y,
            }
          : { x: dx, y: dy };
        const endDirection = reciprocalCycle
          ? {
              x: target.x - control.x,
              y: target.y - control.y,
            }
          : { x: dx, y: dy };
        const startLength =
          Math.hypot(startDirection.x, startDirection.y) || length;
        const endLength = Math.hypot(endDirection.x, endDirection.y) || length;
        const start = {
          x: source.x + (startDirection.x / startLength) * sr,
          y: source.y + (startDirection.y / startLength) * sr,
        };
        const end = {
          x: target.x - (endDirection.x / endLength) * er,
          y: target.y - (endDirection.y / endLength) * er,
        };
        const d =
          source.id === target.id
            ? `M ${dominanceSvgNumber(source.x - sr * 0.7)} ${dominanceSvgNumber(source.y - sr * 0.7)} C ${dominanceSvgNumber(source.x - 24)} ${dominanceSvgNumber(source.y - 48)}, ${dominanceSvgNumber(source.x + 24)} ${dominanceSvgNumber(source.y - 48)}, ${dominanceSvgNumber(source.x + er * 0.7)} ${dominanceSvgNumber(source.y - er * 0.7)}`
            : reciprocalCycle
              ? `M ${dominanceSvgNumber(start.x)} ${dominanceSvgNumber(start.y)} Q ${dominanceSvgNumber(control.x)} ${dominanceSvgNumber(control.y)} ${dominanceSvgNumber(end.x)} ${dominanceSvgNumber(end.y)}`
              : `M ${dominanceSvgNumber(start.x)} ${dominanceSvgNumber(start.y)} L ${dominanceSvgNumber(end.x)} ${dominanceSvgNumber(end.y)}`;
        return (
          <path
            key={dominanceLinkKey(link)}
            d={d}
            className={link.primary ? styles.primaryLink : styles.topLevelLink}
            style={
              { "--dominance-link-color": source.factionColor } as CSSProperties
            }
            data-cross-faction={source.factionId !== target.factionId}
            data-dimmed={link.dimmed}
            markerEnd={`url(#${prefix}-arrow)`}
          >
            <title>{`${source.username} → ${target.username} · ${link.wins} ${tr("W")} / ${link.losses} ${tr("L")}`}</title>
          </path>
        );
      })}
      {graph.nodes.map((node) => (
        <DominanceGraphNode
          key={node.id}
          node={node}
          prefix={prefix}
          selected={selectedId === node.id}
          dimmed={
            graph.highlightedIds !== null && !graph.highlightedIds.has(node.id)
          }
          isolated={isolated.has(node.id)}
          showDetail={showAvatarDetail}
          moved={moved}
          onSelect={onSelect}
        />
      ))}
    </>
  );
});

export function PlayerDominanceGraph({
  data,
  edition,
  seasons,
  viewerOsuId,
  initialOsuId = null,
}: {
  data: DominanceGraph;
  initialOsuId?: number | null;
  edition: string | null;
  seasons: { slug: string; name: string }[];
  viewerOsuId: number | null;
}) {
  const tr = useAppTranslations();
  const svg = useRef<SVGSVGElement>(null);
  const prefix = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [factionId, setFactionId] = useState("");
  const [query, setQuery] = useState("");
  const [sidebarExpanded, setSidebarExpanded] = useState(true);
  const [selectedId, setSelectedId] = useState<number | null>(() =>
    data.nodes.some((node) => node.id === initialOsuId) ? initialOsuId : null,
  );
  const initialFocusApplied = useRef(false);
  const [view, setView] = useState<View | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 0, height: 0 });
  const pointers = useRef(new Map<number, Point>());
  const moved = useRef(false);
  const focusFrame = useRef<number | null>(null);
  const cancelFocusAnimation = useCallback(() => {
    if (focusFrame.current !== null) {
      cancelAnimationFrame(focusFrame.current);
      focusFrame.current = null;
    }
  }, []);
  useEffect(() => cancelFocusAnimation, [data, cancelFocusAnimation]);
  const { isolated, concealed } = useMemo(
    () => dominanceStandalonePlayers(data),
    [data],
  );
  const positioned = useMemo(() => {
    const codes = new Map(
      data.factions.map((faction) => [faction.id, faction.code]),
    );
    const colors = new Map(
      data.factions.map((faction, index) => [
        faction.id,
        FACTION_COLORS[index % FACTION_COLORS.length],
      ]),
    );
    return layoutDominanceGraph(
      data.nodes,
      data.links,
      DOMINANCE_SPACING_SCALE,
    ).map((node) => ({
      ...node,
      concealed: concealed.has(node.id),
      factionCode: codes.get(node.factionId) ?? "",
      factionColor:
        colors.get(node.factionId) ?? "var(--site-muted, var(--color-muted))",
      tierLabel:
        node.tierLabel === null
          ? null
          : `${codes.get(node.factionId) ?? ""}${node.tierLabel}`,
    }));
  }, [data, concealed]);
  const visible = useMemo(() => {
    const nodes = positioned.filter(
      (node) =>
        !factionId ||
        (factionId === "isolated"
          ? isolated.has(node.id)
          : factionId === "concealed"
            ? concealed.has(node.id)
            : !isolated.has(node.id) &&
              !concealed.has(node.id) &&
              node.factionId === Number(factionId)),
    );
    return { nodes, ids: new Set(nodes.map((node) => node.id)) };
  }, [positioned, factionId, isolated, concealed]);
  const drawing = useMemo(
    () =>
      dominanceDrawingGraph(positioned, data.links, visible.ids, selectedId),
    [positioned, data.links, visible, selectedId],
  );
  const byId = useMemo(
    () => new Map(positioned.map((node) => [node.id, node])),
    [positioned],
  );
  const bounds = useMemo(() => {
    if (!visible.nodes.length)
      return { x: -100, y: -100, width: 200, height: 200 };
    let left = Infinity,
      right = -Infinity,
      top = Infinity,
      bottom = -Infinity;
    for (const node of visible.nodes) {
      const rect = dominanceNodeBounds(node);
      left = Math.min(left, rect.left);
      right = Math.max(right, rect.right);
      top = Math.min(top, rect.top);
      bottom = Math.max(bottom, rect.bottom);
    }
    return {
      x: left - 24,
      y: top - 24,
      width: Math.max(160, right - left + 48),
      height: Math.max(160, bottom - top + 48),
    };
  }, [visible]);
  const currentView = view ?? bounds;
  const selectPlayer = useCallback(
    (id: number) => {
      cancelFocusAnimation();
      // A temporarily revealed cross-faction neighbour can become the new focus.
      if (!visible.ids.has(id)) {
        setView((previous) => previous ?? bounds);
        setFactionId("");
      }
      setSelectedId((previous) => (previous === id ? null : id));
    },
    [visible, bounds, cancelFocusAnimation],
  );
  const scale = Math.min(
    canvasSize.width / currentView.width,
    canvasSize.height / currentView.height,
  );
  // Update inherited opacity without rerendering every node while zooming.
  const labelOpacity = dominanceLabelOpacity(scale);
  const matches = useMemo(() => {
    const search = query.trim().toLocaleLowerCase(tr.locale);
    return visible.nodes.filter(
      (node) =>
        !search ||
        node.username.toLocaleLowerCase(tr.locale).includes(search) ||
        node.tierLabel?.toLocaleLowerCase(tr.locale).includes(search) ||
        String(node.id).includes(search),
    );
  }, [visible, query, tr.locale]);
  const selected = positioned.find((node) => node.id === selectedId);
  const self = viewerOsuId === null ? undefined : byId.get(viewerOsuId);
  const selectedFaction = data.factions.find(
    (faction) => faction.id === selected?.factionId,
  );
  const names = useMemo(
    () =>
      new Map(
        positioned.map((node) => [
          node.id,
          node.id !== selectedId && node.tierLabel !== null
            ? `${node.username}（${node.tierLabel}）`
            : node.username,
        ]),
      ),
    [positioned, selectedId],
  );
  const connections = useMemo(
    () =>
      data.links.filter(
        (link) => link.source === selectedId || link.target === selectedId,
      ),
    [data, selectedId],
  );
  const profileHref = (id: number) =>
    `/players/${id}${edition ? `?edition=${encodeURIComponent(edition)}` : ""}`;
  const relationshipCounts = useMemo(
    () => countDominanceConnections(connections, selectedId),
    [connections, selectedId],
  );

  function screenPoint(x: number, y: number): Point {
    const matrix = svg.current?.getScreenCTM();
    return matrix
      ? new DOMPoint(x, y).matrixTransform(matrix.inverse())
      : { x, y };
  }

  function zoom(factor: number, anchor?: Point) {
    cancelFocusAnimation();
    setView((previous) => {
      const base = previous ?? bounds;
      const width = Math.max(
        64,
        Math.min(bounds.width * 4, base.width * factor),
      );
      const scale = width / base.width;
      const center = anchor ?? {
        x: base.x + base.width / 2,
        y: base.y + base.height / 2,
      };
      return {
        x: center.x + (base.x - center.x) * scale,
        y: center.y + (base.y - center.y) * scale,
        width,
        height: base.height * scale,
      };
    });
  }

  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      const size = {
        width: entry.contentRect.width,
        height: entry.contentRect.height,
      };
      setCanvasSize(size);
      // Wait for the real canvas dimensions, then focus a profile deep link once.
      if (!initialFocusApplied.current && size.width > 0 && size.height > 0) {
        initialFocusApplied.current = true;
        const node = initialOsuId === null ? undefined : byId.get(initialOsuId);
        if (node) {
          setView((previous) => previous ?? dominanceFocusView(node, bounds, size));
        }
      }
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [initialOsuId, byId, bounds]);

  // A non-passive listener keeps wheel zoom local to the graph.
  useEffect(() => {
    const element = svg.current;
    if (!element) return;
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      cancelFocusAnimation();
      const matrix = element.getScreenCTM();
      if (!matrix) return;
      const anchor = new DOMPoint(event.clientX, event.clientY).matrixTransform(
        matrix.inverse(),
      );
      const factor = Math.exp(
        Math.max(-0.5, Math.min(0.5, event.deltaY * 0.002)),
      );
      setView((previous) => {
        const base = previous ?? bounds;
        const width = Math.max(
          64,
          Math.min(bounds.width * 4, base.width * factor),
        );
        const scale = width / base.width;
        return {
          x: anchor.x + (base.x - anchor.x) * scale,
          y: anchor.y + (base.y - anchor.y) * scale,
          width,
          height: base.height * scale,
        };
      });
    };
    element.addEventListener("wheel", wheel, { passive: false });
    return () => element.removeEventListener("wheel", wheel);
  }, [bounds, cancelFocusAnimation]);

  function pointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    if (event.button !== 0) return;
    cancelFocusAnimation();
    if (!pointers.current.size) moved.current = false;
    pointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });
    // Capture on the original node so a stationary tap still selects that node.
    (event.target as Element).setPointerCapture(event.pointerId);
  }

  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const previous = pointers.current.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    const other = [...pointers.current].find(
      ([id]) => id !== event.pointerId,
    )?.[1];
    if (
      !moved.current &&
      !other &&
      Math.hypot(next.x - previous.x, next.y - previous.y) < 4
    )
      return;
    pointers.current.set(event.pointerId, next);
    moved.current = true;
    const before = screenPoint(
      other ? (previous.x + other.x) / 2 : previous.x,
      other ? (previous.y + other.y) / 2 : previous.y,
    );
    const after = screenPoint(
      other ? (next.x + other.x) / 2 : next.x,
      other ? (next.y + other.y) / 2 : next.y,
    );
    const factor = other
      ? Math.hypot(previous.x - other.x, previous.y - other.y) /
        Math.max(1, Math.hypot(next.x - other.x, next.y - other.y))
      : 1;
    setView((value) => {
      const base = value ?? bounds;
      const width = Math.max(
        64,
        Math.min(bounds.width * 4, base.width * factor),
      );
      const scale = width / base.width;
      return {
        x: before.x + (base.x - after.x) * scale,
        y: before.y + (base.y - after.y) * scale,
        width,
        height: base.height * scale,
      };
    });
  }

  function pointerEnd(event: ReactPointerEvent<SVGSVGElement>) {
    pointers.current.delete(event.pointerId);
  }

  function focusPlayer(id: number) {
    cancelFocusAnimation();
    setSelectedId(id);
    const node = byId.get(id);
    if (node) {
      const canvas = svg.current?.getBoundingClientRect() ?? canvasSize;
      const from = currentView;
      const target = dominanceFocusView(node, from, canvas);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        setView(target);
        return;
      }
      // Freeze the starting view when a faction filter is cleared for self-focus.
      setView(from);
      let startedAt: number | null = null;
      const animate = (now: number) => {
        startedAt ??= now;
        const progress = Math.min(1, (now - startedAt) / 500);
        setView(dominanceInterpolateView(from, target, progress));
        focusFrame.current =
          progress < 1 ? requestAnimationFrame(animate) : null;
      };
      focusFrame.current = requestAnimationFrame(animate);
    }
  }

  return (
    <section className={styles.explorer} aria-label={tr("Dominance graph")}>
      <div className={styles.layout} data-sidebar-expanded={sidebarExpanded}>
        <div className={styles.stage}>
          <svg
            ref={svg}
            className={styles.canvas}
            style={
              {
                "--dominance-name-opacity": labelOpacity.name,
                "--dominance-tier-opacity": labelOpacity.tier,
              } as CSSProperties
            }
            viewBox={[
              currentView.x,
              currentView.y,
              currentView.width,
              currentView.height,
            ]
              .map(dominanceSvgNumber)
              .join(" ")}
            preserveAspectRatio="xMidYMid meet"
            aria-label={tr("Dominance graph")}
            role="group"
            onPointerDown={pointerDown}
            onPointerMove={pointerMove}
            onPointerUp={pointerEnd}
            onPointerCancel={pointerEnd}
            onLostPointerCapture={pointerEnd}
            onClick={(event) => {
              if (event.target === event.currentTarget && !moved.current)
                setSelectedId(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setSelectedId(null);
            }}
          >
            <DominanceDrawing
              graph={drawing}
              prefix={prefix}
              selectedId={selectedId}
              showAvatarDetail={scale >= avatarDetailScale}
              isolated={isolated}
              moved={moved}
              onSelect={selectPlayer}
            />
          </svg>
        </div>
        <div className={styles.sidebarPanel}>
          <button
            type="button"
            className={styles.sidebarToggle}
            aria-label={tr("Dominance graph")}
            aria-expanded={sidebarExpanded}
            aria-controls={`${prefix}-sidebar`}
            onClick={() => setSidebarExpanded((expanded) => !expanded)}
          >
            <svg
              className={styles.sidebarToggleIcon}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              focusable="false"
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
          </button>
          <aside
            id={`${prefix}-sidebar`}
            className={styles.sidebar}
            aria-hidden={!sidebarExpanded}
            inert={!sidebarExpanded}
          >
            <header className={styles.sidebarHeader}>
              <h1>{tr("Dominance graph")}</h1>
              <p>
                {tr(
                  "Explore player dominance through published team map results.",
                )}
              </p>
              <p className={styles.summary}>
                {tr(
                  "{players} players · {links} connections · {factions} factions",
                  {
                    players: data.nodes.length,
                    links: data.links.length,
                    factions: data.factions.length,
                  },
                )}
                {" · "}
                {tr("Isolated players")}: {isolated.size}
                {" · "}
                {tr("Concealed players")}: {concealed.size}
              </p>
            </header>
            <form
              action="/ranking/dominance"
              method="get"
              className={`${styles.seasonPicker} ${controls.fields}`}
            >
              {selectedId !== null && (
                <input type="hidden" name="id" value={selectedId} />
              )}
              <label htmlFor="dominance-edition">{tr("Season")}</label>
              <select
                id="dominance-edition"
                name="edition"
                defaultValue={edition ?? ""}
                onChange={(event) => event.currentTarget.form?.requestSubmit()}
              >
                <option value="">{tr("All seasons")}</option>
                {seasons.map((item) => (
                  <option key={item.slug} value={item.slug}>
                    {item.name}
                  </option>
                ))}
              </select>
            </form>
            {!visible.nodes.length && (
              <div className={styles.emptyState} role="status">
                <p>{tr("No matching relationship records yet.")}</p>
                {!data.nodes.length && (
                  <p>
                    {tr(
                      "Public player directories and reviewed map appearances are needed to build this graph.",
                    )}
                  </p>
                )}
              </div>
            )}

            <div className={`${styles.controls} ${controls.fields}`}>
              <label>
                {tr("Faction")}
                <select
                  value={factionId}
                  onChange={(event) => {
                    cancelFocusAnimation();
                    setFactionId(event.target.value);
                    setSelectedId(null);
                    setView(null);
                  }}
                >
                  <option value="">{tr("All factions")}</option>
                  <option value="isolated">{tr("Isolated players")}</option>
                  <option value="concealed">{tr("Concealed players")}</option>
                  {data.factions.map((faction) => (
                    <option key={faction.id} value={faction.id}>
                      {faction.code} · {faction.username} · {faction.size}
                      {faction.cyclic
                        ? ` · ${tr("Rootless cycle")}`
                        : faction.rootId === null
                          ? ` · ${tr("No root")}`
                          : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {tr("Search players")}
                <input
                  type="search"
                  value={query}
                  placeholder={tr("Username or osu! ID")}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </label>
              {query.trim() && (
                <div className={styles.searchResults}>
                  <p className={styles.controlHint} role="status">
                    {matches.length
                      ? tr("{shown} of {total} matching players", {
                          shown: Math.min(20, matches.length),
                          total: matches.length,
                        })
                      : tr("No matching players.")}
                  </p>
                  <ul>
                    {matches.slice(0, 20).map((node) => (
                      <li key={node.id}>
                        <button
                          type="button"
                          onClick={() => focusPlayer(node.id)}
                        >
                          {node.username} ·{" "}
                          {node.tierLabel ?? dominanceTierDescription(node, tr)} ·{" "}
                          {node.id}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <div>
                {viewerOsuId === null ? (
                  <>
                    <Link className="button secondary" href="/login">
                      {tr("View myself")}
                    </Link>
                    <p className={styles.controlHint}>
                      {tr("Sign in with osu! to continue.")}
                    </p>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="button secondary"
                      disabled={!self}
                      onClick={() => {
                        if (!self) return;
                        setFactionId("");
                        setQuery("");
                        focusPlayer(self.id);
                      }}
                    >
                      {tr("View myself")}
                    </button>
                    {!self && (
                      <p className={styles.controlHint}>
                        {tr("Your player record is not in the current graph.")}
                      </p>
                    )}
                  </>
                )}
              </div>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={controls.secondary}
                  onClick={() => zoom(0.75)}
                  aria-label={tr("Zoom in")}
                >
                  +
                </button>
                <button
                  type="button"
                  className={controls.secondary}
                  onClick={() => zoom(1.25)}
                  aria-label={tr("Zoom out")}
                >
                  −
                </button>
                <button
                  type="button"
                  className={controls.secondary}
                  onClick={() => {
                    cancelFocusAnimation();
                    setView(null);
                  }}
                >
                  {tr("Reset view")}
                </button>
              </div>
            </div>
            <div className={styles.details} aria-live="polite">
              {selected ? (
                <>
                  <h2>
                    <span
                      className={styles.swatch}
                      style={{ backgroundColor: selected.factionColor }}
                      aria-hidden="true"
                    />
                    {selected.username}
                  </h2>
                  <p>
                    {isolated.has(selected.id)
                      ? tr("Isolated player")
                      : selected.concealed
                        ? tr("Concealed player")
                        : selected.root
                          ? tr("Root player")
                          : selected.cyclic
                            ? tr("Cycle member")
                            : tr("Faction member")}
                    {selectedFaction
                      ? ` · ${selectedFaction.code} · ${selectedFaction.username}`
                      : ""}
                  </p>
                  {selected.tierLabel !== null && (
                    <p>{dominanceTierDescription(selected, tr)}</p>
                  )}
                  <Link prefetch={false} href={profileHref(selected.id)}>
                    {tr("Player profile")} →
                  </Link>
                  <dl className={styles.relationshipCounts}>
                    <div>
                      <dt>{tr("Dominate opponent")}</dt>
                      <dd>{relationshipCounts.dominate}</dd>
                    </div>
                    <div>
                      <dt>{tr("Dominated by opponent")}</dt>
                      <dd>{relationshipCounts.dominatedBy}</dd>
                    </div>
                  </dl>
                  <h3>{tr("Connections")}</h3>
                  {connections.length ? (
                    <ul className={styles.connections}>
                      {connections.map((link) => (
                        <li key={`${link.source}-${link.target}`}>
                          <Link
                            prefetch={false}
                            href={profileHref(
                              link.source === selected.id
                                ? link.target
                                : link.source,
                            )}
                          >
                            {names.get(link.source)} → {names.get(link.target)}
                          </Link>
                          <span>
                            {link.wins} {tr("W")} / {link.losses} {tr("L")}
                            {link.primary ? ` · ${tr("Primary parent")}` : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>{tr("No matching relationship records yet.")}</p>
                  )}
                </>
              ) : (
                <p>
                  {tr(
                    "Select a node or search for a player to inspect connections.",
                  )}
                </p>
              )}
            </div>
            <p className={styles.caption}>
              {tr("Drag to pan · Scroll or pinch to zoom")}
            </p>
            <details className={styles.rules}>
              <summary>{tr("How this graph works")}</summary>
              <p>
                {tr(
                  "Arrows point from the dominating player to the dominated player. Both relationship lists contribute their first player and their second only when the win–loss margin matches first place. Repeated connections are merged.",
                )}
              </p>
              <p>
                {tr(
                  "Factions follow each player's first dominated-by opponent. Extra connections do not change factions. Only players with no connections in the complete graph are isolated players. Players outside factions with secondary connections are concealed players. Both are scattered through the spaces between factions and do not count as factions.",
                )}
              </p>
              <p>
                {tr(
                  "Each faction spreads outward from its top player or central cycle, with primary connections kept close in length. By default, secondary connections pointing to layer 1 are shown, along with outgoing connections from concealed players who dominate at least 3 different players in the complete graph. Secondary connections use brighter dashes.",
                )}
              </p>
              <p>
                {tr(
                  "Labels show the player name and layer. Branch letters are inherited and extended at each split, for example 3A → 4A → 5AA / 5AB. Faction filters show internal connections; player details retain all connections.",
                )}
              </p>
            </details>
          </aside>
        </div>
      </div>
    </section>
  );
}
