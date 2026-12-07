import { slotLabel } from "./mappool-model";

export type MappoolDeepLinkPool = {
  id: string;
  entries: readonly {
    id?: string;
    slot?: string;
    category?: string;
    position?: number;
    beatmapId?: number | null;
  }[];
};

export type MappoolDeepLinkTarget = {
  poolId: string;
  entryId: string;
  comment: boolean;
};

export type MappoolDeepLinkInput = {
  bid?: string | number | null;
  slot?: string | null;
  comment?: boolean;
};

function parseBeatmapId(value: string | number | null | undefined) {
  if (typeof value === "number")
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  const text = value?.trim() ?? "";
  if (!/^\d+$/.test(text)) return null;
  const parsed = Number(text);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

/** Accepts authored slots such as `nm5` or `TB`. */
export function normalizeMappoolSlot(value: string | null | undefined) {
  const text = value?.trim().toUpperCase() ?? "";
  return /^[A-Z]{1,4}\d{0,2}$/.test(text) ? text : null;
}

/** Public link that reopens a map's review area. */
export function mappoolReviewShareHref(
  slug: string,
  entry: { beatmapId?: number | null; slot: string },
) {
  const search = new URLSearchParams();
  if (entry.beatmapId) search.set("bid", String(entry.beatmapId));
  else search.set("slot", entry.slot);
  search.set("comment", "true");
  return `/tournaments/${encodeURIComponent(slug)}/mappools?${search}`;
}

/**
 * Resolves a public mappool deep link. `bid` identifies a beatmap directly;
 * `slot` covers archive entries without a beatmap ID. A `comment` flag only
 * takes effect together with one of those identifiers.
 */
export function findMappoolDeepLinkTarget(
  pools: readonly MappoolDeepLinkPool[],
  input: MappoolDeepLinkInput,
  poolId?: string,
): MappoolDeepLinkTarget | null {
  const bid = parseBeatmapId(input.bid);
  const slot = normalizeMappoolSlot(input.slot);
  if (bid === null && slot === null) return null;
  const candidates = poolId
    ? pools.filter((pool) => pool.id === poolId)
    : pools;
  for (const pool of candidates) {
    for (const entry of pool.entries) {
      const entrySlot =
        entry.slot ??
        (entry.category && entry.position
          ? slotLabel(entry.category, entry.position)
          : "");
      const entryId = entry.id ?? entrySlot;
      const matches =
        bid !== null ? entry.beatmapId === bid : entrySlot === slot;
      if (!matches || !entryId) continue;
      return {
        poolId: pool.id,
        entryId,
        comment: input.comment === true,
      };
    }
  }
  return null;
}
