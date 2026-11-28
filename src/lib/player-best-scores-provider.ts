import { setTimeout as wait } from "node:timers/promises";
import { HttpError } from "./http-error";
import { osuApi } from "./osu-api";
import {
  normalizePlayerBestScores,
  type PlayerBestScore,
} from "./player-best-scores-model";

const BEST_SCORES_PATH = (osuId: number) =>
  `/users/${osuId}/scores/best?mode=osu&limit=100`;
const WEB_BEST_SCORES_URL = (osuId: number) =>
  `https://osu.ppy.sh/users/${osuId}/scores/best?mode=osu&limit=100`;
const WEB_PACE_MS = 1100;

export type PlayerBestScoresFetch =
  | {
      kind: "scores";
      scores: PlayerBestScore[];
      source: "api" | "web";
    }
  | { kind: "not-found" }
  | { kind: "rate-limited" }
  | { kind: "unauthorized" }
  | { kind: "failed" };

// A missing credential or a rejected API route should not double every request.
// A 404 is player-specific, so it must not disable the official route.
let officialApiDisabled = false;

function officialCredentialsConfigured() {
  return Boolean(
    process.env.OSU_CLIENT_ID?.trim() && process.env.OSU_CLIENT_SECRET?.trim(),
  );
}

async function fetchOfficial(osuId: number): Promise<PlayerBestScoresFetch> {
  try {
    const raw = await osuApi(BEST_SCORES_PATH(osuId));
    return {
      kind: "scores",
      scores: normalizePlayerBestScores(raw),
      source: "api",
    };
  } catch (error) {
    if (error instanceof HttpError && error.status === 404)
      return { kind: "not-found" };
    if (error instanceof HttpError && error.status === 429)
      return { kind: "rate-limited" };
    if (error instanceof HttpError && error.status === 503) {
      officialApiDisabled = true;
      return { kind: "failed" };
    }
    officialApiDisabled = true;
    return { kind: "failed" };
  }
}

async function fetchPublicWeb(osuId: number): Promise<PlayerBestScoresFetch> {
  let response: Response;
  try {
    response = await fetch(WEB_BEST_SCORES_URL(osuId), {
      headers: { Accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    return { kind: "failed" };
  }
  if (response.status === 404) {
    void response.body?.cancel().catch(() => {});
    return { kind: "not-found" };
  }
  if (response.status === 429) {
    void response.body?.cancel().catch(() => {});
    return { kind: "rate-limited" };
  }
  if (response.status === 401 || response.status === 403) {
    void response.body?.cancel().catch(() => {});
    return { kind: "unauthorized" };
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    return { kind: "failed" };
  }
  try {
    return {
      kind: "scores",
      scores: normalizePlayerBestScores(await response.json()),
      source: "web",
    };
  } catch {
    return { kind: "failed" };
  }
}

/**
 * Only the background worker calls this. The official API is preferred; the
 * public profile endpoint is the fallback for accounts osu! keeps outside the
 * current ranking. Neither response includes private user fields.
 */
export async function fetchPlayerBestScores(
  osuId: number,
): Promise<PlayerBestScoresFetch> {
  if (!Number.isSafeInteger(osuId) || osuId < 1) return { kind: "failed" };
  if (!officialApiDisabled && officialCredentialsConfigured()) {
    const official = await fetchOfficial(osuId);
    if (official.kind === "scores" && official.scores.length > 0)
      return official;
    if (official.kind === "rate-limited" || official.kind === "unauthorized")
      return official;
    // An empty list, a 404, or a rejected route all fall through. An unranked
    // account can still have public scores on the profile endpoint.
  }

  // Never send the fallback directly after a rejected official request.
  await wait(WEB_PACE_MS);
  return fetchPublicWeb(osuId);
}
