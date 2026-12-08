"use client";

import Link from "next/link";
import {
  useEffect,
  useState,
  useSyncExternalStore,
  type KeyboardEventHandler,
} from "react";
import cards from "./player-participated-tournaments.module.css";
import styles from "./archive-pool-stage.module.css";

const HOLD_MS = 5_000;
const FADE_MS = 1_000;
const LOAD_TIMEOUT_MS = 8_000;
const MOTION_QUERY = "(prefers-reduced-motion: reduce)";

type StageArtwork = { id: string; artwork: string[] };
type StageFrame = {
  current: string | null;
  incoming: string | null;
  playing: boolean;
  initial: boolean;
};
type LoadedImage = { src: string; index: number };
type StagePlayback = {
  id: string;
  sources: string[];
  failed: Set<string>;
  current: LoadedImage | null;
  incoming: LoadedImage | null;
  ready: LoadedImage | null;
  initial: boolean;
};
const EMPTY_FRAMES = new Map<string, StageFrame>();

function subscribeMotion(onChange: () => void) {
  const media = window.matchMedia(MOTION_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

const reducedMotionSnapshot = () => window.matchMedia(MOTION_QUERY).matches;
const serverMotionSnapshot = () => false;

/** One playback timer and one frame update for the entire stage strip. */
export function useArchivePoolStageFrames(stages: StageArtwork[]) {
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    reducedMotionSnapshot,
    serverMotionSnapshot,
  );
  const [snapshot, setSnapshot] = useState({ stages, frames: EMPTY_FRAMES });

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: number | undefined;
    let playing = false;
    const playbacks: StagePlayback[] = stages.map((stage) => ({
      id: stage.id,
      sources: stage.artwork,
      failed: new Set<string>(),
      current: null,
      incoming: null,
      ready: null,
      initial: true,
    }));
    const publish = () => {
      if (signal.aborted) return;
      setSnapshot({
        stages,
        frames: new Map(
          playbacks.map((stage) => [
            stage.id,
            {
              current: stage.current?.src ?? null,
              incoming: stage.incoming?.src ?? null,
              playing,
              initial: stage.initial,
            },
          ]),
        ),
      });
    };

    const load = (src: string) =>
      new Promise<boolean>((resolve) => {
        if (signal.aborted) return resolve(false);
        const image = new window.Image();
        const finish = (loaded: boolean) => {
          window.clearTimeout(timeout);
          image.onload = null;
          image.onerror = null;
          signal.removeEventListener("abort", abort);
          resolve(loaded);
        };
        const abort = () => finish(false);
        const timeout = window.setTimeout(() => finish(false), LOAD_TIMEOUT_MS);
        image.onload = () => finish(image.naturalWidth > 0);
        image.onerror = () => finish(false);
        signal.addEventListener("abort", abort, { once: true });
        image.src = src;
      });

    const prepare = async (stage: StagePlayback): Promise<void> => {
      const start = (stage.current?.index ?? -1) + 1;
      for (let offset = 0; offset < stage.sources.length; offset += 1) {
        if (signal.aborted) return;
        const index = (start + offset) % stage.sources.length;
        const src = stage.sources[index];
        if (src === stage.current?.src || stage.failed.has(src)) continue;
        if (!(await load(src))) {
          stage.failed.add(src);
          continue;
        }
        if (signal.aborted) return;
        const image = { src, index };
        if (!stage.current) {
          stage.current = image;
          publish();
          if (!reducedMotion) void prepare(stage);
        } else {
          // Loading never starts a transition; wait for the strip's next tick.
          stage.ready = image;
        }
        return;
      }
    };

    const hold = () => {
      timer = window.setTimeout(() => {
        for (const stage of playbacks) {
          stage.incoming = stage.ready;
          stage.ready = null;
        }
        publish();
        timer = window.setTimeout(() => {
          for (const stage of playbacks) {
            if (!stage.incoming) continue;
            stage.current = stage.incoming;
            stage.incoming = null;
            stage.initial = false;
            void prepare(stage);
          }
          publish();
          hold();
        }, FADE_MS);
      }, HOLD_MS);
    };

    // Start the shared hold after initial loading so every first image gets 5s.
    void Promise.all(playbacks.map(prepare)).then(() => {
      if (signal.aborted || reducedMotion) return;
      playing = true;
      publish();
      if (playbacks.some((stage) => stage.sources.length > 1)) hold();
    });
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [stages, reducedMotion]);

  return snapshot.stages === stages ? snapshot.frames : EMPTY_FRAMES;
}

export function ArchivePoolStage({
  name,
  href,
  frame,
  current,
  onSelect,
  tab,
}: {
  name: string;
  frame?: StageFrame;
  current: boolean;
  /** Opt into tab semantics; archive cards keep their button semantics. */
  tab?: {
    id: string;
    controls: string;
    tabIndex: number;
    onKeyDown: KeyboardEventHandler<HTMLButtonElement>;
  };
} & (
  { href: string; onSelect?: never } | { href?: never; onSelect: () => void }
)) {
  const className = `${cards.card} ${styles.card} ${current ? cards.selected : ""}`;
  const content = (
    <>
      <span className={styles.art} aria-hidden="true">
        {/* Preserve each layer and its zoom when incoming becomes current. */}
        {frame &&
          [frame.current, frame.incoming].map((src, index) =>
            src ? (
              <span
                key={src}
                className={[
                  styles.layer,
                  frame.playing && styles.current,
                  index === 0 && frame.initial && styles.initial,
                  index === 1 && styles.incoming,
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{ backgroundImage: `url(${JSON.stringify(src)})` }}
              />
            ) : null,
          )}
      </span>
      <span className={cards.label}>{name}</span>
    </>
  );
  return href === undefined ? (
    <button
      type="button"
      className={className}
      id={tab?.id}
      role={tab ? "tab" : undefined}
      aria-controls={tab?.controls}
      aria-selected={tab ? current : undefined}
      aria-pressed={tab ? undefined : current}
      tabIndex={tab?.tabIndex}
      onKeyDown={tab?.onKeyDown}
      onClick={onSelect}
    >
      {content}
    </button>
  ) : (
    <Link
      prefetch={false}
      href={href}
      className={className}
      aria-current={current ? "page" : undefined}
    >
      {content}
    </Link>
  );
}
