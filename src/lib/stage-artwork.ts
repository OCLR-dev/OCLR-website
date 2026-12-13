import { beatmapListCoverUrl } from "./beatmap-artwork";
import { cachedImageUrl } from "./osu-image-urls";

/** Cover artwork for each competition stage, in mappool save order. */
export function stageArtworkFromPools(
  pools: readonly {
    stage: string;
    entries: readonly { metadata: { setId: number | null } }[];
  }[],
) {
  const artwork: Record<string, string[]> = {};
  for (const pool of pools) {
    const sources = (artwork[pool.stage] ??= []);
    for (const { metadata } of pool.entries) {
      const cover = beatmapListCoverUrl(metadata.setId);
      if (cover) sources.push(cachedImageUrl(cover));
    }
  }
  for (const stage of Object.keys(artwork))
    artwork[stage] = [...new Set(artwork[stage])];
  return artwork;
}
