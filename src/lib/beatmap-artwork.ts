/** Official cover paths use beatmapSET IDs, never difficulty IDs. */
export function beatmapCoverUrl(setId: number | null | undefined) {
  return Number.isSafeInteger(setId) && setId! > 0
    ? `https://assets.ppy.sh/beatmaps/${setId}/covers/cover.jpg`
    : null;
}

/** 152:80 list artwork provided by osu!. */
export function beatmapListCoverUrl(setId: number | null | undefined) {
  return Number.isSafeInteger(setId) && setId! > 0
    ? `https://assets.ppy.sh/beatmaps/${setId}/covers/list@2x.jpg`
    : null;
}

export function isOfficialBeatmapFullsize(source: string) {
  return /^https:\/\/assets\.ppy\.sh\/beatmaps\/[1-9]\d*\/covers\/fullsize\.jpg$/.test(
    source,
  );
}

export function isArchiveBeatmapCover(source: string) {
  return /^\/archive\/beatmaps\/[1-9]\d*\/cover\.jpg$/.test(source);
}

/** Preview the artwork that actually loaded, preserving reviewed/custom sources. */
export function beatmapFullsizeUrl(source: string) {
  return source.replace(
    /^(https:\/\/assets\.ppy\.sh\/beatmaps\/[1-9]\d*\/covers\/)(?:cover|list|card|slimcover)(?:@2x)?(\.jpg)(?=[?#]|$)/,
    "$1fullsize$2",
  );
}

export type BeatmapCoverVariant = "cover" | "list" | "thumbnail" | "card";

/** A reviewed background alternative affects artwork only, never map identity. */
export function beatmapCoverSources({
  setId,
  coverPath,
  backgroundSetId,
  fallbackSetId,
  variant = "cover",
}: {
  setId: number | null | undefined;
  coverPath?: string;
  backgroundSetId?: number | null;
  fallbackSetId?: number | null;
  variant?: BeatmapCoverVariant;
}) {
  const useList = variant === "list" || variant === "thumbnail";
  const preferFullsize = variant === "card" || variant === "thumbnail";
  const coverUrl = useList ? beatmapListCoverUrl : beatmapCoverUrl;
  const sources = [
    coverPath,
    coverUrl(backgroundSetId),
    coverUrl(setId),
    coverUrl(fallbackSetId),
  ].filter((value): value is string => typeof value === "string");
  return [
    ...new Set(
      preferFullsize
        ? sources.flatMap((source) => [beatmapFullsizeUrl(source), source])
        : sources,
    ),
  ];
}
