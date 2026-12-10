export type ReplayArchiveRequest = {
  beatmap: ArrayBuffer;
  skin: ArrayBuffer;
  beatmapHash: string;
};

export type ReplayArchiveResponse =
  | { ok: true; beatmap: ArrayBuffer; skin: ArrayBuffer }
  | { ok: false; reason: "beatmap" | "mismatch" | "skin" };

export async function prepareReplayPlaybackArchives(
  source: ReplayArchiveRequest,
  signal: AbortSignal,
): Promise<ReplayArchiveResponse> {
  signal.throwIfAborted();
  const worker = new Worker(
    new URL("./replay-playback.worker.ts", import.meta.url),
    { type: "module" },
  );
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      signal.removeEventListener("abort", abort);
      worker.terminate();
    };
    const fail = (error: unknown) => {
      cleanup();
      reject(error);
    };
    const abort = () => fail(signal.reason);
    const workerError = () =>
      fail(new Error("Could not prepare replay archives"));

    worker.onmessage = (event: MessageEvent<ReplayArchiveResponse>) => {
      cleanup();
      resolve(event.data);
    };
    worker.onerror = workerError;
    worker.onmessageerror = workerError;
    signal.addEventListener("abort", abort, { once: true });
    try {
      worker.postMessage(source, [source.beatmap, source.skin]);
    } catch (error) {
      fail(error);
    }
  });
}
