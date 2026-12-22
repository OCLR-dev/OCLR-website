import { seasonSettings, type SeasonSettings } from "./season-settings";

type EditionIdentity = {
  slug: string;
  season?: string | null;
  seasonSettings?: SeasonSettings;
};

export const winterBanner = "/branding/oclr-s11-winter-banner.svg";
export const nebulaBackground = "/oclr-s11-website-background.webp";
export const nebulaWordmark = "/branding/home-s11/oclr-layer.svg";

// Winter artwork contains a literal S11. Reuse the unnumbered layers when
// another edition opts into the same palette and illustrations.
export function editionBrand(edition: EditionIdentity) {
  const numbered = edition.slug === "s11" || edition.slug === "dev-s11";
  const legacyWinter =
    edition.seasonSettings?.branding === undefined && edition.season === "11";
  const nebula = seasonSettings(edition).branding === "nebula-v1";
  return {
    nebula,
    numbered: numbered && nebula,
    banner:
      (numbered && nebula) || legacyWinter
        ? winterBanner
        : nebula
          ? nebulaBackground
          : null,
    dashboard: nebula ? nebulaBackground : null,
    wordmark: nebula ? nebulaWordmark : null,
    portrait: nebula ? "/branding/home-hero/liru-jade-fan-610.webp" : null,
    draft: nebula
      ? numbered
        ? "/branding/oclr-s11-logo.svg"
        : nebulaWordmark
      : null,
    result: nebula
      ? numbered
        ? "/oclr-s11-classic-wordmark-soft.png"
        : nebulaWordmark
      : null,
  };
}
