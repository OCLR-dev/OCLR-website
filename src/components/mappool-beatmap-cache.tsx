"use client";

import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import { useBeatmapActionMenu } from "./beatmap-actions";
import { MappoolActionIcon } from "./mappool-action-icon";
import { useId, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import {
  archiveBeatmapCacheWrite,
  beatmapCacheStatus,
  type BeatmapCacheStatus,
} from "@/lib/beatmap-cache-contract";
import { slotCategory } from "@/lib/mappool-model";
import { REPLAY_BEATMAP_MAX_BYTES } from "@/lib/replay-model";

type Action = "sync" | "upload" | "remove";

async function readStatus(response: Response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(typeof data.error === "string" ? data.error : "");
  const parsed = beatmapCacheStatus.safeParse(data);
  if (!parsed.success) throw new Error();
  return parsed.data;
}

export function MappoolBeatmapCache({
  url,
  version,
  historical = false,
  officialUrl,
  disabled,
  onSavingChange,
  onStatus,
  onChanged,
}: {
  url: string;
  version: number;
  historical?: boolean;
  officialUrl: string | null;
  disabled: boolean;
  onSavingChange: (saving: boolean) => void;
  onStatus?: (status: BeatmapCacheStatus) => void;
  onChanged: (version: number) => void;
}) {
  const tr = useAppTranslations();
  const [cache, setCache] = useState<BeatmapCacheStatus>();
  const [attempt, setAttempt] = useState(0);
  const [selectedMirror, setSelectedMirror] = useState("");
  const [file, setFile] = useState<File>();
  const [pending, setPending] = useState<Action>();
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [error, setError] = useState("");
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const removeTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => () => request.current?.abort(), [url]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch(url, { cache: "no-store", signal: controller.signal })
      .then(readStatus)
      .then((status) => {
        if (!controller.signal.aborted) {
          setCache((current) =>
            !current || current.version <= status.version ? status : current,
          );
          onStatus?.(status);
          setLoadError(false);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setLoadError(true);
      });
    return () => controller.abort();
  }, [url, version, attempt, onStatus]);

  const mirror =
    cache?.mirrors.find(({ id }) => id === selectedMirror) ?? cache?.mirrors[0];
  const officialSelected =
    Boolean(officialUrl) && (!mirror || selectedMirror === "official");
  async function change(action: Action) {
    if (!cache || disabled || request.current) return;
    const form = new FormData();
    form.set("expectedVersion", String(cache.version));
    form.set("confirmed", "true");
    form.set("action", action);
    if (action === "sync") {
      if (!mirror || officialSelected) return;
      form.set("mirror", mirror.id);
    } else if (action === "upload") {
      if (!file) return;
      if (!/\.osz$/i.test(file.name) || file.size > REPLAY_BEATMAP_MAX_BYTES) {
        setError(tr("Choose an .osz beatmap package up to 64 MiB."));
        return;
      }
      form.set("file", file);
    }
    const controller = new AbortController();
    request.current = controller;
    setPending(action);
    onSavingChange(true);
    setError("");
    try {
      const response = await fetch(url, {
        method: "POST",
        body: form,
        signal: controller.signal,
      });
      if (response.status === 409) setAttempt((value) => value + 1);
      const status = await readStatus(response);
      if (controller.signal.aborted) return;
      setCache(status);
      onStatus?.(status);
      setConfirmRemove(false);
      if (action === "upload") {
        setFile(undefined);
        if (input.current) input.current.value = "";
      }
      onChanged(status.version);
    } catch (failure) {
      if (!controller.signal.aborted)
        setError(
          failure instanceof Error && failure.message
            ? tr(failure.message)
            : tr("Beatmap cache update failed. Retry the operation."),
        );
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setPending(undefined);
        onSavingChange(false);
      }
    }
  }

  const locked =
    disabled || !!pending || !cache || loadError || cache.version < version;
  const statusState = pending ? "busy" : cache?.package ? "cached" : "empty";
  return (
    <div className="form-stack mappool-beatmap-cache">
      {!historical && (
        <p className="small muted">
          {tr(
            "Publishing the pool makes the cached OSZ available for playback, even without a replay.",
          )}
        </p>
      )}
      <div className="mappool-cache-status" data-state={statusState}>
        <div className="mappool-cache-status-main">
          <span className="mappool-cache-status-icon" aria-hidden="true">
            {statusState === "cached" ? (
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            ) : statusState === "busy" ? (
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                <path d="M21 3v6h-6" />
              </svg>
            ) : (
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
                <path d="m3.3 7 8.7 5 8.7-5M12 22V12" />
              </svg>
            )}
          </span>
          <p className="small mappool-cache-status-text" role="status">
            {pending === "sync"
              ? tr("Syncing beatmap package…")
              : pending === "upload"
                ? tr("Uploading beatmap package…")
                : pending === "remove"
                  ? tr("Removing beatmap package…")
                  : cache?.package
                    ? tr("Cached OSZ · {value0} MiB", {
                        value0: (cache.package.size / 1024 ** 2).toFixed(1),
                      })
                    : cache
                      ? tr("No beatmap package cached.")
                      : loadError
                        ? ""
                        : tr("Checking beatmap cache…")}
          </p>
        </div>
        {cache?.package && !confirmRemove && (
          <button
            ref={removeTrigger}
            type="button"
            className="secondary destructive-action replay-btn"
            disabled={locked}
            onClick={() => setConfirmRemove(true)}
          >
            {tr("Remove cached package")}
          </button>
        )}
      </div>
      {cache?.package && confirmRemove && (
        <div className="mappool-cache-confirm">
          <p className="small">{tr("Remove this map’s cached package?")}</p>
          <div className="actions">
            <button
              type="button"
              className="secondary replay-btn"
              disabled={locked}
              onClick={() => {
                setConfirmRemove(false);
                requestAnimationFrame(() => removeTrigger.current?.focus());
              }}
            >
              {tr("Cancel")}
            </button>
            <button
              type="button"
              className="secondary destructive-action replay-btn"
              disabled={locked}
              onClick={() => void change("remove")}
            >
              {tr("Remove cached package")}
            </button>
          </div>
        </div>
      )}
      {loadError && (
        <button
          type="button"
          className="secondary replay-btn"
          onClick={() => setAttempt((value) => value + 1)}
        >
          {tr("Retry loading the beatmap cache")}
        </button>
      )}
      {cache && (
        <fieldset
          className="staff-readonly-fields mappool-cache-options"
          disabled={locked}
        >
          {(mirror || officialUrl) && (
            <div className="mappool-cache-option-card">
              <div className="actions">
                <label className="field">
                  <span>{tr("Beatmap mirror")}</span>
                  <select
                    value={officialSelected ? "official" : mirror?.id}
                    onChange={(event) =>
                      setSelectedMirror(event.currentTarget.value)
                    }
                  >
                    {cache.mirrors.map(({ id, name }) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                    {officialUrl && (
                      <option value="official">
                        {tr("osu! official download")}
                      </option>
                    )}
                  </select>
                </label>
                {officialSelected && officialUrl ? (
                  <a
                    className="button secondary replay-btn-action"
                    href={officialUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {tr("Download on osu!")}
                  </a>
                ) : (
                  <button
                    type="button"
                    className="primary replay-btn-action"
                    onClick={() => void change("sync")}
                  >
                    {tr("Sync from mirror")}
                  </button>
                )}
              </div>
              {officialSelected && (
                <p className="small muted mb-0">
                  {tr("Download the .osz on osu!, then upload it here.")}
                </p>
              )}
            </div>
          )}
          <div className="mappool-cache-option-card">
            <div className="actions">
              <label className="field">
                <span>{tr("Beatmap package (.osz)")}</span>
                <input
                  ref={input}
                  type="file"
                  accept=".osz"
                  onChange={(event) => setFile(event.currentTarget.files?.[0])}
                />
              </label>
              <button
                type="button"
                className="secondary replay-btn-action"
                disabled={!file}
                onClick={() => void change("upload")}
              >
                {tr("Upload beatmap package")}
              </button>
            </div>
          </div>
        </fieldset>
      )}
      {error && (
        <p className="error-text small" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function ArchiveBeatmapCacheButton({
  edition,
  beatmapId,
  slot,
}: {
  edition: string;
  beatmapId: number;
  slot: string;
}) {
  const tr = useAppTranslations();
  const menu = useBeatmapActionMenu();
  const router = useRouter();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const category = slotCategory(slot) ?? undefined;
  const label = tr("Server beatmap cache") + " · " + slot;

  useLayoutEffect(() => {
    if (open && dialog.current && !dialog.current.open) {
      dialog.current.showModal();
    }
  }, [open]);

  const dialogNode = open ? (
    <dialog
      ref={dialog}
      id={id}
      className="mappool-cache-dialog"
      aria-labelledby={id + "-title"}
      onCancel={(event) => {
        if (saving) event.preventDefault();
      }}
      onClose={() => {
        setOpen(false);
        if (menu) menu.returnFocus();
        else trigger.current?.focus({ preventScroll: true });
      }}
    >
      <header className="replay-dialog-heading">
        <div className="replay-dialog-title-wrap">
          <span
            className="mappool-slot-badge"
            data-category={category}
            aria-hidden="true"
          >
            {slot}
          </span>
          <div className="replay-dialog-title-stack">
            <div className="replay-dialog-title-row">
              <h3 id={id + "-title"}>{tr("Server beatmap cache")}</h3>
              <span className="replay-meta-pill">
                {tr("BID")} {beatmapId}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="secondary mappool-icon-action replay-dialog-icon-btn"
          aria-label={tr("Close")}
          title={tr("Close")}
          disabled={saving}
          onClick={() => dialog.current?.close()}
        >
          <span aria-hidden="true">×</span>
        </button>
      </header>
      <div className="mappool-cache-body">
        <MappoolBeatmapCache
          historical
          url={archiveBeatmapCacheWrite.path
            .replace("{edition}", encodeURIComponent(edition))
            .replace("{beatmapId}", String(beatmapId))}
          version={0}
          officialUrl={null}
          disabled={saving}
          onSavingChange={setSaving}
          onChanged={() => {
            dialog.current?.close();
            router.refresh();
          }}
        />
      </div>
    </dialog>
  ) : null;

  return (
    <>
      <button
        ref={trigger}
        type="button"
        role={menu ? "menuitem" : undefined}
        className={
          menu ? "beatmap-menu-item" : "button secondary mappool-icon-action"
        }
        aria-label={label}
        title={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => {
          menu?.closeMenu();
          setOpen(true);
        }}
      >
        <MappoolActionIcon kind="cache" />
        {menu && (
          <span className="beatmap-menu-item-label">
            {tr("Server beatmap cache")}
          </span>
        )}
      </button>
      {dialogNode &&
        (menu
          ? menu.dialogHost && createPortal(dialogNode, menu.dialogHost)
          : dialogNode)}
    </>
  );
}
