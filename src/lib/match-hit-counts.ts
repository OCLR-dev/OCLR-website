import type { MatchGame, MatchScore } from "./match-model";

export function matchHitCounts(
  score: MatchScore,
  mode: MatchGame["mode"] | undefined,
) {
  const hits = score.hitCounts ? { ...score.hitCounts } : null;
  // osu! omits zero judgements from modern legacy MP score statistics.
  if (
    mode === "osu" &&
    score.providerFields.type === "legacy_match_score" &&
    hits &&
    Object.values(hits).some((count) => count !== null && count > 0)
  ) {
    hits.great ??= 0;
    hits.ok ??= 0;
    hits.meh ??= 0;
    hits.miss ??= 0;
  }
  return hits;
}
