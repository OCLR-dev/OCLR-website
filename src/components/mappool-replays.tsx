"use client";

import { LoadingRegion } from "./loading-region";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { MappoolActionIcon } from "./mappool-action-icon";
import { MappoolBeatmapCache } from "./mappool-beatmap-cache";
import { usePendingRefresh } from "./use-pending-refresh";
import { useAppTranslations } from "@/i18n/shared";
import { useFormatter } from "next-intl";
import {
  beatmapCacheWrite,
  type BeatmapCacheStatus,
} from "@/lib/beatmap-cache-contract";
import type { MappoolWorkspace } from "@/lib/mappool-reads";
import type { ReplayItem } from "@/lib/mappool-replays";
import { notifyReplayListChanged } from "@/lib/replay-list-updates";
import { replayBeatmapMaxCombo } from "@/lib/replay-beatmap-combo";
import { REPLAY_MAX_BYTES, REPLAY_ENTRY_LIMIT } from "@/lib/replay-model";
import {
  deleteReplayWrite,
  preferredReplayWrite,
  uploadReplayWrite,
  type ReplayWriteCommand,
} from "@/lib/replay-write-contract";
import { slotLabel } from "@/lib/mappool-model";
import { beatmapLinks } from "@/lib/beatmap-links";
type Pool = MappoolWorkspace["pools"][number];
type Entry = MappoolWorkspace["entries"][number];
const uploadReceipt = uploadReplayWrite.response.pick({
  duplicate: true,
  version: true,
});
export function MappoolReplays({
  slug,
  pool,
  entry,
  canManage,
  canPlay,
  canManageCache,
  metadataRefreshUrl,
  playbackId,
  playbackOpen,
  onOpenPlayback,
  renderActions = (actions) => actions,
}: {
  slug: string;
  pool: Pool;
  entry: Entry;
  canManage: boolean;
  canPlay?: boolean;
  canManageCache?: boolean;
  metadataRefreshUrl?: string;
  playbackId?: string;
  playbackOpen?: boolean;
  onOpenPlayback?: (url: string, trigger: HTMLButtonElement) => void;
  renderActions?: (actions: ReactNode) => ReactNode;
}) {
  const tr = useAppTranslations(),
    format = useFormatter(),
    { refreshing, refresh } = usePendingRefresh(),
    id = useId();
  const url = uploadReplayWrite.path
    .replace("{edition}", slug)
    .replace("{entryId}", entry.id);
  const [expanded, setExpanded] = useState(false),
    [items, setItems] = useState<ReplayItem[]>([]);
  const [cacheOpen, setCacheOpen] = useState(false);
  const [cacheSaving, setCacheSaving] = useState(false);
  const [observedCache, setObservedCache] = useState<{
    version: number;
    cached: boolean;
  }>();
  const observeCache = useCallback((status: BeatmapCacheStatus) => {
    setObservedCache((previous) =>
      previous && previous.version > status.version
        ? previous
        : { version: status.version, cached: status.package !== null },
    );
  }, []);
  const cacheTrigger = useRef<HTMLButtonElement>(null);
  const cachePanel = useRef<HTMLDialogElement>(null);
  const showCacheAction = canPlay && canManageCache;
  const cached =
    observedCache && observedCache.version >= pool.version
      ? observedCache.cached
      : entry.beatmapCached;
  const slot = slotLabel(entry.category, entry.position);
  const [refreshedBeatmap, setRefreshedBeatmap] = useState<
    { version: number } & Pick<Entry, "beatmapId" | "metadata">
  >();
  const metadata =
    refreshedBeatmap &&
    refreshedBeatmap.version > pool.version &&
    refreshedBeatmap.beatmapId === entry.beatmapId
      ? refreshedBeatmap.metadata
      : entry.metadata;
  function comboText(summary: ReplayItem["summary"]) {
    const achieved = summary.performance?.maxCombo;
    if (achieved === undefined) return tr("Unavailable");
    const maximum = replayBeatmapMaxCombo(
      { beatmapId: entry.beatmapId, metadata },
      summary,
    );
    return `${format.number(achieved)} / ${maximum === undefined ? "—" : format.number(maximum)}`;
  }
  const [loaded, setLoaded] = useState(false),
    [reloading, setReloading] = useState(false);
  const [file, setFile] = useState<File | null>(null),
    [description, setDescription] = useState("");
  const [requestPending, setPending] = useState(false),
    [progress, setProgress] = useState(0);
  const [operation, setOperation] = useState<
    "upload" | "delete" | "refresh" | null
  >(null);
  const pending = requestPending || refreshing;
  const uploading = requestPending && operation === "upload";
  const refreshingData = operation === "refresh";
  const reloadLabel = metadataRefreshUrl
    ? tr("Reload replay list and beatmap metadata")
    : tr("Reload replay list");
  const [error, setError] = useState(""),
    [listError, setListError] = useState(""),
    [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState<ReplayItem | null>(null);
  const input = useRef<HTMLInputElement>(null),
    summary = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDialogElement>(null),
    reload = useRef<HTMLButtonElement>(null);
  const request = useRef<XMLHttpRequest | null>(null),
    listRequest = useRef<AbortController | null>(null);
  useLayoutEffect(() => {
    if (expanded && !panel.current?.open) panel.current?.showModal();
  }, [expanded]);
  useEffect(
    () => () => {
      request.current?.abort();
      listRequest.current?.abort();
      listRequest.current = null;
    },
    [url],
  );
  const [knownVersion, setKnownVersion] = useState(pool.version);
  const [observedCount, setObservedCount] = useState<{
    version: number;
    count: number;
  }>();
  const version = Math.max(knownVersion, pool.version);
  const writable = canManage;
  const count =
    observedCount &&
    (entry.replayCount === undefined || observedCount.version >= pool.version)
      ? observedCount.count
      : entry.replayCount;
  const hasReplays = count !== undefined && count > 0;
  const preview =
    !hasReplays && cached && (!metadata.mode || metadata.mode === "osu");
  const playLabel = preview ? tr("Auto preview") : tr("Open replay player");
  const triggerLabel = hasReplays
    ? tr("Saved replays ({value0})", { value0: count })
    : writable
      ? tr("Upload replays")
      : tr("Replays");
  const labeledTrigger = writable || hasReplays;
  async function load(
    atVersion = version,
    { showProgress = false, openWhenReady = false } = {},
  ) {
    listRequest.current?.abort();
    const controller = new AbortController();
    listRequest.current = controller;
    setReloading(showProgress);
    setListError("");
    try {
      const response = await fetch(url, {
        cache: "no-store",
        signal: controller.signal,
      });
      const data = await response.json();
      if (listRequest.current !== controller || controller.signal.aborted)
        return;
      if (!response.ok) throw new Error(data.error);
      setItems(data);
      setObservedCount({ version: atVersion, count: data.length });
      setLoaded(true);
      return true;
    } catch (err) {
      if (listRequest.current !== controller || controller.signal.aborted)
        return;
      const message =
        err instanceof Error && err.message
          ? tr(err.message)
          : tr("Could not load replays. Retry the list.");
      setListError(
        showProgress && metadataRefreshUrl
          ? tr("Could not refresh the replay list: {message}", { message })
          : message,
      );
    } finally {
      if (listRequest.current === controller) {
        listRequest.current = null;
        setReloading(false);
        if (
          openWhenReady &&
          !controller.signal.aborted &&
          summary.current === document.activeElement
        )
          setExpanded(true);
      }
    }
  }
  async function refreshBeatmapMetadata(refreshUrl: string) {
    const failure = tr("Could not refresh beatmap metadata.");
    try {
      const response = await fetch(refreshUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "entry_refresh",
          confirmed: true,
          poolId: pool.id,
          entryId: entry.id,
          expectedVersion: version,
        }),
      });
      const saved: Partial<Pick<MappoolWorkspace, "pools" | "entries">> & {
        error?: string;
      } = await response.json();
      if (!response.ok) {
        setError(
          typeof saved?.error === "string"
            ? tr("Could not refresh beatmap metadata: {message}", {
                message: tr(saved.error),
              })
            : failure,
        );
        if (response.status === 409) refresh();
        return false;
      }
      const updatedPool = saved.pools?.find((item) => item.id === pool.id);
      const updatedEntry = saved.entries?.find(
        (item) =>
          item.id === entry.id &&
          item.poolId === pool.id &&
          item.beatmapId === entry.beatmapId,
      );
      if (
        !updatedPool ||
        !Number.isSafeInteger(updatedPool.version) ||
        updatedPool.version <= version ||
        !updatedEntry?.metadata
      ) {
        setError(failure);
        refresh();
        return false;
      }
      setRefreshedBeatmap({
        beatmapId: updatedEntry.beatmapId,
        metadata: updatedEntry.metadata,
        version: updatedPool.version,
      });
      setKnownVersion(updatedPool.version);
      refresh();
      return true;
    } catch {
      setError(failure);
      return false;
    }
  }
  async function reloadReplays() {
    if (pending || listRequest.current) return;
    setError("");
    if (!metadataRefreshUrl) {
      await load(version, { showProgress: true });
      return;
    }
    setPending(true);
    setOperation("refresh");
    setStatus("");
    try {
      const [listUpdated, metadataUpdated] = await Promise.all([
        load(version, { showProgress: true }),
        refreshBeatmapMetadata(metadataRefreshUrl),
      ]);
      if (listUpdated && metadataUpdated)
        setStatus(tr("Replay list and beatmap metadata refreshed."));
    } finally {
      setOperation(null);
      setPending(false);
    }
  }
  async function changePreference(item: ReplayItem) {
    if (pending || !writable) return;
    const failure = tr("Could not update the preferred replay. Try again.");
    setOperation(null);
    setPending(true);
    setError("");
    setStatus("");
    let listVersion = version;
    try {
      const response = await fetch(`${url}/${item.id}`, {
        method: preferredReplayWrite.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expectedVersion: version,
          confirmed: true,
          preferred: !item.preferred,
        }),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const error = preferredReplayWrite.error.safeParse(body);
        throw new Error(error.success ? error.data.error : failure);
      }
      const receipt = preferredReplayWrite.response.safeParse(body);
      if (!receipt.success) throw new Error(failure);
      const { preferredReplayId, version: savedVersion } = receipt.data;
      listVersion = savedVersion;
      setKnownVersion(savedVersion);
      setItems((current) =>
        current.map((replay) => ({
          ...replay,
          preferred: replay.id === preferredReplayId,
        })),
      );
      notifyReplayListChanged(url);
      setStatus(tr("Preferred replay updated."));
    } catch (error) {
      setError(error instanceof Error ? error.message : failure);
    } finally {
      await load(listVersion);
      refresh();
      setPending(false);
    }
  }
  async function upload(event: FormEvent) {
    event.preventDefault();
    if (!file || pending || !writable) return;
    if (!/\.osr$/i.test(file.name) || file.size > REPLAY_MAX_BYTES) {
      setError(tr("Choose a stable .osr replay up to 8 MiB."));
      return;
    }
    setPending(true);
    setError("");
    setStatus("");
    setOperation("upload");
    setProgress(0);
    const form = new FormData();
    form.set("file", file);
    form.set("description", description);
    form.set("expectedVersion", String(version));
    form.set("confirmed", "true");
    let listVersion = version;
    try {
      const result = await new Promise<{ duplicate: boolean; version: number }>(
        (resolve, reject) => {
          const xhr = new XMLHttpRequest();
          request.current = xhr;
          xhr.open(uploadReplayWrite.method, url);
          xhr.timeout = 30000;
          xhr.upload.onprogress = (e) => {
            if (e.lengthComputable)
              setProgress(Math.round((e.loaded * 100) / e.total));
          };
          xhr.onload = () => {
            try {
              const data: unknown = JSON.parse(xhr.responseText);
              if (xhr.status >= 200 && xhr.status < 300) {
                resolve(uploadReceipt.parse(data));
              } else {
                const failure = uploadReplayWrite.error.safeParse(data);
                reject(
                  new Error(
                    (failure.success && failure.data.error) ||
                      tr("Replay upload failed. Retry the file."),
                  ),
                );
              }
            } catch {
              reject(new Error(tr("Replay upload failed. Retry the file.")));
            }
          };
          const interrupted = () =>
            reject(
              new Error(
                tr(
                  "Upload interrupted. Reload the list and retry; an already saved file will not be added twice.",
                ),
              ),
            );
          xhr.onerror = interrupted;
          xhr.onabort = interrupted;
          xhr.ontimeout = interrupted;
          xhr.send(form);
        },
      );
      setKnownVersion(result.version);
      listVersion = result.version;
      if (!result.duplicate) {
        notifyReplayListChanged(url);
        if (count !== undefined)
          setObservedCount({ version: result.version, count: count + 1 });
      }
      setStatus(
        result.duplicate
          ? tr("This file is already attached. No duplicate was created.")
          : tr("Replay uploaded."),
      );
      setFile(null);
      setDescription("");
      if (input.current) input.current.value = "";
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Replay upload failed. Retry the file."),
      );
    } finally {
      request.current = null;
      await load(listVersion);
      refresh();
      setPending(false);
    }
  }
  async function remove() {
    if (!deleting || pending || !writable) return;
    const failure = tr("Replay deletion failed. Reload and retry.");
    setOperation("delete");
    setPending(true);
    setError("");
    setStatus("");
    let listVersion = version;
    try {
      const command: ReplayWriteCommand = {
        expectedVersion: version,
        confirmed: true,
      };
      const response = await fetch(`${url}/${deleting.id}`, {
        method: deleteReplayWrite.method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(command),
      });
      const body: unknown = await response.json();
      if (!response.ok) {
        const error = deleteReplayWrite.error.safeParse(body);
        throw new Error(error.success ? error.data.error : failure);
      }
      const parsed = deleteReplayWrite.response.safeParse(body);
      if (!parsed.success) throw new Error(failure);
      setKnownVersion(parsed.data.version);
      listVersion = parsed.data.version;
      if (parsed.data.removed) {
        notifyReplayListChanged(url);
        setItems((current) =>
          current.filter((item) => item.id !== deleting.id),
        );
        if (count !== undefined)
          setObservedCount({
            version: parsed.data.version,
            count: Math.max(0, count - 1),
          });
      }
      setDeleting(null);
      setStatus(tr("Replay deleted."));
    } catch (err) {
      setError(err instanceof Error ? err.message : failure);
      setDeleting(null);
    } finally {
      await load(listVersion);
      refresh();
      setPending(false);
      requestAnimationFrame(() => reload.current?.focus());
    }
  }
  return (
    <section
      className="mappool-replays"
      aria-label={tr("Replays for {value0}", { value0: slot })}
    >
      {pending && !deleting && operation === "delete" && <LoadingRegion />}
      {renderActions(
        <>
          <button
            type="button"
            ref={summary}
            className={`secondary ${labeledTrigger ? "mappool-labeled-action" : "mappool-icon-action"}`}
            data-has-replays={hasReplays ? "true" : undefined}
            aria-label={triggerLabel}
            title={triggerLabel}
            aria-haspopup="dialog"
            aria-expanded={expanded}
            aria-controls={`${id}-panel`}
            onClick={(event) => {
              if (hasReplays) {
                if (listRequest.current) return;
                event.currentTarget.focus({ preventScroll: true });
              } else setExpanded(true);
              void load(version, { openWhenReady: hasReplays });
            }}
          >
            <MappoolActionIcon kind="replays" />
            {labeledTrigger && <span>{triggerLabel}</span>}
          </button>
          {canPlay && onOpenPlayback && (
            <button
              type="button"
              className="secondary mappool-labeled-action mappool-replay-action"
              disabled={!hasReplays && !preview}
              title={
                hasReplays || preview ? playLabel : tr("No replays attached.")
              }
              aria-haspopup="dialog"
              aria-expanded={playbackOpen}
              aria-controls={playbackOpen ? playbackId : undefined}
              onClick={(event) => {
                onOpenPlayback(url, event.currentTarget);
              }}
            >
              <MappoolActionIcon kind="play" />
              <span>{playLabel}</span>
            </button>
          )}
          {showCacheAction && (
            <button
              type="button"
              ref={cacheTrigger}
              className="secondary mappool-labeled-action"
              data-cached={cached ? "true" : undefined}
              aria-haspopup="dialog"
              aria-expanded={cacheOpen}
              aria-controls={`${id}-cache`}
              onClick={() => {
                setCacheOpen(true);
                cachePanel.current?.showModal();
              }}
            >
              <MappoolActionIcon kind={cached ? "cached" : "cache"} />
              <span>{cached ? tr("Cached") : tr("Beatmap cache")}</span>
            </button>
          )}
        </>,
      )}
      {showCacheAction && (
        <dialog
          ref={cachePanel}
          id={`${id}-cache`}
          className="mappool-cache-dialog"
          aria-labelledby={`${id}-cache-title`}
          aria-describedby={`${id}-cache-map`}
          onCancel={(event) => {
            if (cacheSaving) event.preventDefault();
          }}
          onClose={() => {
            setCacheOpen(false);
            cacheTrigger.current?.focus();
          }}
        >
          <header className="replay-dialog-heading">
            <div className="replay-dialog-title-wrap">
              <span
                className="mappool-slot-badge"
                data-category={entry.category}
                aria-hidden="true"
              >
                {slot}
              </span>
              <div className="replay-dialog-title-stack">
                <div className="replay-dialog-title-row">
                  <h3 id={`${id}-cache-title`}>{tr("Server beatmap cache")}</h3>
                  <span className="replay-meta-pill">
                    {tr("BID")} {entry.beatmapId}
                  </span>
                </div>
                <p id={`${id}-cache-map`} className="small muted">
                  {slot} · {tr("Beatmap ID")} {entry.beatmapId}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="secondary mappool-icon-action replay-dialog-icon-btn"
              aria-label={tr("Close")}
              title={tr("Close")}
              disabled={cacheSaving}
              onClick={() => cachePanel.current?.close()}
            >
              <span aria-hidden="true">×</span>
            </button>
          </header>
          <div className="mappool-cache-body">
            {cacheOpen && (
              <MappoolBeatmapCache
                url={beatmapCacheWrite.path
                  .replace("{edition}", slug)
                  .replace("{entryId}", entry.id)}
                version={version}
                officialUrl={beatmapLinks(entry.beatmapId, metadata.setId).web}
                disabled={pending}
                onSavingChange={setCacheSaving}
                onStatus={observeCache}
                onChanged={(newVersion) => {
                  notifyReplayListChanged(url);
                  setKnownVersion(newVersion);
                  refresh();
                }}
              />
            )}
          </div>
        </dialog>
      )}
      <dialog
        ref={panel}
        id={`${id}-panel`}
        className={
          deleting
            ? "replay-dialog replay-delete-dialog oclr-dialog oclr-dialog--sm oclr-dialog--danger"
            : "replay-dialog"
        }
        aria-labelledby={deleting ? `${id}-delete-title` : `${id}-title`}
        aria-describedby={deleting ? undefined : `${id}-map`}
        onCancel={(event) => {
          if (pending) {
            event.preventDefault();
          } else if (deleting) {
            event.preventDefault();
            setDeleting(null);
            requestAnimationFrame(() => reload.current?.focus());
          }
        }}
        onClose={() => {
          listRequest.current?.abort();
          listRequest.current = null;
          setReloading(false);
          setDeleting(null);
          setExpanded(false);
          summary.current?.focus();
        }}
      >
        {pending && deleting && operation === "delete" && <LoadingRegion />}
        {deleting && (
          <>
            <header className="oclr-dialog-header">
              <div className="oclr-dialog-title-wrap">
                <span className="oclr-dialog-icon" aria-hidden="true">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M3 6h18" />
                    <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                    <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
                  </svg>
                </span>
                <div className="oclr-dialog-title-stack">
                  <h3 id={`${id}-delete-title`}>{tr("Delete replay?")}</h3>
                </div>
              </div>
              <button
                type="button"
                className="secondary oclr-dialog-close"
                aria-label={tr("Close")}
                disabled={pending}
                onClick={() => {
                  setDeleting(null);
                  requestAnimationFrame(() => reload.current?.focus());
                }}
              >
                {"×"}
              </button>
            </header>
            <div className="oclr-dialog-body">
              {deleting.filename && (
                <p className="replay-filename oclr-dialog-file-pill">
                  {deleting.filename}
                </p>
              )}
              <p className="small muted">
                {tr(
                  "This removes the staff attachment. It does not change the beatmap or any result.",
                )}
              </p>
              {error && (
                <p role="alert" className="notice error-text">
                  {tr(error)}
                </p>
              )}
            </div>
            <footer className="actions oclr-dialog-footer">
              <button
                type="button"
                className="secondary"
                disabled={pending}
                onClick={() => {
                  setDeleting(null);
                  requestAnimationFrame(() => reload.current?.focus());
                }}
              >
                {tr("Cancel")}
              </button>
              <button
                type="button"
                className="oclr-dialog-btn--danger"
                disabled={pending || !writable}
                aria-busy={pending && operation === "delete"}
                onClick={() => void remove()}
              >
                {tr("Delete replay")}
              </button>
            </footer>
          </>
        )}
        <div hidden={Boolean(deleting)}>
          <header className="replay-dialog-heading">
          <div className="replay-dialog-title-wrap">
            <span
              className="mappool-slot-badge"
              data-category={entry.category}
              aria-hidden="true"
            >
              {slot}
            </span>
            <div className="replay-dialog-title-stack">
              <div className="replay-dialog-title-row">
                <h3 id={`${id}-title`}>
                  {tr("Replays for {value0}", { value0: slot })}
                </h3>
                <span className="replay-meta-pill">
                  {tr("BID")} {entry.beatmapId}
                </span>
                {count !== undefined && (
                  <span className="replay-count-pill">
                    {`${count} / ${REPLAY_ENTRY_LIMIT}`}
                  </span>
                )}
              </div>
              <p id={`${id}-map`} className="small muted">
                {metadata.title} [{metadata.difficulty}]
              </p>
            </div>
          </div>
          <div className="replay-toolbar">
            <button
              type="button"
              ref={reload}
              className="secondary mappool-icon-action replay-dialog-icon-btn"
              aria-label={reloadLabel}
              title={reloadLabel}
              aria-busy={reloading || refreshingData}
              onClick={() => void reloadReplays()}
              disabled={reloading || pending}
            >
              <MappoolActionIcon kind="refresh" />
            </button>
            <button
              type="button"
              className="secondary mappool-icon-action replay-dialog-icon-btn"
              aria-label={tr("Close")}
              title={tr("Close")}
              disabled={pending}
              onClick={() => panel.current?.close()}
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </header>
        <div className="replay-content">
          {!loaded && !listError && (
            <div
              className="replay-skeleton-wrap"
              role="status"
              aria-label={tr("Loading…")}
            >
              <span className="sr-only">{tr("Loading…")}</span>
              <ul className="replay-list" aria-hidden="true">
                {[0, 1].map((row) => (
                  <li key={row} className="replay-item replay-item-skeleton">
                    <div className="replay-item-top">
                      <span className="replay-skel replay-skel-grade" />
                      <div className="replay-item-id">
                        <span className="replay-skel replay-skel-title" />
                        <span className="replay-skel replay-skel-meta" />
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {loaded && !items.length && (
            <div className="replay-empty-card">
              <p className="small muted">{tr("No replays attached.")}</p>
            </div>
          )}
          {!!items.length && (
            <ul className="replay-list">
              {items.map((item) => {
                const grade = item.summary.performance?.grade ?? null;
                return (
                  <li
                    key={item.id}
                    className="replay-item"
                    data-preferred={item.preferred ? "true" : undefined}
                  >
                    <div className="replay-item-top">
                      <span
                        className="replay-grade-badge"
                        data-grade={grade ?? "none"}
                        aria-hidden="true"
                      >
                        {grade ?? "—"}
                      </span>
                      <div className="replay-item-id">
                        <div className="replay-item-title-row">
                          <strong className="replay-filename">
                            {item.filename}
                          </strong>
                          {item.preferred && (
                            <span className="replay-pref-badge">
                              <svg
                                viewBox="0 0 16 16"
                                width="11"
                                height="11"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path d="m8 1.5 2.02 4.1 4.52.66-3.27 3.19.77 4.5L8 11.82l-4.04 2.13.77-4.5L1.46 6.26l4.52-.66L8 1.5Z" />
                              </svg>
                              <span>{tr("Preferred replay")}</span>
                            </span>
                          )}
                        </div>
                        <p className="muted small replay-item-meta">
                          <bdi>{item.uploaderName}</bdi> ·{" "}
                          <time
                            dateTime={new Date(item.createdAt).toISOString()}
                          >
                            {format.dateTime(new Date(item.createdAt), {
                              year: "numeric",
                              month: "short",
                              day: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                              timeZone: "UTC",
                            })}
                            {" (UTC)"}
                          </time>
                          {" · "}
                          {tr("{value0} KiB", {
                            value0: format.number(item.size / 1024, {
                              maximumFractionDigits: 1,
                            }),
                          })}
                        </p>
                      </div>
                    </div>
                    {item.summary.performance ? (
                      <dl className="replay-performance small">
                        <div className="replay-tele-cell">
                          <dt>{tr("Accuracy")}</dt>
                          <dd>
                            {item.summary.performance.accuracy === null
                              ? tr("Unavailable")
                              : format.number(
                                  item.summary.performance.accuracy,
                                  {
                                    style: "percent",
                                    maximumFractionDigits: 2,
                                  },
                                )}
                          </dd>
                        </div>
                        <div className="replay-tele-cell">
                          <dt>{tr("Score")}</dt>
                          <dd>
                            {format.number(item.summary.performance.score)}
                          </dd>
                        </div>
                        <div className="replay-tele-cell">
                          <dt>{tr("Grade")}</dt>
                          <dd>{grade ?? tr("Unavailable")}</dd>
                        </div>
                        <div className="replay-tele-cell">
                          <dt>{tr("Combo")}</dt>
                          <dd>{comboText(item.summary)}</dd>
                        </div>
                        <div
                          className="replay-tele-cell"
                          data-fc={
                            item.summary.performance.fullCombo
                              ? "true"
                              : undefined
                          }
                        >
                          <dt>{tr("Full combo (FC)")}</dt>
                          <dd>
                            {item.summary.performance.fullCombo
                              ? tr("Yes")
                              : tr("No")}
                          </dd>
                        </div>
                      </dl>
                    ) : (
                      <p className="small muted">
                        {tr("Replay score analysis unavailable.")}
                      </p>
                    )}
                    {item.description && (
                      <p className="replay-item-desc">{item.description}</p>
                    )}
                    <div className="replay-item-foot">
                      <div className="actions">
                        <a
                          className="button secondary replay-btn"
                          href={`${url}/${item.id}`}
                        >
                          {tr("Download replay")}
                        </a>
                        {writable && item.summary.mode === "osu" && (
                          <button
                            type="button"
                            className="secondary replay-btn"
                            disabled={pending}
                            onClick={() => void changePreference(item)}
                          >
                            {item.preferred
                              ? tr("Clear preferred replay")
                              : tr("Set as preferred replay")}
                          </button>
                        )}
                        {writable && (
                          <button
                            type="button"
                            className="secondary destructive-action replay-btn"
                            disabled={pending}
                            onClick={() => {
                              setError("");
                              setDeleting(item);
                            }}
                          >
                            {tr("Delete replay")}
                          </button>
                        )}
                      </div>
                      <details
                        className="replay-technical small muted"
                        data-verified={
                          item.verification === "matched" ? "true" : undefined
                        }
                      >
                        <summary>
                          {tr("Replay details")} ·{" "}
                          <span>
                            {item.verification === "matched"
                              ? tr("Beatmap checksum matched")
                              : tr(
                                  "Unverified: official beatmap checksum unavailable",
                                )}
                          </span>
                        </summary>
                        <div className="replay-technical-body">
                          <p>
                            {tr("Player name in file")} ·{" "}
                            <bdi>{item.summary.playerName}</bdi>
                            {" · "}
                            {item.summary.mode} · {tr("Mods")}{" "}
                            {item.summary.mods} ·{" "}
                            {`stable ${item.summary.version}`}
                          </p>
                          <p>
                            <bdi>{item.uploaderName}</bdi> (ID {item.uploaderId}
                            ) · <code>MD5 {item.summary.beatmapMd5}</code>
                          </p>
                        </div>
                      </details>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <p
            className="replay-status-banner"
            role="status"
            style={{ minHeight: "1.35rem" }}
          >
            {refreshingData
              ? tr("Refreshing replay list and beatmap metadata…")
              : status
                ? tr(status)
                : "\u00A0"}
          </p>
          {listError && (
            <p role="alert" className="error-text">
              {listError}
            </p>
          )}
          {error && !deleting && (
            <p id={`${id}-error`} role="alert" className="error-text">
              {tr(error)}
            </p>
          )}
        </div>
        {canManage && (
          <form onSubmit={upload} className="replay-upload" aria-busy={pending}>
            <div className="replay-upload-head">
              <strong>{tr("Upload replay")}</strong>
              <p id={`${id}-help`} className="small muted replay-upload-help">
                {tr("Choose a stable .osr replay up to 8 MiB.")}
              </p>
            </div>
            <div className="replay-upload-grid">
              <label className="field">
                <span>{tr("Replay file")}</span>
                <input
                  ref={input}
                  type="file"
                  accept=".osr"
                  aria-describedby={`${id}-help${error && !deleting ? ` ${id}-error` : ""}`}
                  disabled={!writable || pending}
                  onChange={(e) => {
                    setFile(e.target.files?.[0] ?? null);
                    setError("");
                  }}
                />
              </label>
              <label className="field">
                <span>{tr("Replay description (optional)")}</span>
                <input
                  value={description}
                  maxLength={500}
                  disabled={!writable || pending}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>
              <div className="actions replay-upload-actions">
                <button
                  type="submit"
                  className="primary replay-btn-primary"
                  disabled={!writable || !file || pending}
                >
                  {uploading
                    ? progress === 100
                      ? tr("Validating and saving…")
                      : tr("Uploading…")
                    : tr("Upload replay")}
                </button>
                {uploading && (
                  <button
                    type="button"
                    className="secondary replay-btn"
                    onClick={() => request.current?.abort()}
                  >
                    {tr("Cancel upload")}
                  </button>
                )}
              </div>
            </div>
            {uploading && (
              <progress
                aria-label={tr("Replay upload progress")}
                max={100}
                value={progress}
              />
            )}
          </form>
        )}
        </div>
      </dialog>
    </section>
  );
}
