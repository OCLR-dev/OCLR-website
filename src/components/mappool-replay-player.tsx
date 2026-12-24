"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
} from "react";
import styles from "./mappool-replay-player.module.css";
import type { CoreSession, SkinAssets } from "replayviewer-js";
import { autoPreviewMod } from "@/lib/mappool-model";
import { useAppTranslations } from "@/i18n/shared";
import {
  REPLAY_BEATMAP_MAX_BYTES,
  REPLAY_MAX_BYTES,
  REPLAY_SKIN_MAX_BYTES,
} from "@/lib/replay-model";
import { useReplayDialogContext } from "./mappool-replay-dialog";

type Failure =
  | "replay"
  | "beatmap"
  | "mirror"
  | "mismatch"
  | "skin"
  | "audio"
  | "playback";
type Playback = {
  controller: AbortController;
  audio: AudioContext;
  command: number;
  session?: CoreSession;
  skin?: SkinAssets;
};

type SavedPrefs = {
  volume: number;
  sfxVolume: number;
  sfxCustom: boolean;
  beatmapHitsounds: boolean;
  backgroundDim: number;
  showURBar: boolean;
  showKeyOverlay: boolean;
  showJudgement: boolean;
  showFollowpoints: boolean;
};

const PREFS_KEY = "oclr:replay-player-prefs:v1";
const SPEED_OPTIONS = [0.5, 0.75, 1, 1.25, 1.5] as const;
const HUD_IDLE_MS = 2400;

function clampPercent(value: unknown, fallback: number) {
  return typeof value === "number" && Number.isFinite(value)
    ? Math.max(0, Math.min(100, Math.round(value)))
    : fallback;
}

const DEFAULT_PREFS: SavedPrefs = {
  volume: 50,
  sfxVolume: 50,
  sfxCustom: false,
  beatmapHitsounds: true,
  backgroundDim: 80,
  showURBar: true,
  showKeyOverlay: true,
  showJudgement: true,
  showFollowpoints: true,
};

function readSavedPrefs(): SavedPrefs | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const obj = parsed as Record<string, unknown>;
    return {
      volume: clampPercent(obj.volume, 50),
      sfxVolume: clampPercent(obj.sfxVolume, 50),
      sfxCustom: typeof obj.sfxCustom === "boolean" ? obj.sfxCustom : false,
      beatmapHitsounds:
        typeof obj.beatmapHitsounds === "boolean" ? obj.beatmapHitsounds : true,
      backgroundDim: clampPercent(obj.backgroundDim, 80),
      showURBar: typeof obj.showURBar === "boolean" ? obj.showURBar : true,
      showKeyOverlay:
        typeof obj.showKeyOverlay === "boolean" ? obj.showKeyOverlay : true,
      showJudgement:
        typeof obj.showJudgement === "boolean" ? obj.showJudgement : true,
      showFollowpoints:
        typeof obj.showFollowpoints === "boolean" ? obj.showFollowpoints : true,
    };
  } catch {
    return null;
  }
}

function initialPrefs(): SavedPrefs {
  return readSavedPrefs() ?? DEFAULT_PREFS;
}

function savePrefs(prefs: SavedPrefs) {
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

class PlaybackFailure extends Error {
  constructor(readonly reason: Failure) {
    super(reason);
  }
}

function disposePlayback(playback: Playback) {
  playback.controller.abort();
  playback.session?.audioSync.pause();
  playback.session?.destroy();
  playback.session?.background?.close();
  playback.skin?.images.forEach((image) => image.close());
  playback.session = undefined;
  playback.skin = undefined;
  if (playback.audio.state !== "closed")
    void playback.audio.close().catch(() => {});
}

async function fetchAsset(
  url: string,
  signal: AbortSignal,
  limit: number,
  failure: Failure,
) {
  const response = await fetch(url, { cache: "no-store", signal });
  if (failure === "beatmap" && [502, 504].includes(response.status))
    throw new PlaybackFailure("mirror");
  if (failure === "beatmap" && [409, 422].includes(response.status))
    throw new PlaybackFailure("mismatch");
  if (
    !response.ok ||
    !response.body ||
    !response.headers
      .get("content-type")
      ?.startsWith("application/octet-stream")
  )
    throw new PlaybackFailure(failure);

  // Count the decoded stream. Next or a proxy can compress the response or
  // omit Content-Length, so it cannot describe the browser's byte count.
  const reader = response.body.getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new PlaybackFailure(failure);
    }
    chunks.push(value);
  }
  if (!size) throw new PlaybackFailure(failure);
  return {
    bytes: await new Blob(chunks).arrayBuffer(),
    md5: response.headers.get("X-Beatmap-MD5"),
  };
}

function mediaTime(ms: number) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function MappoolReplayPlayer({
  replayUrl,
  previewSlot,
  assetsUrl = `${replayUrl}/playback`,
  beatmapMd5,
  filename,
}: {
  beatmapMd5: string | null;
  filename: string;
} & (
  | { replayUrl: string; assetsUrl?: string; previewSlot?: never }
  | { replayUrl?: undefined; assetsUrl: string; previewSlot: string }
)) {
  const auto = replayUrl === undefined;
  const mod = auto ? autoPreviewMod(previewSlot) : null;
  const tr = useAppTranslations();
  const dialogCtx = useReplayDialogContext();
  const frameRef = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const active = useRef<Playback | null>(null);
  const idleTimer = useRef<number | null>(null);
  const flashTimer = useRef<number | null>(null);
  const controlsHovered = useRef(false);
  const headerHovered = useRef(false);

  const [prefs, setPrefs] = useState<SavedPrefs>(initialPrefs);
  const {
    volume,
    sfxVolume,
    sfxCustom,
    beatmapHitsounds,
    backgroundDim,
    showURBar,
    showKeyOverlay,
    showJudgement,
    showFollowpoints,
  } = prefs;
  const [loading, setLoading] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState<number>(1);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [hudIdle, setHudIdle] = useState(false);
  const [flashIcon, setFlashIcon] = useState<"play" | "pause" | null>(null);
  const [hoverSeek, setHoverSeek] = useState<{
    percent: number;
    ms: number;
  } | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);

  const ready = duration > 0;
  const canAutoHide = ready && playing && !loading && !settingsOpen && !failure;
  const effectiveHudIdle = canAutoHide && hudIdle;
  const setDialogHudIdle = dialogCtx?.setHudIdle;
  const getDialogContainer = dialogCtx?.getContainer;
  const blurDialogHeading = dialogCtx?.blurHeading;
  const registerDialogHudHandlers = dialogCtx?.registerHudHandlers;

  const updatePrefs = useCallback(
    (updater: (current: SavedPrefs) => SavedPrefs) => {
      setPrefs((current) => {
        const next = updater(current);
        savePrefs(next);
        return next;
      });
    },
    [],
  );

  useEffect(() => {
    setDialogHudIdle?.(effectiveHudIdle);
  }, [effectiveHudIdle, setDialogHudIdle]);

  useEffect(
    () => () => {
      if (idleTimer.current !== null) window.clearTimeout(idleTimer.current);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      setDialogHudIdle?.(false);
      const previous = active.current;
      active.current = null;
      if (previous) disposePlayback(previous);
    },
    [setDialogHudIdle],
  );

  useEffect(() => {
    function onFullscreenChange() {
      const target = getDialogContainer?.() ?? frameRef.current;
      setFullscreen(
        Boolean(target && document.fullscreenElement === target),
      );
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [getDialogContainer]);

  const scheduleHudHide = useCallback(
    (delayMs = HUD_IDLE_MS) => {
      if (idleTimer.current !== null) {
        window.clearTimeout(idleTimer.current);
        idleTimer.current = null;
      }
      if (!canAutoHide || controlsHovered.current || headerHovered.current)
        return;
      idleTimer.current = window.setTimeout(() => {
        idleTimer.current = null;
        if (!controlsHovered.current && !headerHovered.current)
          setHudIdle(true);
      }, delayMs);
    },
    [canAutoHide],
  );

  const wakeHud = useCallback(() => {
    setHudIdle(false);
    scheduleHudHide(HUD_IDLE_MS);
  }, [scheduleHudHide]);

  const handleDialogLeave = useCallback(() => {
    controlsHovered.current = false;
    headerHovered.current = false;
    if (canAutoHide) scheduleHudHide(400);
  }, [canAutoHide, scheduleHudHide]);

  const handleHeaderHover = useCallback(
    (hovered: boolean) => {
      headerHovered.current = hovered;
      if (hovered) {
        if (idleTimer.current !== null) {
          window.clearTimeout(idleTimer.current);
          idleTimer.current = null;
        }
        setHudIdle(false);
      } else {
        scheduleHudHide(HUD_IDLE_MS);
      }
    },
    [scheduleHudHide],
  );

  useEffect(() => {
    registerDialogHudHandlers?.({
      onWake: wakeHud,
      onLeave: handleDialogLeave,
      onHeaderHover: handleHeaderHover,
    });
    return () => registerDialogHudHandlers?.(null);
  }, [
    registerDialogHudHandlers,
    wakeHud,
    handleDialogLeave,
    handleHeaderHover,
  ]);

  useEffect(() => {
    scheduleHudHide(HUD_IDLE_MS);
  }, [scheduleHudHide]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      const session = active.current?.session;
      if (!session) return;
      const position = session.player.currentTimeMs;
      setTime(position);
      if (position >= session.player.durationMs) {
        session.player.pause();
        session.audioSync.pause();
        setPlaying(false);
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [playing]);

  const applyVolumes = useCallback(
    (nextBgm: number, nextSfx: number, nextMuted: boolean) => {
      const session = active.current?.session;
      if (!session) return;
      session.audioSync.setSongVolume(nextMuted ? 0 : nextBgm / 100);
      session.audioSync.setEffectsVolume(nextMuted ? 0 : nextSfx / 100);
    },
    [],
  );

  const playFrom = useCallback(async (playback: Playback, position: number) => {
    const session = playback.session;
    if (!session) return;
    const command = ++playback.command;
    setPlaying(true);
    try {
      await session.audioSync.playFrom(position);
      if (active.current !== playback || playback.command !== command) return;
      session.player.seek(position);
      session.player.play();
    } catch {
      if (active.current !== playback || playback.command !== command) return;
      session.audioSync.pause();
      setPlaying(false);
      setFailure("playback");
    }
  }, []);

  const start = useCallback(async () => {
    if (active.current || !canvas.current) return;
    const surface = canvas.current;
    setFailure(null);
    const controller = new AbortController();
    let audio: AudioContext;
    try {
      audio = new AudioContext();
    } catch {
      setFailure("audio");
      return;
    }
    const playback: Playback = { controller, audio, command: 0 };
    active.current = playback;
    const signal = controller.signal;
    setLoading(true);

    try {
      const [viewer, archiveWorker, replayBytes, beatmapBytes, skinBytes] =
        await Promise.all([
          import("replayviewer-js"),
          import("@/lib/replay-playback-worker-client"),
          auto
            ? null
            : fetchAsset(replayUrl, signal, REPLAY_MAX_BYTES, "replay"),
          fetchAsset(
            `${assetsUrl}/beatmap.osz`,
            signal,
            REPLAY_BEATMAP_MAX_BYTES,
            "beatmap",
          ),
          fetchAsset(
            `${assetsUrl}/skin.osk`,
            signal,
            REPLAY_SKIN_MAX_BYTES,
            "skin",
          ),
          audio.resume().catch(() => {
            throw new PlaybackFailure("audio");
          }),
        ]);
      signal.throwIfAborted();

      const hash = (
        beatmapMd5 ??
        (auto ? beatmapBytes.md5 : null) ??
        ""
      ).toLowerCase();
      if (beatmapBytes.md5 && hash !== beatmapBytes.md5.toLowerCase())
        throw new PlaybackFailure("mismatch");
      if (!/^[a-f0-9]{32}$/.test(hash))
        throw new PlaybackFailure(auto ? "beatmap" : "replay");
      const replay =
        replayBytes &&
        (await viewer.parseReplay(replayBytes.bytes).catch(() => {
          throw new PlaybackFailure("replay");
        }));
      signal.throwIfAborted();
      if (replay) {
        if (replay.mode !== 0 || replay.beatmapHash.toLowerCase() !== hash)
          throw new PlaybackFailure("replay");
        replay.beatmapHash = hash;
      }

      const archives = await archiveWorker.prepareReplayPlaybackArchives(
        {
          beatmap: beatmapBytes.bytes,
          skin: skinBytes.bytes,
          beatmapHash: hash,
        },
        signal,
      );
      signal.throwIfAborted();
      if (!archives.ok) throw new PlaybackFailure(archives.reason);

      let skin: SkinAssets;
      try {
        skin = await viewer.loadSkin(archives.skin, audio);
        if (!skin.images.size) throw new Error();
      } catch {
        throw new PlaybackFailure("skin");
      }
      playback.skin = skin;
      signal.throwIfAborted();

      const inputs = {
        canvas: surface,
        audioContext: audio,
        beatmapSet: archives.beatmap,
        skin: viewer.buildSkin(skin, undefined, { mode: 0 }),
        beatmapHitsounds,
        userRate: speed,
        lazerDefaultsUrl: "/replay-lazer-defaults",
      };
      const session = replay
        ? await viewer.createReplaySession({ ...inputs, replay })
        : await viewer.createAutoPreviewSession({
            ...inputs,
            beatmapHash: hash,
            mods: {
              NM: 0,
              HD: viewer.Mod.Hidden,
              HR: viewer.Mod.HardRock,
              DT: viewer.Mod.DoubleTime,
            }[mod ?? "NM"],
          });
      playback.session = session;
      signal.throwIfAborted();
      if (!session.assets.songBuffer) throw new PlaybackFailure("audio");

      session.audioSync.setSongVolume(muted ? 0 : volume / 100);
      session.audioSync.setEffectsVolume(muted ? 0 : sfxVolume / 100);
      session.audioSync.setBeatmapHitsounds(beatmapHitsounds);
      session.audioSync.setUserRate(speed);
      session.renderer.options.userRate = speed;
      session.renderer.options.backgroundDim = backgroundDim / 100;
      session.renderer.options.showURBar = showURBar;
      session.renderer.options.showKeyOverlay = showKeyOverlay;
      session.renderer.options.showJudgement = showJudgement;
      session.renderer.options.showFollowpoints = showFollowpoints;

      session.player.setClockFn(session.audioSync.clockFn);
      session.renderer.start();
      setDuration(session.player.durationMs);
      blurDialogHeading?.();
      await playFrom(playback, 0);
    } catch (error) {
      disposePlayback(playback);
      if (active.current === playback) {
        active.current = null;
        setLoading(false);
        setFailure(
          error instanceof PlaybackFailure ? error.reason : "playback",
        );
      }
    } finally {
      if (active.current === playback) setLoading(false);
    }
  }, [
    auto,
    replayUrl,
    assetsUrl,
    beatmapMd5,
    mod,
    beatmapHitsounds,
    speed,
    muted,
    volume,
    sfxVolume,
    backgroundDim,
    showURBar,
    showKeyOverlay,
    showJudgement,
    showFollowpoints,
    blurDialogHeading,
    playFrom,
  ]);

  const triggerFlash = useCallback((kind: "play" | "pause") => {
    setFlashIcon(kind);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    flashTimer.current = window.setTimeout(() => {
      flashTimer.current = null;
      setFlashIcon(null);
    }, 340);
  }, []);

  const toggle = useCallback(
    (withFlash = false) => {
      const playback = active.current;
      if (!playback?.session) return;
      const { player, audioSync } = playback.session;
      setFailure(null);
      if (playing) {
        playback.command++;
        player.pause();
        audioSync.pause();
        setTime(player.currentTimeMs);
        setPlaying(false);
        if (withFlash) triggerFlash("pause");
      } else {
        const position =
          player.currentTimeMs >= player.durationMs ? 0 : player.currentTimeMs;
        player.seek(position);
        setTime(position);
        if (withFlash) triggerFlash("play");
        void playFrom(playback, position);
      }
    },
    [playing, playFrom, triggerFlash],
  );

  const seek = useCallback(
    (position: number) => {
      const playback = active.current;
      if (!playback?.session) return;
      const { player, audioSync } = playback.session;
      const clamped = Math.max(0, Math.min(player.durationMs, position));
      playback.command++;
      player.pause();
      audioSync.pause();
      player.seek(clamped);
      setTime(clamped);
      if (playing && clamped < player.durationMs)
        void playFrom(playback, clamped);
      else setPlaying(false);
    },
    [playing, playFrom],
  );

  const changeSpeed = useCallback(
    (nextRate: number) => {
      setSpeed(nextRate);
      const playback = active.current;
      if (!playback?.session) return;
      const { player, audioSync, renderer } = playback.session;
      const position = player.currentTimeMs;
      audioSync.setUserRate(nextRate);
      renderer.options.userRate = nextRate;
      if (playing && position < player.durationMs) {
        void playFrom(playback, position);
      }
    },
    [playing, playFrom],
  );

  const toggleMute = useCallback(() => {
    setMuted((current) => {
      const next = !current;
      applyVolumes(volume, sfxVolume, next);
      return next;
    });
  }, [volume, sfxVolume, applyVolumes]);

  const toggleFullscreen = useCallback(() => {
    const target = getDialogContainer?.() ?? frameRef.current;
    if (!target) return;
    if (document.fullscreenElement === target) {
      void document.exitFullscreen?.().catch(() => {});
    } else if (!document.fullscreenElement) {
      void target.requestFullscreen?.().catch(() => {});
    }
  }, [getDialogContainer]);

  // Keyboard shortcuts when the player is active.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, select, textarea, [contenteditable]")) return;
      if (
        (event.code === "Space" || event.key === " ") &&
        target?.closest("button, a")
      ) {
        return;
      }
      if (event.code === "Space" || event.key === "k" || event.key === "K") {
        event.preventDefault();
        wakeHud();
        if (ready) toggle(true);
        else if (!loading) void start();
      } else if (event.key === "ArrowLeft" && ready) {
        event.preventDefault();
        wakeHud();
        seek(time - (event.shiftKey ? 1000 : 5000));
      } else if (event.key === "ArrowRight" && ready) {
        event.preventDefault();
        wakeHud();
        seek(time + (event.shiftKey ? 1000 : 5000));
      } else if (event.key === "m" || event.key === "M") {
        event.preventDefault();
        wakeHud();
        toggleMute();
      } else if (event.key === "f" || event.key === "F") {
        event.preventDefault();
        wakeHud();
        toggleFullscreen();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    ready,
    loading,
    time,
    wakeHud,
    toggle,
    start,
    seek,
    toggleMute,
    toggleFullscreen,
  ]);

  const messages = {
    replay: tr("Could not load this replay. Reload the list and try again."),
    beatmap: tr(
      "Could not load the beatmap package. Check the server beatmap cache for this map.",
    ),
    mirror: tr("The mirror did not return a beatmap package."),
    mismatch: auto
      ? tr("The package has no unique difficulty matching this map.")
      : tr("The beatmap package has no difficulty matching this replay."),
    skin: tr(
      "Replay skin is unavailable. Ask an Admin to check the installed skin.",
    ),
    audio: tr(
      "Could not start replay audio. Check the beatmap package and try again.",
    ),
    playback: tr("Could not play this replay. Try again."),
  };

  const playLabel = auto
    ? playing
      ? tr("Pause preview")
      : tr("Play preview")
    : playing
      ? tr("Pause replay")
      : tr("Play replay");

  const effectiveVolume = muted ? 0 : volume;

  function onTimelineMove(event: MouseEvent<HTMLDivElement>) {
    if (!ready) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.max(
      0,
      Math.min(1, (event.clientX - rect.left) / rect.width),
    );
    setHoverSeek({ percent: ratio * 100, ms: ratio * duration });
  }

  function handleInlineVolume(next: number) {
    const nextMuted = next === 0;
    const nextSfx = sfxCustom ? sfxVolume : next;
    updatePrefs((current) => ({
      ...current,
      volume: next,
      sfxVolume: current.sfxCustom ? current.sfxVolume : next,
    }));
    setMuted(nextMuted);
    applyVolumes(next, nextSfx, nextMuted);
  }

  function handleBgmVolume(next: number) {
    const nextMuted = next === 0 && sfxVolume === 0;
    updatePrefs((current) => ({ ...current, volume: next }));
    setMuted(nextMuted);
    applyVolumes(next, sfxVolume, nextMuted);
  }

  function handleSfxVolume(next: number) {
    const nextMuted = volume === 0 && next === 0;
    updatePrefs((current) => ({ ...current, sfxCustom: true, sfxVolume: next }));
    setMuted(nextMuted);
    applyVolumes(volume, next, nextMuted);
  }

  function handleBeatmapHitsounds(enabled: boolean) {
    updatePrefs((current) => ({ ...current, beatmapHitsounds: enabled }));
    active.current?.session?.audioSync.setBeatmapHitsounds(enabled);
  }

  function handleDim(next: number) {
    updatePrefs((current) => ({ ...current, backgroundDim: next }));
    if (active.current?.session)
      active.current.session.renderer.options.backgroundDim = next / 100;
  }

  return (
    <div
      ref={frameRef}
      className={styles.frame}
      data-hud-idle={effectiveHudIdle ? "true" : undefined}
      role="group"
      aria-label={
        auto
          ? tr("Auto preview · {slot}", { slot: filename })
          : tr("Replay playback for {value0}", { value0: filename })
      }
      aria-busy={loading}
      onPointerMove={wakeHud}
      onPointerLeave={() => {
        controlsHovered.current = false;
        if (ready && playing && !settingsOpen && !failure && !headerHovered.current)
          scheduleHudHide(400);
      }}
    >
      <div
        className={styles.stage}
        data-interactive={!loading ? "true" : undefined}
        onClick={() => {
          blurDialogHeading?.();
          if (settingsOpen) {
            setSettingsOpen(false);
            return;
          }
          wakeHud();
          if (!ready && !loading) void start();
          else if (ready) toggle(true);
        }}
        onDoubleClick={() => {
          if (ready) toggleFullscreen();
        }}
      >
        <canvas ref={canvas} width={960} height={540} aria-hidden="true" />
        {!ready && (
          <div className={styles.poster}>
            <span
              className={`${styles.posterPlayRing} ${loading ? styles.posterLoading : ""}`}
              aria-hidden="true"
            >
              {loading ? (
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                  <path d="M21 3v6h-6" />
                </svg>
              ) : (
                <svg
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </span>
            {loading ? (
              <span className={styles.posterFilePill} role="status">
                {auto ? tr("Loading preview…") : tr("Loading replay…")}
              </span>
            ) : (
              <span className={styles.posterFilePill}>
                {mod ? `${tr("Auto preview")} · ${mod}` : filename}
              </span>
            )}
          </div>
        )}
        {flashIcon && (
          <div className={styles.playFlash} aria-hidden="true">
            <span className={styles.playFlashRing}>
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                {flashIcon === "pause" ? (
                  <path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z" />
                ) : (
                  <path d="M8 5v14l11-7z" />
                )}
              </svg>
            </span>
          </div>
        )}
      </div>

      <div
        className={styles.controls}
        onClick={(event) => event.stopPropagation()}
        onPointerEnter={() => {
          controlsHovered.current = true;
          setHudIdle(false);
        }}
        onPointerLeave={() => {
          controlsHovered.current = false;
          scheduleHudHide(HUD_IDLE_MS);
        }}
      >
        {failure && (
          <p className={styles.errorBanner} role="alert">
            {auto && ["playback", "replay", "audio"].includes(failure)
              ? tr(
                  "Could not play the beatmap preview. Check the cached difficulty and audio.",
                )
              : messages[failure]}
          </p>
        )}

        {settingsOpen && (
          <div
            className={styles.settingsPopover}
            role="region"
            aria-label={tr("Playback settings")}
          >
            <div className={styles.popSection}>
              <div className={styles.popLabel}>
                <span>{tr("Playback speed")}</span>
                <strong>{`${speed}×`}</strong>
              </div>
              <div className={styles.speedPills}>
                {SPEED_OPTIONS.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    aria-pressed={speed === rate}
                    onClick={() => changeSpeed(rate)}
                  >
                    {`${rate}×`}
                  </button>
                ))}
              </div>
            </div>
            <div className={styles.popDivider} />
            <div className={styles.popSection}>
              <label className={styles.popSliderField}>
                <span className={styles.popLabel}>
                  <span>{tr("Music volume")}</span>
                  <strong>{`${volume}%`}</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volume}
                  style={{ "--replay-value": `${volume}%` } as CSSProperties}
                  onChange={(event) =>
                    handleBgmVolume(event.currentTarget.valueAsNumber)
                  }
                />
              </label>
              <label className={styles.popSliderField}>
                <span className={styles.popLabel}>
                  <span>{tr("Hitsound volume")}</span>
                  <strong>{`${sfxVolume}%`}</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={sfxVolume}
                  style={
                    { "--replay-value": `${sfxVolume}%` } as CSSProperties
                  }
                  onChange={(event) =>
                    handleSfxVolume(event.currentTarget.valueAsNumber)
                  }
                />
              </label>
              <label className={styles.popToggle}>
                <span>{tr("Beatmap hitsounds")}</span>
                <input
                  type="checkbox"
                  checked={beatmapHitsounds}
                  onChange={(event) =>
                    handleBeatmapHitsounds(event.currentTarget.checked)
                  }
                />
              </label>
            </div>
            <div className={styles.popDivider} />
            <div className={styles.popSection}>
              <label className={styles.popSliderField}>
                <span className={styles.popLabel}>
                  <span>{tr("Background dim")}</span>
                  <strong>{`${backgroundDim}%`}</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={backgroundDim}
                  style={
                    { "--replay-value": `${backgroundDim}%` } as CSSProperties
                  }
                  onChange={(event) =>
                    handleDim(event.currentTarget.valueAsNumber)
                  }
                />
              </label>
              <label className={styles.popToggle}>
                <span>{tr("Show UR bar")}</span>
                <input
                  type="checkbox"
                  checked={showURBar}
                  onChange={(event) => {
                    const next = event.currentTarget.checked;
                    updatePrefs((current) => ({ ...current, showURBar: next }));
                    if (active.current?.session)
                      active.current.session.renderer.options.showURBar = next;
                  }}
                />
              </label>
              <label className={styles.popToggle}>
                <span>{tr("Show key overlay")}</span>
                <input
                  type="checkbox"
                  checked={showKeyOverlay}
                  onChange={(event) => {
                    const next = event.currentTarget.checked;
                    updatePrefs((current) => ({
                      ...current,
                      showKeyOverlay: next,
                    }));
                    if (active.current?.session)
                      active.current.session.renderer.options.showKeyOverlay =
                        next;
                  }}
                />
              </label>
              <label className={styles.popToggle}>
                <span>{tr("Show hit judgements")}</span>
                <input
                  type="checkbox"
                  checked={showJudgement}
                  onChange={(event) => {
                    const next = event.currentTarget.checked;
                    updatePrefs((current) => ({
                      ...current,
                      showJudgement: next,
                    }));
                    if (active.current?.session)
                      active.current.session.renderer.options.showJudgement =
                        next;
                  }}
                />
              </label>
              <label className={styles.popToggle}>
                <span>{tr("Show followpoints")}</span>
                <input
                  type="checkbox"
                  checked={showFollowpoints}
                  onChange={(event) => {
                    const next = event.currentTarget.checked;
                    updatePrefs((current) => ({
                      ...current,
                      showFollowpoints: next,
                    }));
                    if (active.current?.session)
                      active.current.session.renderer.options.showFollowpoints =
                        next;
                  }}
                />
              </label>
            </div>
          </div>
        )}

        <div
          className={styles.timelineWrap}
          onMouseMove={onTimelineMove}
          onMouseLeave={() => setHoverSeek(null)}
        >
          {hoverSeek && ready && (
            <span
              className={styles.seekTooltip}
              style={{
                left: `${Math.max(4, Math.min(96, hoverSeek.percent))}%`,
              }}
              aria-hidden="true"
            >
              {mediaTime(hoverSeek.ms)}
            </span>
          )}
          <input
            className={styles.timeline}
            type="range"
            min={0}
            max={duration || 1}
            step="any"
            value={time}
            disabled={!ready}
            style={
              {
                "--replay-value": ready ? `${(100 * time) / duration}%` : "0%",
              } as CSSProperties
            }
            aria-label={auto ? tr("Preview progress") : tr("Replay progress")}
            aria-valuetext={mediaTime(time)}
            onChange={(event) => seek(event.currentTarget.valueAsNumber)}
          />
        </div>

        <div className={styles.transport}>
          <div className={styles.transportGroup}>
            <button
              type="button"
              className={styles.play}
              disabled={loading}
              aria-label={playLabel}
              title={playLabel}
              onClick={() => (ready ? toggle() : void start())}
            >
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                {playing ? (
                  <path d="M7 5h3.5v14H7zm6.5 0H17v14h-3.5z" />
                ) : (
                  <path d="M8 5v14l11-7z" />
                )}
              </svg>
            </button>
            <button
              type="button"
              className={styles.toolBtn}
              disabled={!ready}
              aria-label={tr("Back 5 seconds")}
              title={tr("Back 5 seconds")}
              onClick={() => seek(time - 5000)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
                <text
                  x="12"
                  y="15.5"
                  textAnchor="middle"
                  fontSize="7.5"
                  fill="currentColor"
                  stroke="none"
                  fontWeight="700"
                >
                  5
                </text>
              </svg>
            </button>
            <button
              type="button"
              className={styles.toolBtn}
              disabled={!ready}
              aria-label={tr("Forward 5 seconds")}
              title={tr("Forward 5 seconds")}
              onClick={() => seek(time + 5000)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 1 1-3-6.7L21 8" />
                <path d="M21 3v5h-5" />
                <text
                  x="12"
                  y="15.5"
                  textAnchor="middle"
                  fontSize="7.5"
                  fill="currentColor"
                  stroke="none"
                  fontWeight="700"
                >
                  5
                </text>
              </svg>
            </button>
            <span className={styles.time}>
              {mediaTime(time)} <span aria-hidden="true">/</span>{" "}
              {ready ? mediaTime(duration) : "–:––"}
            </span>
          </div>

          <div className={styles.transportGroup}>
            <div className={styles.volumeGroup}>
              <button
                type="button"
                className={styles.toolBtn}
                disabled={loading}
                aria-label={muted ? tr("Unmute") : tr("Mute")}
                title={muted ? tr("Unmute") : tr("Mute")}
                aria-pressed={muted}
                onClick={toggleMute}
              >
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  {muted || effectiveVolume === 0 ? (
                    <>
                      <path d="M4 9h4l5-4v14l-5-4H4z" />
                      <path d="m16 9 5 6m0-6-5 6" />
                    </>
                  ) : (
                    <>
                      <path d="M4 9h4l5-4v14l-5-4H4z" />
                      <path d="M16 9a4 4 0 0 1 0 6" />
                      <path d="M18.5 6.5a7.5 7.5 0 0 1 0 11" />
                    </>
                  )}
                </svg>
              </button>
              <label className={styles.volume}>
                <span className="sr-only">
                  {auto ? tr("Preview volume") : tr("Replay volume")}
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={effectiveVolume}
                  disabled={loading}
                  style={
                    { "--replay-value": `${effectiveVolume}%` } as CSSProperties
                  }
                  aria-valuetext={`${effectiveVolume}%`}
                  onChange={(event) =>
                    handleInlineVolume(event.currentTarget.valueAsNumber)
                  }
                />
                <span className={styles.volumeValue} aria-hidden="true">
                  {`${effectiveVolume}%`}
                </span>
              </label>
            </div>

            <button
              type="button"
              className={`${styles.toolBtn} ${styles.speedBtn}`}
              disabled={loading}
              aria-label={tr("Playback speed")}
              title={tr("Playback speed")}
              onClick={() => {
                const nextIndex =
                  (SPEED_OPTIONS.indexOf(
                    speed as (typeof SPEED_OPTIONS)[number],
                  ) +
                    1) %
                  SPEED_OPTIONS.length;
                changeSpeed(SPEED_OPTIONS[nextIndex]);
              }}
            >
              {`${speed}×`}
            </button>

            <button
              type="button"
              className={`${styles.toolBtn} ${settingsOpen ? styles.toolBtnActive : ""}`}
              disabled={loading}
              aria-label={tr("Playback settings")}
              title={tr("Playback settings")}
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen((open) => !open)}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.9"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </button>

            <button
              type="button"
              className={styles.toolBtn}
              aria-label={
                fullscreen ? tr("Exit fullscreen") : tr("Enter fullscreen")
              }
              title={
                fullscreen ? tr("Exit fullscreen") : tr("Enter fullscreen")
              }
              aria-pressed={fullscreen}
              onClick={toggleFullscreen}
            >
              <svg
                width="15"
                height="15"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                {fullscreen ? (
                  <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                ) : (
                  <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
