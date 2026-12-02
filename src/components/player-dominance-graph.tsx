"use client";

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
import styles from "./player-dominance-graph.module.css";

type View = { x: number; y: number; width: number; height: number };
type Point = { x: number; y: number };

function factionColor(id: number) {
  return `hsl(${(id * 137.508) % 360}, 62%, 57%)`;
}

// Start avatar requests after hydration, outside the SVG. Only populate each
// node once its image is available; slow or failed requests keep the initial.
const DominanceAvatar = memo(function DominanceAvatar({
  id,
  radius,
  prefix,
}: {
  id: number;
  radius: number;
  prefix: string;
}) {
  const src = cachedImageUrl(`https://a.ppy.sh/${id}`);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(null);
  useEffect(() => {
    const image = new Image();
    image.onload = () => setLoadedSrc(src);
    image.src = src;
    return () => {
      image.onload = null;
    };
  }, [src]);
  return (
    <image
      href={loadedSrc === src ? src : undefined}
      x={-radius}
      y={-radius}
      width={radius * 2}
      height={radius * 2}
      preserveAspectRatio="xMidYMid slice"
      clipPath={`url(#${prefix}-avatar-${id})`}
      onError={(event) => {
        event.currentTarget.style.display = "none";
      }}
    />
  );
});

// Camera changes update the SVG viewBox and label visibility, not every node.
const DominanceDrawing = memo(function DominanceDrawing({
  graph,
  prefix,
  selectedId,
  isolated,
  moved,
  onSelect,
}: {
  graph: {
    nodes: Array<
      ReturnType<typeof layoutDominanceGraph>[number] & { factionCode: string }
    >;
    links: Array<DominanceLink & { dimmed: boolean }>;
    highlightedIds: Set<number> | null;
  };
  prefix: string;
  selectedId: number | null;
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
            data-dimmed={link.dimmed}
            markerEnd={`url(#${prefix}-arrow)`}
          >
            <title>{`${source.username} → ${target.username} · ${link.wins} ${tr("W")} / ${link.losses} ${tr("L")}`}</title>
          </path>
        );
      })}
      {graph.nodes.map((node) => {
        const radius = dominanceNodeRadius(node);
        const tier = dominanceTierDescription(node, tr);
        const label = `${node.username} · ${node.id} · ${tier} · ${isolated.has(node.id) ? tr("Isolated player") : node.root ? tr("Root player") : node.cyclic ? tr("Cycle member") : tr("Faction member")}`;
        return (
          <g
            key={node.id}
            transform={`translate(${dominanceSvgNumber(node.x)} ${dominanceSvgNumber(node.y)})`}
            className={styles.node}
            data-dimmed={
              graph.highlightedIds !== null &&
              !graph.highlightedIds.has(node.id)
            }
            role="button"
            tabIndex={0}
            aria-label={label}
            aria-pressed={selectedId === node.id}
            onClick={() => {
              if (!moved.current) onSelect(node.id);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onSelect(node.id);
              }
            }}
          >
            <title>{label}</title>
            <circle
              r={radius}
              fill={
                isolated.has(node.id)
                  ? "var(--site-muted, var(--color-muted))"
                  : factionColor(node.factionId)
              }
            />
            <text
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={radius}
              fill="#fff"
              aria-hidden="true"
            >
              {Array.from(node.username)[0]}
            </text>
            <DominanceAvatar id={node.id} radius={radius} prefix={prefix} />
            <circle
              r={radius + 2}
              fill="none"
              className={
                selectedId === node.id ? styles.selectedRing : styles.focusRing
              }
            />
            <text
              className={styles.nodeName}
              y={radius + 22}
              textAnchor="middle"
              aria-hidden="true"
            >
              {node.username}
            </text>
            <text
              className={styles.nodeTier}
              y={radius + 44}
              textAnchor="middle"
              aria-hidden="true"
            >
              {node.tierLabel ?? tr("Isolated player")}
            </text>
          </g>
        );
      })}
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
  const isolated = useMemo(() => {
    const factions = new Set(data.factions.map((faction) => faction.id));
    return new Set(
      data.nodes
        .filter((node) => !factions.has(node.factionId))
        .map((node) => node.id),
    );
  }, [data]);
  const positioned = useMemo(() => {
    const codes = new Map(
      data.factions.map((faction) => [faction.id, faction.code]),
    );
    return layoutDominanceGraph(
      data.nodes,
      data.links,
      DOMINANCE_SPACING_SCALE,
    ).map((node) => ({
      ...node,
      factionCode: codes.get(node.factionId) ?? "",
      tierLabel:
        node.tierLabel === null
          ? null
          : `${codes.get(node.factionId) ?? ""}${node.tierLabel}`,
    }));
  }, [data]);
  const visible = useMemo(() => {
    const nodes = positioned.filter(
      (node) =>
        !factionId ||
        (factionId === "isolated"
          ? isolated.has(node.id)
          : !isolated.has(node.id) && node.factionId === Number(factionId)),
    );
    return { nodes, ids: new Set(nodes.map((node) => node.id)) };
  }, [positioned, factionId, isolated]);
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
  // Update inherited opacity without rerendering every node while zooming.
  const labelOpacity = dominanceLabelOpacity(
    Math.min(
      canvasSize.width / currentView.width,
      canvasSize.height / currentView.height,
    ),
  );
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
            <span className={styles.wideToggleIcon} aria-hidden="true">
              {sidebarExpanded ? ">" : "<"}
            </span>
            <span className={styles.narrowToggleIcon} aria-hidden="true">
              {sidebarExpanded ? "v" : "^"}
            </span>
          </button>
          <aside
            id={`${prefix}-sidebar`}
            className={styles.sidebar}
            hidden={!sidebarExpanded}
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
              </p>
            </header>
            <form
              action="/dominance"
              method="get"
              className={styles.seasonPicker}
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
            {data.unavailableEditions.length > 0 && (
              <p className="notice" role="status">
                {tr("Some tournament records are temporarily unavailable.")}{" "}
                {tr(
                  "Missing records can change connections, roots and factions.",
                )}{" "}
                {data.unavailableEditions
                  .map(
                    (slug) =>
                      seasons.find((item) => item.slug === slug)?.name ?? slug,
                  )
                  .join(" · ")}
              </p>
            )}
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

            <div className={styles.controls}>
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
                          {node.tierLabel ?? tr("Isolated player")} · {node.id}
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
                  onClick={() => zoom(0.75)}
                  aria-label={tr("Zoom in")}
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={() => zoom(1.25)}
                  aria-label={tr("Zoom out")}
                >
                  −
                </button>
                <button
                  type="button"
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
                      style={{
                        backgroundColor: isolated.has(selected.id)
                          ? "var(--site-muted, var(--color-muted))"
                          : factionColor(selected.factionId),
                      }}
                      aria-hidden="true"
                    />
                    {selected.username}
                  </h2>
                  <p>
                    {isolated.has(selected.id)
                      ? tr("Isolated player")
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
                  "Factions follow each player's first dominated-by opponent. Extra connections do not change factions. Groups with only one player are isolated players, do not count as factions, and are scattered through the spaces between factions.",
                )}
              </p>
              <p>
                {tr(
                  "Each faction spreads outward from its top player or central cycle, with primary connections kept close in length. Only secondary connections pointing to layer 1 are shown, using brighter dashes.",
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
