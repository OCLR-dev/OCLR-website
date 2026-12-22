import { compareTournamentSeasons } from "./tournament-order";
import { seasonNumber, seasonAppearanceFor } from "./player-timeline";
import { appearanceLabel } from "@/i18n/appearance";

type PublicChoice = { slug: string; season: string | null; name: string };

// Callers supply only the public projection. Never fall back to the last
// completed edition when a new season has not been announced.
export function featuredEdition<T extends PublicChoice & { status: string }>(
  editions: readonly T[],
) {
  const choices = editions.toSorted(compareTournamentSeasons);
  return (
    choices.find((item) => item.status === "live") ??
    choices.find((item) => item.status === "upcoming")
  );
}

export function editionMenu(
  editions: readonly PublicChoice[],
  tr: (message: string) => string,
) {
  return editions
    .toSorted(compareTournamentSeasons)
    .map(({ slug, name, season }) => {
      const number = seasonNumber(season);
      const appearance = seasonAppearanceFor(season);
      const label =
        appearance && slug === `s${number}`
          ? appearanceLabel(appearance, tr)
          : number &&
              !new RegExp(`\\b(?:S|Season\\s*)0*${number}\\b`, "i").test(name)
            ? `S${number} · ${name}`
            : name;
      return { href: `/tournaments/${slug}`, label };
    });
}
