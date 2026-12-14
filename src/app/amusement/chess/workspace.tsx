"use client";
import { useEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { chessPalette, type ChessState } from "@/lib/ocl-chess-model";
import type {
  ChessModerationInput,
  ChessPixelInput,
} from "@/lib/ocl-chess-write-contracts";
import "./workspace.css";

const endpoint = "/api/games/ocl-chess";
const darkSwatchIndices = new Set([3, 5, 13, 15]);

export function ChessCanvas() {
  const tr = useAppTranslations();
  const connectionError = tr(
    "Canvas connection lost. Your selection is preserved.",
  );
  const [state, setState] = useState<ChessState | null>(null),
    [error, setError] = useState(""),
    [offline, setOffline] = useState(false),
    [busy, setBusy] = useState(false);
  const [color, setColor] = useState(5),
    [point, setPoint] = useState({ x: 0, y: 0 }),
    [zoom, setZoom] = useState(4),
    [showGrid, setShowGrid] = useState(false),
    [remaining, setRemaining] = useState(0);
  const [clear, setClear] = useState(false),
    [width, setWidth] = useState(1),
    [height, setHeight] = useState(1);
  const canvas = useRef<HTMLCanvasElement>(null),
    view = useRef<HTMLDivElement>(null);
  const pending = useRef<ChessPixelInput | null>(null);
  const [retry, setRetry] = useState(false);
  const deadline = useRef(0),
    writing = useRef(false),
    generation = useRef(0);
  const drag = useRef<{
    pointerId: number;
    x: number;
    y: number;
    left: number;
    top: number;
    moved: boolean;
    multipleTouches: boolean;
  } | null>(null);

  function cancelDrag(pointerId: number) {
    if (drag.current?.pointerId === pointerId) drag.current = null;
  }

  useEffect(() => {
    const viewport = view.current;
    if (!viewport) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      if (!width || !height) return;
      const fitZoom =
        width < 640
          ? Math.min(32, Math.max(2, Math.floor((width - 24) / 128)))
          : Math.min(32, Math.max(2, Math.ceil(Math.max(width, height) / 128)));
      setZoom(fitZoom);
      observer.disconnect();
    });
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  function receive(data: ChessState) {
    setState((old) => (!old || data.revision >= old.revision ? data : old));
    deadline.current = Date.now() + Math.max(0, data.nextAt - data.serverTime);
    setRemaining(
      Math.max(0, Math.ceil((data.nextAt - data.serverTime) / 1000)),
    );
  }

  useEffect(() => {
    let stopped = false;
    let reading = false;
    const controller = new AbortController();
    async function poll() {
      if (!writing.current && !reading && !document.hidden) {
        reading = true;
        const g = generation.current;
        try {
          const response = await fetch(endpoint, {
            cache: "no-store",
            signal: AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]),
          });
          if (!response.ok) throw Error();
          const data = await response.json();
          if (!stopped && g === generation.current) {
            receive(data);
            setOffline(false);
          }
        } catch {
          if (!stopped) setOffline(true);
        } finally {
          reading = false;
        }
      }
    }
    void poll();
    const timer = setInterval(() => void poll(), 3000),
      clock = setInterval(
        () =>
          setRemaining(
            Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)),
          ),
        250,
      );
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
      clearInterval(clock);
    };
  }, [connectionError]);

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx || !state) return;
    for (let i = 0; i < 16384; i++) {
      ctx.fillStyle = chessPalette[parseInt(state.pixels[i], 16)];
      ctx.fillRect(i % 128, Math.floor(i / 128), 1, 1);
    }
  }, [state]);

  async function submit(
    command: ChessPixelInput | ChessModerationInput,
    admin = false,
  ) {
    if (writing.current) return;
    writing.current = true;
    generation.current++;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: admin ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
        signal: AbortSignal.timeout(10000),
      });
      const data = await response.json();
      if (!response.ok) {
        if (response.status < 500) pending.current = null;
        throw Error(data.error);
      }
      receive(data);
      pending.current = null;
      setClear(false);
    } catch (e) {
      setError(
        e instanceof Error
          ? tr(e.message)
          : tr("Save could not be confirmed. Retry the same pixel."),
      );
    } finally {
      setRetry(!!pending.current);
      writing.current = false;
      setBusy(false);
    }
  }

  const statusText = offline ? connectionError : state ? error : tr("Loading…");
  const clearW = Math.max(1, Math.min(128 - point.x, width || 1));
  const clearH = Math.max(1, Math.min(128 - point.y, height || 1));

  return (
    <section className="chess-workspace">
      <div className="chess-hud-bar">
        <header className="chess-hud-pill chess-hud-brand">
          <h1>{tr("OCL Chess")}</h1>
          {state && (
            <span
              className={`chess-status-badge${state.enabled ? " is-open" : " is-paused"}`}
            >
              <span className="chess-status-dot" aria-hidden="true" />
              <span>
                {state.enabled ? tr("Canvas open") : tr("Canvas paused")}
              </span>
            </span>
          )}
        </header>

        <div className="chess-hud-pill chess-hud-tools">
          <div className="chess-zoom-group" role="group" aria-label={tr("Zoom")}>
            <button
              type="button"
              className="chess-hud-btn"
              disabled={zoom <= 2}
              onClick={() => setZoom((z) => Math.max(2, z / 2))}
              aria-label={tr("Zoom out")}
            >
              −
            </button>
            <span className="chess-zoom-readout">{zoom}×</span>
            <button
              type="button"
              className="chess-hud-btn"
              disabled={zoom >= 32}
              onClick={() => setZoom((z) => Math.min(32, z * 2))}
              aria-label={tr("Zoom in")}
            >
              +
            </button>
          </div>
          <button
            type="button"
            className={`chess-hud-toggle${showGrid ? " is-active" : ""}`}
            aria-pressed={showGrid}
            onClick={() => {
              setShowGrid((g) => {
                const next = !g;
                if (next && zoom < 4) setZoom(4);
                return next;
              });
            }}
          >
            {tr("Grid")}
          </button>
          {state?.admin && (
            <details className="chess-administration">
              <summary className="chess-admin-trigger">
                {tr("Canvas administration")}
              </summary>
              <div className="chess-admin-popover">
                <button
                  type="button"
                  className="chess-admin-action"
                  disabled={busy}
                  onClick={() =>
                    void submit(
                      {
                        action: "toggle",
                        enabled: !state.enabled,
                        expectedRevision: state.revision,
                      },
                      true,
                    )
                  }
                >
                  {state.enabled ? tr("Pause canvas") : tr("Open canvas")}
                </button>
                <div className="chess-admin-clear-section">
                  <p className="chess-admin-hint">
                    {tr("Clear a rectangle starting at the selected cell.")}
                  </p>
                  <div className="chess-admin-dims">
                    <label>
                      <span>{tr("Width")}</span>
                      <input
                        type="number"
                        min={1}
                        max={128 - point.x}
                        value={width}
                        onChange={(e) => setWidth(Number(e.target.value))}
                      />
                    </label>
                    <label>
                      <span>{tr("Height")}</span>
                      <input
                        type="number"
                        min={1}
                        max={128 - point.y}
                        value={height}
                        onChange={(e) => setHeight(Number(e.target.value))}
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    className="chess-admin-danger"
                    disabled={busy}
                    onClick={() => setClear(true)}
                  >
                    {tr("Clear region")}
                  </button>
                  {clear && (
                    <div role="alert" className="chess-admin-confirm">
                      <p>
                        {tr(
                          "This removes saved pixels in the selected rectangle.",
                        )}{" "}
                        ({point.x}, {point.y}) {width}×{height}
                      </p>
                      <div className="chess-admin-confirm-actions">
                        <button
                          type="button"
                          className="chess-admin-danger"
                          disabled={busy}
                          onClick={() =>
                            void submit(
                              {
                                action: "clear",
                                ...point,
                                width,
                                height,
                                expectedRevision: state.revision,
                              },
                              true,
                            )
                          }
                        >
                          {tr("Confirm clear")}
                        </button>
                        <button
                          type="button"
                          className="chess-admin-action"
                          onClick={() => setClear(false)}
                        >
                          {tr("Cancel")}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </details>
          )}
        </div>
      </div>

      <div className="chess-stage">
        <div
          className="chess-viewport"
          ref={view}
          onWheel={(e) => {
            if (!e.ctrlKey && !e.metaKey) return;
            e.preventDefault();
            setZoom((z) =>
              e.deltaY < 0 ? Math.min(32, z * 2) : Math.max(2, z / 2),
            );
          }}
          onPointerDown={(e) => {
            if (e.button !== 0) return;
            if (drag.current) {
              if (
                e.pointerType === "touch" &&
                e.pointerId !== drag.current.pointerId
              )
                drag.current.multipleTouches = true;
              return;
            }
            if (!e.isPrimary) return;
            const v = view.current!;
            drag.current = {
              pointerId: e.pointerId,
              x: e.clientX,
              y: e.clientY,
              left: v.scrollLeft,
              top: v.scrollTop,
              moved: false,
              multipleTouches: false,
            };
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current,
              v = view.current;
            if (!d || d.pointerId !== e.pointerId || !v) return;
            if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) d.moved = true;
            if (d.moved) {
              v.scrollLeft = d.left + d.x - e.clientX;
              v.scrollTop = d.top + d.y - e.clientY;
            }
          }}
          onPointerCancel={(e) => cancelDrag(e.pointerId)}
          onLostPointerCapture={(e) => {
            if (e.target === e.currentTarget) cancelDrag(e.pointerId);
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            if (!d || d.pointerId !== e.pointerId) return;
            drag.current = null;
            if (d.moved || d.multipleTouches || busy || retry) return;
            const rect = canvas.current!.getBoundingClientRect();
            const x = Math.floor((e.clientX - rect.left) / zoom),
              y = Math.floor((e.clientY - rect.top) / zoom);
            if (x >= 0 && x < 128 && y >= 0 && y < 128) setPoint({ x, y });
          }}
        >
          <div
            className="chess-board-frame"
            style={{
              width: 128 * zoom,
              height: 128 * zoom,
            }}
          >
            <canvas
              ref={canvas}
              width={128}
              height={128}
              className="chess-canvas"
              aria-label={tr("Shared pixel canvas")}
            />
            {showGrid && zoom >= 4 && (
              <div
                className="chess-grid-overlay"
                aria-hidden="true"
                style={{
                  backgroundSize: `${zoom}px ${zoom}px`,
                }}
              />
            )}
            {clear && (
              <div
                className="chess-clear-preview"
                aria-hidden="true"
                style={{
                  left: point.x * zoom,
                  top: point.y * zoom,
                  width: clearW * zoom,
                  height: clearH * zoom,
                }}
              />
            )}
            <div
              className="chess-selection"
              aria-hidden="true"
              style={{
                left: point.x * zoom,
                top: point.y * zoom,
                width: zoom,
                height: zoom,
              }}
            >
              <span
                className="chess-selection-fill"
                style={{ background: chessPalette[color] }}
              />
            </div>
          </div>
        </div>

        <div className="chess-controls">
          <div className="chess-palette" aria-label={tr("Pixel color")}>
            {chessPalette.map((hex, i) => (
              <button
                key={hex}
                type="button"
                aria-label={`${i + 1}: ${hex}`}
                aria-pressed={color === i}
                title={hex}
                disabled={busy || retry}
                onClick={() => setColor(i)}
                style={{
                  background: hex,
                  color: darkSwatchIndices.has(i) ? "#ffffff" : "#111111",
                }}
              >
                {color === i && (
                  <svg
                    viewBox="0 0 16 16"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <polyline points="3.5 8.5 6.8 11.8 12.8 4.8" />
                  </svg>
                )}
              </button>
            ))}
          </div>

          <div className="chess-toolbar">
            <div className="chess-coords">
              <label>
                <span>X</span>
                <input
                  type="number"
                  disabled={busy || retry}
                  min={0}
                  max={127}
                  value={point.x}
                  onChange={(e) =>
                    setPoint((p) => ({
                      ...p,
                      x: Math.max(0, Math.min(127, Number(e.target.value))),
                    }))
                  }
                />
              </label>
              <label>
                <span>Y</span>
                <input
                  type="number"
                  disabled={busy || retry}
                  min={0}
                  max={127}
                  value={point.y}
                  onChange={(e) =>
                    setPoint((p) => ({
                      ...p,
                      y: Math.max(0, Math.min(127, Number(e.target.value))),
                    }))
                  }
                />
              </label>
            </div>

            <div className="chess-submit-group">
              {state && (
                <output
                  className={`chess-cooldown${remaining > 0 ? " is-waiting" : " is-ready"}`}
                >
                  {remaining > 0 ? `${remaining}s` : tr("Ready")}
                </output>
              )}
              {state && !state.signedIn ? (
                <a href="/login" className="chess-signin-link">
                  {tr("Sign in with osu! to continue.")}
                </a>
              ) : null}
              <button
                type="button"
                className="chess-confirm-btn"
                disabled={
                  busy ||
                  !state?.signedIn ||
                  (!retry && (!state.enabled || remaining > 0))
                }
                onClick={() => {
                  pending.current ??= {
                    ...point,
                    color,
                    requestId: crypto.randomUUID(),
                  };
                  void submit(pending.current);
                }}
              >
                <span
                  className="chess-cta-dot"
                  aria-hidden="true"
                  style={{ background: chessPalette[color] }}
                />
                <span>
                  {busy
                    ? tr("Saving…")
                    : retry
                      ? tr("Retry pixel")
                      : tr("Confirm pixel")}
                </span>
              </button>
            </div>
          </div>

          <p role="status" className="chess-status-line">
            {statusText}
          </p>
        </div>
      </div>
    </section>
  );
}
