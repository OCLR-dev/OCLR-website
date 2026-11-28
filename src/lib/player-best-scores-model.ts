import { z } from "zod";

/** One normalized best-score (BP) row. Only public osu! score metadata is kept. */
export const playerBestScoreSchema = z.strictObject({
  scoreId: z.int().positive().nullable(),
  beatmapId: z.int().positive(),
  beatmapsetId: z.int().positive().nullable(),
  title: z.string().max(300),
  artist: z.string().max(300),
  version: z.string().max(300),
  difficultyRating: z.number().finite().nonnegative(),
  mods: z.array(z.string().min(1).max(16)).max(16),
  accuracy: z.number().min(0).max(1),
  maxCombo: z.int().nonnegative(),
  pp: z.number().finite().nonnegative(),
  weightedPp: z.number().finite().nonnegative(),
  rank: z.string().max(8),
  endedAt: z.iso.datetime({ offset: true }).nullable(),
});
export type PlayerBestScore = z.infer<typeof playerBestScoreSchema>;

/** osu!standard scores the top 100 plays; keep the same bound. */
export const playerBestScoresSchema = z.array(playerBestScoreSchema).max(100);

/** osu!'s playcount bonus is capped below 417 pp. */
export const PLAYER_PP_BONUS_BASE = 416.6667;
export const PLAYER_PP_BONUS_DECAY = 0.9994;
export const PLAYER_PP_SCORE_DECAY = 0.95;

const rawScoreSchema = z.object({
  id: z.int().positive().nullish(),
  legacy_score_id: z.int().positive().nullish(),
  beatmap_id: z.int().positive().nullish(),
  beatmap: z
    .object({
      id: z.int().positive(),
      version: z.string().max(300).nullish(),
      difficulty_rating: z.number().finite().nonnegative().nullish(),
    })
    .nullish(),
  beatmapset: z
    .object({
      id: z.int().positive().nullish(),
      artist: z.string().max(300).nullish(),
      title: z.string().max(300).nullish(),
    })
    .nullish(),
  pp: z.number().finite().nonnegative().nullish(),
  accuracy: z.number().min(0).max(1).nullish(),
  max_combo: z.int().nonnegative().nullish(),
  rank: z.string().max(8).nullish(),
  ended_at: z.iso.datetime({ offset: true }).nullish(),
  mods: z
    .array(z.object({ acronym: z.string().min(1).max(16) }))
    .max(16)
    .nullish(),
  // The provider's weighted value already applies 0.95^index. Recompute only
  // when an older response omits it.
  weight: z
    .object({
      percentage: z.number().finite().nonnegative(),
      pp: z.number().finite().nonnegative(),
    })
    .nullish(),
});
const rawScoresSchema = z.array(rawScoreSchema).max(100);

/** Turn an osu! API/website score list into the compact cached projection. */
export function normalizePlayerBestScores(raw: unknown): PlayerBestScore[] {
  const parsed = rawScoresSchema.parse(raw);
  const scores: PlayerBestScore[] = [];
  for (const [index, score] of parsed.entries()) {
    const beatmap = score.beatmap;
    if (!beatmap || score.pp === null || score.pp === undefined) continue;
    const mods = [
      ...new Set(
        (score.mods ?? [])
          .map((mod) => mod.acronym.trim().toUpperCase())
          .filter((mod) => mod.length > 0 && mod.length <= 16),
      ),
    ].slice(0, 16);
    scores.push({
      scoreId: score.id ?? score.legacy_score_id ?? null,
      beatmapId: beatmap.id,
      beatmapsetId: score.beatmapset?.id ?? null,
      title: score.beatmapset?.title ?? "",
      artist: score.beatmapset?.artist ?? "",
      version: beatmap.version ?? "",
      difficultyRating: beatmap.difficulty_rating ?? 0,
      mods,
      accuracy: score.accuracy ?? 0,
      maxCombo: score.max_combo ?? 0,
      pp: score.pp,
      weightedPp:
        score.weight?.pp ??
        score.pp * PLAYER_PP_SCORE_DECAY ** Math.min(index, 99),
      rank: score.rank ?? "",
      endedAt: score.ended_at ?? null,
    });
  }
  return scores;
}

/** osu!'s bonus for the number of submitted plays (osu!standard). */
export function playcountBonusPp(playCount: number | null): number | null {
  if (playCount === null || !Number.isSafeInteger(playCount) || playCount < 0)
    return null;
  return (
    PLAYER_PP_BONUS_BASE *
    (1 - PLAYER_PP_BONUS_DECAY ** Math.min(playCount, 1_000_000_000))
  );
}

/**
 * osu! total pp = weighted top-100 sum + playcount bonus. The result is an
 * estimate because osu! may recalculate saved scores after a scoring change.
 */
export function derivePlayerPp(
  scores: readonly PlayerBestScore[],
  playCount: number | null,
): { basePp: number; bonusPp: number | null; derivedPp: number | null } {
  const basePp = scores.reduce(
    (sum, score, index) =>
      sum +
      (Number.isFinite(score.weightedPp) && score.weightedPp >= 0
        ? score.weightedPp
        : score.pp * PLAYER_PP_SCORE_DECAY ** Math.min(index, 99)),
    0,
  );
  const bonusPp = playcountBonusPp(playCount);
  return {
    basePp,
    bonusPp,
    derivedPp: bonusPp === null ? null : basePp + bonusPp,
  };
}
