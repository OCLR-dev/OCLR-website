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
export function editionBrand(
  edition: EditionIdentity,
  surface?: "banner" | "dashboard" | "draft" | "result",
) {
  const override = surface && edition.seasonSettings?.artwork?.[surface];
  const numbered = edition.slug === "s11" || edition.slug === "dev-s11";
  const legacyWinter =
    !override &&
    edition.seasonSettings?.branding === undefined &&
    edition.season === "11";
  const nebula = (override ?? seasonSettings(edition).branding) === "nebula-v1";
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
