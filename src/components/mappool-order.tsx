"use client";

import { useAppTranslations } from "@/i18n/shared";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { usePendingRefresh } from "./use-pending-refresh";
import { LoadingRegion } from "./loading-region";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import { baseDifficulty, displayDifficulty } from "@/lib/difficulty-display";
import {
  formatBeatmapDuration,
  formatBeatmapNumber,
  slotLabel,
  type MappoolCategory,
} from "@/lib/mappool-model";
import { mappoolDisplayName } from "@/lib/mappool-label";
import { BeatmapCover } from "./beatmap-cover";
import "./mappool-row-layout.css";

type Entry = MappoolWorkspace["entries"][number];
type Target = { id: string; after: boolean };

function slotDifficulties(entry: Entry, category: MappoolCategory) {
  const { metadata } = entry;
  const input = {
    beatmapId: entry.beatmapId,
    category,
    base: baseDifficulty(metadata),
    ruleset: metadata.mode,
    attributes: metadata.attributes,
    snapshot: metadata.difficultySnapshot,
    checksum: metadata.checksum,
  };
  const adjusted =
    category === "HD" ||
    category === "HR" ||
    category === "DT" ||
    category === "FM";
  const variants = (
    category === "FM" ? (["HD", "HR"] as const) : ([""] as const)
  ).map((fm) => displayDifficulty(input, { adjusted, fm }));
  const adjustedCombo = variants.find(
    ({ attributes }) => attributes?.maxCombo != null,
  )?.attributes?.maxCombo;
  const baseCombo = metadata.maxCombo ?? null;
  const sameCombo = variants[0].ruleset === "osu";
  return {
    variants,
    maxCombo:
      category === "FM"
        ? (baseCombo ?? (sameCombo ? adjustedCombo : null))
        : (adjustedCombo ?? (!adjusted || sameCombo ? baseCombo : null)),
    freeModBase:
      category === "FM"
        ? displayDifficulty(input, { adjusted: false, fm: "" })
        : undefined,
  };
}

function SlotStats({
  entry,
  category,
}: {
  entry: Entry;
  category: MappoolCategory;
}) {
  const tr = useAppTranslations();
  const { variants, freeModBase, maxCombo } = slotDifficulties(entry, category);
  const [first] = variants;
  const timing = (freeModBase ?? first).values;
  const rows = freeModBase ? [freeModBase, ...variants] : variants;
  return (
    <div
      className="mappool-stat-block"
      role="group"
      aria-label={tr("Beatmap stats")}
      data-free-mod={freeModBase ? "" : undefined}
    >
      {rows.map((item) => {
        const isFreeModBase = item === freeModBase;
        const tone = isFreeModBase
          ? "FM"
          : freeModBase
            ? (item.configuration ?? category)
            : category;
        const srTitle =
          item.status === "missing"
            ? tr("Not calculated")
            : isFreeModBase
              ? tr("Base SR")
              : freeModBase
                ? (item.configuration ?? undefined)
                : undefined;
        return (
          <div
            key={isFreeModBase ? "FM" : (item.configuration ?? category)}
            className="mappool-stat-row"
            data-stat-tone={tone}
          >
            <div className="mappool-stat-tile" title={srTitle}>
              <span className="mappool-stat-key">{tr("SR")}</span>
              <span className="mappool-stat-val">
                {formatBeatmapNumber(item.values.stars, 2)}
              </span>
            </div>
            <div className="mappool-stat-tile">
              <span className="mappool-stat-key">{tr("CS")}</span>
              <span className="mappool-stat-val">
                {formatBeatmapNumber(item.values.cs)}
              </span>
            </div>
            <div className="mappool-stat-tile">
              <span className="mappool-stat-key">{tr("AR")}</span>
              <span className="mappool-stat-val">
                {formatBeatmapNumber(item.values.ar)}
              </span>
            </div>
            <div className="mappool-stat-tile">
              <span className="mappool-stat-key">{tr("OD")}</span>
              <span className="mappool-stat-val">
                {formatBeatmapNumber(item.values.od)}
              </span>
            </div>
          </div>
        );
      })}
      <div className="mappool-timing-row" data-stat-tone={category}>
        <div className="mappool-timing-pill">
          <span>{tr("BPM")}</span>
          <strong>{formatBeatmapNumber(timing.bpm)}</strong>
        </div>
        <div className="mappool-timing-pill">
          <span>{tr("Length")}</span>
          <strong>{formatBeatmapDuration(timing.duration)}</strong>
        </div>
        <div className="mappool-timing-pill" title={tr("Max combo")}>
          <span>{tr("Combo")}</span>
          <strong>
            {maxCombo == null ? "—" : `${formatBeatmapNumber(maxCombo)}×`}
          </strong>
        </div>
      </div>
    </div>
  );
}

function BidCopyPill({ beatmapId }: { beatmapId: number }) {
  const tr = useAppTranslations();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="secondary mappool-bid-pill"
      aria-label={tr("Copy beatmap ID: {id}", { id: beatmapId })}
      title={tr("Copy beatmap ID: {id}", { id: beatmapId })}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(String(beatmapId));
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1100);
        } catch {
          // Clipboard unavailable
        }
      }}
    >
      <span className="sr-only">{tr("BID")} </span>
      {copied ? "✓" : beatmapId}
    </button>
  );
}

export function MappoolOrder({
  url,
  pool,
  category,
  entries,
  plannedCount = 0,
  editable,
  actionsHost,
  onFeedback,
  renderActions,
  renderNote,
  renderTray,
  renderPlaceholder,
  onEntryClick,
}: {
  url: string;
  pool: MappoolWorkspace["pools"][number];
  category: MappoolCategory;
  entries: Entry[];
  plannedCount?: number;
  editable: boolean;
  actionsHost: HTMLElement | null;
  onFeedback: (message: string, failed?: boolean) => void;
  renderActions: (entry: Entry, disabled: boolean) => ReactNode;
  renderNote?: (entry: Entry) => ReactNode;
  renderTray?: (entry: Entry) => ReactNode;
  renderPlaceholder?: (position: number) => ReactNode;
  onEntryClick?: (entry: Entry, event: MouseEvent<HTMLLIElement>) => void;
}) {
  const tr = useAppTranslations();

  const { refreshing, refresh } = usePendingRefresh();
  const helpId = useId();
  const list = useRef<HTMLOListElement>(null);
  const [order, setOrder] = useState(entries.map((e) => e.id));
  const [version, setVersion] = useState(pool.version);
  const [requestPending, setBusy] = useState(false);
  const saving = useRef(false);
  const [dragging, setDragging] = useState<string | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const pointer = useRef<{
    id: string;
    pointerId: number;
    x: number;
    y: number;
    version: number;
  } | null>(null);
  const frame = useRef(0);
  const busy = requestPending || refreshing;
  if (version !== pool.version) {
    setVersion(pool.version);
    setOrder(entries.map((e) => e.id));
    setDragging(null);
    setTarget(null);
  }
  useEffect(
    () => () => {
      pointer.current = null;
      cancelAnimationFrame(frame.current);
    },
    [pool.version],
  );
  const changed = order.some((id, i) => id !== entries[i]?.id);
  const canMove = editable && !busy;
  const ordered = order.flatMap((id) => entries.filter((e) => e.id === id));
  type RenderRow =
    | { kind: "entry"; entry: Entry; index: number }
    | { kind: "placeholder"; position: number };
  const rows: RenderRow[] = [];
  if (!plannedCount || !renderPlaceholder) {
    for (let index = 0; index < ordered.length; index++) {
      rows.push({ kind: "entry", entry: ordered[index], index });
    }
  } else if (changed) {
    for (let index = 0; index < ordered.length; index++) {
      rows.push({ kind: "entry", entry: ordered[index], index });
    }
    for (
      let position = ordered.length + 1;
      position <= plannedCount;
      position++
    ) {
      rows.push({ kind: "placeholder", position });
    }
  } else {
    const byPosition = new Map(
      ordered.map((entry, index) => [entry.position, { entry, index }]),
    );
    const maxFilled = ordered.reduce(
      (max, entry) => Math.max(max, entry.position),
      0,
    );
    const limit = Math.max(plannedCount, maxFilled);
    for (let position = 1; position <= limit; position++) {
      const found = byPosition.get(position);
      if (found) {
        rows.push({
          kind: "entry",
          entry: found.entry,
          index: found.index,
        });
      } else if (position <= plannedCount) {
        rows.push({ kind: "placeholder", position });
      }
    }
  }
  function cancelDrag(event?: PointerEvent<HTMLButtonElement>) {
    if (event && event.pointerId !== pointer.current?.pointerId) return;
    pointer.current = null;
    cancelAnimationFrame(frame.current);
    setDragging(null);
    setTarget(null);
  }
  function focusHandle(id: string) {
    requestAnimationFrame(() =>
      list.current
        ?.querySelector<HTMLButtonElement>(
          `[data-map-entry="${id}"] .mappool-drag-handle`,
        )
        ?.focus({ preventScroll: true }),
    );
  }
  function move(id: string, position: number) {
    if (!canMove || !order.includes(id)) return;
    const next = order.filter((value) => value !== id);
    next.splice(position, 0, id);
    if (next.every((value, i) => value === order[i])) return;
    setOrder(next);
    onFeedback(
      `${slotLabel(category, position + 1)} selected for beatmap ${entries.find((e) => e.id === id)!.beatmapId}. Save order to apply.`,
    );
    focusHandle(id);
  }
  function findTarget(): Target | null {
    const p = pointer.current;
    if (!p || p.version !== pool.version) return null;
    const hit = document
      .elementFromPoint(p.x, p.y)
      ?.closest<HTMLElement>("[data-map-entry]");
    if (!hit || !list.current?.contains(hit) || hit.dataset.mapEntry === p.id)
      return null;
    const rect = hit.getBoundingClientRect();
    return {
      id: hit.dataset.mapEntry!,
      after: p.y > rect.top + rect.height / 2,
    };
  }
  function trackDrag() {
    const p = pointer.current;
    if (!p || p.version !== pool.version) {
      cancelDrag();
      return;
    }
    const rect = list.current?.getBoundingClientRect();
    if (rect && p.x >= rect.left && p.x <= rect.right) {
      const delta = p.y < 100 ? -14 : p.y > innerHeight - 80 ? 14 : 0;
      if (delta) window.scrollBy(0, delta);
    }
    const next = findTarget();
    setTarget((previous) =>
      previous?.id === next?.id && previous?.after === next?.after
        ? previous
        : next,
    );
    frame.current = requestAnimationFrame(trackDrag);
  }
  function start(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (!canMove || saving.current || event.button !== 0) return;
    if (pointer.current) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    pointer.current = {
      id,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      version: pool.version,
    };
    setDragging(id);
    frame.current = requestAnimationFrame(trackDrag);
  }
  function drop(event: PointerEvent<HTMLButtonElement>) {
    const p = pointer.current;
    if (!p || event.pointerId !== p.pointerId) return;
    p.x = event.clientX;
    p.y = event.clientY;
    const destination = findTarget();
    cancelDrag();
    if (!destination || p.version !== pool.version) return;
    const remaining = order.filter((id) => id !== p.id);
    const index = remaining.indexOf(destination.id);
    if (index >= 0) move(p.id, index + Number(destination.after));
  }
  async function save() {
    if (!canMove || !changed || saving.current || pointer.current) return;
    saving.current = true;
    setBusy(true);
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reorder",
          poolId: pool.id,
          expectedVersion: pool.version,
          category,
          entryIds: order,
          confirmed: true,
        }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error ?? "The order could not be saved.");
      }
      onFeedback(`${category} order saved.`);
      refresh();
    } catch (error) {
      setOrder(entries.map((e) => e.id));
      onFeedback(
        `Order could not be confirmed. Refreshing the saved order. ${error instanceof Error ? error.message : "Check your connection before retrying."}`,
        true,
      );
      refresh();
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <>
      {busy && <LoadingRegion />}
      {editable && (
        <>
          <p id={helpId} className="sr-only">
            {tr(
              "Drag to a drop indicator, or use Arrow Up / Down, Home / End on a handle. Move buttons and the position picker also change the preview.",
            )}
          </p>
          {changed && (
            <div className="small mappool-order-dirty-note">
              <span>
                {tr("Unsaved order · ")}
                {category} {tr(" slots will be renumbered.")}
              </span>
              {!actionsHost && (
                <div className="mappool-order-dirty-actions">
                  <button
                    type="button"
                    className="secondary"
                    disabled={!changed || busy || !!dragging}
                    onClick={() => {
                      setOrder(entries.map((e) => e.id));
                      onFeedback("Saved order restored.");
                    }}
                  >
                    {tr("Reset order")}
                  </button>
                  <button
                    type="button"
                    className="primary"
                    disabled={!changed || busy || !!dragging}
                    aria-busy={busy}
                    onClick={save}
                  >
                    {tr("Save order")}
                  </button>
                </div>
              )}
            </div>
          )}
          {actionsHost &&
            createPortal(
              <>
                <button
                  type="button"
                  className="primary"
                  disabled={!changed || busy || !!dragging}
                  aria-busy={busy}
                  onClick={save}
                >
                  {tr("Save order")}
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={!changed || busy || !!dragging}
                  onClick={() => {
                    setOrder(entries.map((e) => e.id));
                    onFeedback("Saved order restored.");
                  }}
                >
                  {tr("Reset order")}
                </button>
              </>,
              actionsHost,
            )}
        </>
      )}
      <ol
        ref={list}
        className="mappool-order"
        aria-label={tr("{value0} map order", { value0: category })}
      >
        {rows.map((row) => {
          if (row.kind === "placeholder") {
            return renderPlaceholder?.(row.position);
          }
          const { entry, index } = row;
            const label = slotLabel(
              category,
              changed ? index + 1 : entry.position,
            );
            const dropClass =
              target?.id === entry.id
                ? target.after
                  ? " drop-after"
                  : " drop-before"
                : "";
            const badge = (
              <strong className="mappool-slot-badge" data-category={category}>
                {label}
              </strong>
            );
            const m = entry.metadata;
            const note = renderNote?.(entry);
            const hasChips = Boolean(note || entry.downloadMirror);
            const tray = renderTray?.(entry);
            return (
              <li
                key={entry.id}
                data-map-entry={entry.id}
                data-beatmap-id={entry.beatmapId}
                data-category={category}
                data-fm={category === "FM" ? "true" : undefined}
                data-tray={tray ? "discussion" : undefined}
                data-discussion-trigger={onEntryClick ? "" : undefined}
                className={`mappool-entry-controls${dragging === entry.id ? " is-dragging" : ""}${dropClass}`}
                onClick={
                  onEntryClick && !busy && !dragging
                    ? (event) => onEntryClick(entry, event)
                    : undefined
                }
              >
                <div className="mappool-slot-main">
                  <div className="mappool-slot-line1">
                    <div className="mappool-order-primary">
                      {editable && (
                        <button
                          type="button"
                          className="secondary mappool-drag-handle"
                          aria-label={tr("Move {value0}", { value0: label })}
                          aria-describedby={helpId}
                          disabled={!canMove}
                          onPointerDown={(event) => start(event, entry.id)}
                          onPointerMove={(event) => {
                            if (pointer.current?.pointerId === event.pointerId) {
                              pointer.current.x = event.clientX;
                              pointer.current.y = event.clientY;
                            }
                          }}
                          onPointerUp={drop}
                          onPointerCancel={cancelDrag}
                          onLostPointerCapture={cancelDrag}
                          onKeyDown={(event) => {
                            if (event.key === "Escape") cancelDrag();
                            const position =
                              event.key === "ArrowUp"
                                ? index - 1
                                : event.key === "ArrowDown"
                                  ? index + 1
                                  : event.key === "Home"
                                    ? 0
                                    : event.key === "End"
                                      ? ordered.length - 1
                                      : null;
                            if (
                              position !== null &&
                              !dragging &&
                              position >= 0 &&
                              position < ordered.length
                            ) {
                              event.preventDefault();
                              move(entry.id, position);
                            }
                          }}
                        >
                          <span aria-hidden="true">⠿</span>
                        </button>
                      )}
                      {badge}
                    </div>
                    <BidCopyPill beatmapId={entry.beatmapId} />
                    <a
                      className="mappool-slot-identity"
                      href={`https://osu.ppy.sh/beatmaps/${entry.beatmapId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <span className="mappool-slot-identity-track">
                        {m.artist && (
                          <span className="beatmap-artist">{m.artist} – </span>
                        )}
                        <strong>{m.title ?? `BID ${entry.beatmapId}`}</strong>
                        {m.difficulty && (
                          <span className="mappool-slot-diff">
                            {" "}
                            [{m.difficulty}]
                          </span>
                        )}
                        {m.mapper && (
                          <span className="mappool-slot-mapper">
                            {" · "}
                            {m.mapper}
                          </span>
                        )}
                      </span>
                    </a>
                  </div>

                  <div className="mappool-slot-mid">
                    <div className="mappool-entry-details">
                      <div className="mappool-slot-cover">
                        <BeatmapCover key={m.setId} setId={m.setId} compact />
                      </div>
                      {(entry.source || hasChips) && (
                        <div className="mappool-slot-meta-stack">
                          {entry.source && (
                            <p className="mappool-slot-source small muted">
                              {tr("Historical source")}:{" "}
                              {entry.source.editionName} ·{" "}
                              {mappoolDisplayName(
                                tr,
                                entry.source.poolName,
                                entry.source.poolId,
                              )}{" "}
                              · {entry.source.slot}
                            </p>
                          )}
                          {hasChips && (
                            <div className="mappool-slot-chips-row">
                              {note}
                              {entry.downloadMirror && (
                                <span className="mappool-calc-chip">
                                  {tr("Download mirror")}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                    <div className="mappool-slot-stats">
                      <SlotStats entry={entry} category={category} />
                    </div>
                  </div>

                  <footer className="mappool-slot-footer">
                    {editable && (
                      <div className="mappool-order-stepper">
                        <div className="actions mappool-move-arrows">
                          <button
                            type="button"
                            className="secondary"
                            disabled={!canMove || !!dragging || index === 0}
                            aria-label={tr("Move {value0} up", {
                              value0: label,
                            })}
                            onClick={() => move(entry.id, index - 1)}
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="secondary"
                            disabled={
                              !canMove ||
                              !!dragging ||
                              index === ordered.length - 1
                            }
                            aria-label={tr("Move {value0} down", {
                              value0: label,
                            })}
                            onClick={() => move(entry.id, index + 1)}
                          >
                            ↓
                          </button>
                        </div>
                        <label className="mappool-position">
                          <select
                            data-select-compact=""
                            aria-label={tr("Position for {value0}", {
                              value0: label,
                            })}
                            disabled={!canMove || !!dragging}
                            value={index + 1}
                            onChange={(event) =>
                              move(entry.id, Number(event.target.value) - 1)
                            }
                          >
                            {ordered.map((slot, i) => (
                              <option key={slot.id} value={i + 1}>
                                #{changed ? i + 1 : slot.position}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>
                    )}
                    {renderActions(entry, changed || busy || !!dragging)}
                  </footer>
                </div>
                {tray}
              </li>
            );
          })}
      </ol>
    </>
  );
}
