import type { SeasonAppearance } from "./preferences";

export type SeasonFilterOption = {
  /** Stable URL value; also the key used to match rows to a season. */
  slug: string;
  label: string;
  count: number;
  appearance: SeasonAppearance | null;
};

/** First number in a saved season label; used for ordering and keys. */
export function seasonNumber(season: string | null | undefined) {
  const match = season ? /(\d+)/.exec(season) : null;
  return match ? Number(match[1]) : null;
}

/** Use the same short "S10" label the player profile gives its season cards. */
export function seasonLabel(season: string | null | undefined) {
  const value = season?.trim() ?? "";
  const match = /^(?:S|Season\s*)?0*(\d+)$/i.exec(value);
  return match ? `S${Number(match[1])}` : value || "—";
}

/** URL/key form shared by every season filter, e.g. "10" -> "s10". */
export function seasonSlug(season: string | null | undefined) {
  const number = seasonNumber(season);
  return number === null ? null : `s${number}`;
}

/** Newest season first; non-numeric labels follow in stable slug order. */
export function sortSeasonOptions(options: SeasonFilterOption[]) {
  return [...options].sort((left, right) => {
    const leftNumber = seasonNumber(left.slug);
    const rightNumber = seasonNumber(right.slug);
    if (leftNumber !== rightNumber) {
      if (leftNumber === null) return 1;
      if (rightNumber === null) return -1;
      return rightNumber - leftNumber;
    }
    return left.slug.localeCompare(right.slug, "en");
  });
}
