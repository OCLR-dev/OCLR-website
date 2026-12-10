import {
  prepareReplayArchive,
  ReplayArchiveError,
} from "./replay-playback-archive";
import type {
  ReplayArchiveRequest,
  ReplayArchiveResponse,
} from "./replay-playback-worker-client";

function prepareArchives({
  beatmap,
  skin,
  beatmapHash,
}: ReplayArchiveRequest): ReplayArchiveResponse {
  let preparedBeatmap: ArrayBuffer;
  try {
    preparedBeatmap = prepareReplayArchive(beatmap, beatmapHash);
  } catch (error) {
    return {
      ok: false,
      reason:
        error instanceof ReplayArchiveError && error.reason === "mismatch"
          ? "mismatch"
          : "beatmap",
    };
  }

  try {
    return {
      ok: true,
      beatmap: preparedBeatmap,
      skin: prepareReplayArchive(skin),
    };
  } catch {
    return { ok: false, reason: "skin" };
  }
}

self.onmessage = (event: MessageEvent<ReplayArchiveRequest>) => {
  const result = prepareArchives(event.data);
  self.postMessage(result, {
    transfer: result.ok ? [result.beatmap, result.skin] : [],
  });
};
