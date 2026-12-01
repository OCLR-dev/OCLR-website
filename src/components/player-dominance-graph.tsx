"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ForceGraph3DInstance, NodeObject } from "3d-force-graph";
import { useAppTranslations } from "@/i18n/shared";
import type {
  DominanceGraph,
  DominanceNode,
} from "@/lib/player-dominance-model";
import styles from "./player-dominance-graph.module.css";

type GraphNode = DominanceNode & NodeObject;
type GraphLink = {
  source: number | GraphNode;
  target: number | GraphNode;
  wins: number;
  losses: number;
  primary: boolean;
};

// Stable colors identify factions. Names and root/cycle labels also identify them
// so neither navigation nor relationship interpretation depends on color alone.
function factionColor(id: number) {
  return `hsl(${(id * 137.508) % 360}, 62%, 57%)`;
}
function safeLabel(text: string) {
  const label = document.createElement("span");
  label.textContent = text;
  return label;
}

export function PlayerDominanceGraph({
  data,
  edition,
}: {
  data: DominanceGraph;
  edition: string | null;
}) {
  const tr = useAppTranslations();
  const host = useRef<HTMLDivElement>(null);
  const graph = useRef<ForceGraph3DInstance<GraphNode, GraphLink> | null>(null);
  const [factionId, setFactionId] = useState("");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(paused);
  const [status, setStatus] = useState<"loading" | "ready" | "error">(
    "loading",
  );
  const [attempt, setAttempt] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);
  const rootLabel = tr("Root player");
  const cycleLabel = tr("Cycle member");
  const winLabel = tr("W");
  const lossLabel = tr("L");
  const visible = useMemo(() => {
    const nodes: GraphNode[] = data.nodes
      .filter((node) => !factionId || node.factionId === Number(factionId))
      .map((node) => ({ ...node }));
    const ids = new Set(nodes.map((node) => node.id));
    // Never let the graph library mutate the server-provided edge endpoints.
    const links: GraphLink[] = data.links
      .filter((link) => ids.has(link.source) && ids.has(link.target))
      .map((link) => ({ ...link }));
    return { nodes, links };
  }, [data, factionId]);
  const matches = useMemo(() => {
    const search = query.trim().toLocaleLowerCase(tr.locale);
    return visible.nodes.filter(
      (node) =>
        !search ||
        node.username.toLocaleLowerCase(tr.locale).includes(search) ||
        String(node.id).includes(search),
    );
  }, [visible.nodes, query, tr.locale]);
  const selected = data.nodes.find((node) => node.id === selectedId);
  const selectedFaction = data.factions.find(
    (faction) => faction.id === selected?.factionId,
  );
  const names = useMemo(
    () => new Map(data.nodes.map((node) => [node.id, node.username])),
    [data.nodes],
  );
  const connections = useMemo(
    () =>
      data.links.filter(
        (link) => link.source === selectedId || link.target === selectedId,
      ),
    [data.links, selectedId],
  );
  const profileHref = (id: number) =>
    `/players/${id}${edition ? `?edition=${encodeURIComponent(edition)}` : ""}`;

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => {
      setReducedMotion(preference.matches);
      if (preference.matches) setPaused(true);
    };
    update();
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    let disposed = false;
    let instance: ForceGraph3DInstance<GraphNode, GraphLink> | null = null;
    let observer: ResizeObserver | undefined;
    let fitFrame: number | undefined;
    const element = host.current;
    if (!element || !visible.nodes.length) {
      setStatus("ready");
      return;
    }
    setStatus("loading");
    async function mount() {
      try {
        const [
          { default: ForceGraph3D },
          { forceCollide, forceManyBody, forceLink },
        ] = await Promise.all([
          import("3d-force-graph"),
          import("d3-force-3d"),
        ]);
        if (disposed || !element) return;
        instance = new ForceGraph3D(element, {
          controlType: "orbit",
          rendererConfig: { alpha: true, antialias: true },
        }) as ForceGraph3DInstance<GraphNode, GraphLink>;
        graph.current = instance;
        instance
          .width(element.clientWidth)
          .height(element.clientHeight)
          .backgroundColor("#00000000")
          .showNavInfo(false)
          .nodeId("id")
          .nodeVal((node) => (node.root ? 10 : 4))
          .nodeRelSize(4)
          .nodeColor((node) => factionColor(node.factionId))
          .nodeOpacity(1)
          .nodeLabel((node) =>
            safeLabel(
              `${node.username} · ${node.id}${node.root ? ` · ${rootLabel}` : node.cyclic ? ` · ${cycleLabel}` : ""}`,
            ),
          )
          .linkColor((link) => (link.primary ? "#8792ad" : "#a4aabd"))
          .linkWidth((link) => (link.primary ? 1.1 : 0.45))
          .linkOpacity(0.55)
          .linkDirectionalArrowLength(4)
          .linkDirectionalArrowRelPos(1)
          .linkLabel((link) => {
            const source =
              typeof link.source === "object"
                ? link.source.id
                : Number(link.source);
            const target =
              typeof link.target === "object"
                ? link.target.id
                : Number(link.target);
            return safeLabel(
              `${names.get(source!) ?? source} → ${names.get(target!) ?? target} · ${link.wins} ${winLabel} / ${link.losses} ${lossLabel}`,
            );
          })
          .onNodeClick((node) => setSelectedId(node.id))
          .d3Force(
            "collide",
            forceCollide<GraphNode>((node) => (node.root ? 14 : 11)).iterations(
              2,
            ),
          )
          .d3Force("charge", forceManyBody<GraphNode>().strength(-100))
          .d3Force(
            "link",
            forceLink<GraphNode, GraphLink>()
              .id((node) => node.id)
              .distance(48),
          )
          .cooldownTicks(pausedRef.current ? 0 : 240)
          .graphData(visible);
        // The tick callback precedes mesh/world-matrix updates. Wait for a
        // rendered frame before measuring bounds, including an initially paused graph.
        let fitted = false;
        let ticks = 0;
        const fitOnce = () => {
          if (fitted || disposed) return;
          fitted = true;
          fitFrame = requestAnimationFrame(() => {
            fitFrame = requestAnimationFrame(() => {
              if (!disposed) instance?.zoomToFit(0, 48);
            });
          });
        };
        instance.onEngineTick(() => {
          if (++ticks >= 30) fitOnce();
        });
        instance.onEngineStop(fitOnce);
        observer = new ResizeObserver(() => {
          if (element.clientWidth && element.clientHeight)
            instance?.width(element.clientWidth).height(element.clientHeight);
        });
        observer.observe(element);
        setStatus("ready");
      } catch {
        if (!disposed) {
          instance?._destructor();
          instance = null;
          graph.current = null;
          element?.replaceChildren();
          setStatus("error");
        }
      }
    }
    void mount();
    return () => {
      disposed = true;
      if (fitFrame !== undefined) cancelAnimationFrame(fitFrame);
      observer?.disconnect();
      instance?._destructor();
      if (graph.current === instance) graph.current = null;
      element.replaceChildren();
    };
  }, [visible, names, rootLabel, cycleLabel, winLabel, lossLabel, attempt]);

  useEffect(() => {
    pausedRef.current = paused;
    const instance = graph.current;
    if (!instance) return;
    instance.cooldownTicks(paused ? 0 : 240);
    if (!paused) instance.d3ReheatSimulation();
  }, [paused]);

  function focusPlayer(id: number) {
    setSelectedId(id);
    const node = visible.nodes.find((entry) => entry.id === id);
    if (
      !node ||
      !graph.current ||
      node.x === undefined ||
      node.y === undefined ||
      node.z === undefined
    )
      return;
    const distance = Math.hypot(node.x, node.y, node.z);
    const ratio = 1 + 100 / Math.max(1, distance);
    graph.current.cameraPosition(
      {
        x: distance ? node.x * ratio : 0,
        y: distance ? node.y * ratio : 0,
        z: distance ? node.z * ratio : 100,
      },
      { x: node.x, y: node.y, z: node.z },
      reducedMotion ? 0 : 500,
    );
  }

  return (
    <section className={styles.explorer} aria-label={tr("3D dominance graph")}>
      <p className={styles.summary}>
        {tr("{players} players · {links} connections · {factions} factions", {
          players: data.nodes.length,
          links: data.links.length,
          factions: data.factions.length,
        })}
      </p>
      <div className={styles.layout}>
        <div className={styles.stage}>
          <div ref={host} className={styles.canvas} aria-hidden="true" />
          {status === "loading" && (
            <p className={styles.overlay} role="status">
              {tr("Loading 3D graph…")}
            </p>
          )}
          {status === "error" && (
            <div className={styles.overlay} role="status">
              <p>
                {tr(
                  "The 3D view is unavailable. You can still browse players and connections using the controls.",
                )}
              </p>
              <button
                type="button"
                onClick={() => setAttempt((value) => value + 1)}
              >
                {tr("Retry")}
              </button>
            </div>
          )}
          {!visible.nodes.length && (
            <p className={styles.overlay}>
              {tr("No matching relationship records yet.")}
            </p>
          )}
          <p className={styles.caption}>
            {tr(
              "Drag to rotate · Scroll or pinch to zoom · Drag a player to move them",
            )}
          </p>
        </div>
        <aside className={styles.sidebar}>
          <div className={styles.controls}>
            <label>
              {tr("Faction")}
              <select
                value={factionId}
                onChange={(event) => {
                  setFactionId(event.target.value);
                  setSelectedId(null);
                }}
              >
                <option value="">{tr("All factions")}</option>
                {data.factions.map((faction) => (
                  <option key={faction.id} value={faction.id}>
                    {faction.username} · {faction.size}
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
            <label>
              {tr("Player")}
              <select
                value={
                  matches.some((node) => node.id === selectedId)
                    ? selectedId!
                    : ""
                }
                onChange={(event) => {
                  if (event.target.value)
                    focusPlayer(Number(event.target.value));
                  else setSelectedId(null);
                }}
              >
                <option value="">{tr("Select a player")}</option>
                {matches.map((node) => (
                  <option value={node.id} key={node.id}>
                    {node.username} · {node.id}
                  </option>
                ))}
              </select>
            </label>
            <div className={styles.actions}>
              <button
                type="button"
                aria-pressed={paused}
                onClick={() => setPaused((value) => !value)}
              >
                {paused ? tr("Resume layout") : tr("Pause layout")}
              </button>
              <button
                type="button"
                onClick={() =>
                  graph.current?.zoomToFit(reducedMotion ? 0 : 400, 48)
                }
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
                      backgroundColor: factionColor(selected.factionId),
                    }}
                    aria-hidden="true"
                  />
                  {selected.username}
                </h2>
                <p>
                  {selected.root
                    ? tr("Root player")
                    : selected.cyclic
                      ? tr("Cycle member")
                      : tr("Faction member")}
                  {selectedFaction ? ` · ${selectedFaction.username}` : ""}
                </p>
                <Link prefetch={false} href={profileHref(selected.id)}>
                  {tr("Player profile")} →
                </Link>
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
                  "Select a node or use the player selector to inspect connections.",
                )}
              </p>
            )}
          </div>
        </aside>
      </div>
      <details className={styles.rules}>
        <summary>{tr("How this graph works")}</summary>
        <p>
          {tr(
            "Arrows point from the dominating player to the dominated player. Both relationship lists contribute their first player and their second only when the win–loss margin matches first place. Repeated connections are merged.",
          )}
        </p>
        <p>
          {tr(
            "Factions follow the first player in each dominated-by list. Extra connections do not change factions. A root has no incoming connection in the complete graph; cycles and other rootless groups are labelled separately. Larger nodes are roots.",
          )}
        </p>
        <p>
          {tr(
            "Faction filters show connections within that faction. Player details retain all connections, including those to other factions. Layout forces reduce overlap in 3D, but nodes can still overlap in projection.",
          )}
        </p>
      </details>
    </section>
  );
}
