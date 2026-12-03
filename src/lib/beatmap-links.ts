/** Difficulty and set IDs have different destinations. Never infer one from the other. */
export function beatmapLinks(
  beatmapId: number | null | undefined,
  setId: number | null | undefined,
) {
  const valid = (id: number | null | undefined): id is number =>
    Number.isSafeInteger(id) && id! > 0;
  return {
    web: valid(beatmapId)
      ? `https://osu.ppy.sh/beatmaps/${beatmapId}`
      : valid(setId)
        ? `https://osu.ppy.sh/beatmapsets/${setId}`
        : null,
    // Match osu-web's official difficulty/set deep-link helpers.
    direct: valid(beatmapId)
      ? `osu://b/${beatmapId}`
      : valid(setId)
        ? `osu://s/${setId}`
        : null,
  };
}

/** Share the action destination, including archive original-map fallbacks. */
export function beatmapActionLinks({
  beatmapId,
  setId,
  originalBeatmapId,
  originalSetId,
  beatmapMissing = false,
  preferOriginal = false,
}: {
  beatmapId?: number | null;
  setId?: number | null;
  originalBeatmapId?: number | null;
  originalSetId?: number | null;
  beatmapMissing?: boolean;
  preferOriginal?: boolean;
}) {
  const originalLinks = beatmapLinks(originalBeatmapId, originalSetId);
  const useOriginal =
    (preferOriginal || (beatmapMissing && !setId)) &&
    !!(originalLinks.web || originalLinks.direct);
  return {
    ...(useOriginal ? originalLinks : beatmapLinks(beatmapId, setId)),
    useOriginal,
  };
}
