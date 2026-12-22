import { z } from "zod";

// Absence preserves historical behavior. Explicit false/standard always wins.
const artwork = z.enum(["standard", "nebula-v1"]);
export const seasonSettingsSchema = z.strictObject({
  playoffWeeks: z.union([z.literal(3), z.literal(4)]).optional(),
  playoffs: z.enum(["standard", "four-groups-v1"]).optional(),
  referee: z.enum(["standard", "split-v1"]).optional(),
  exTiers: z.boolean().optional(),
  branding: artwork.optional(),
  artwork: z
    .strictObject({
      banner: artwork.optional(),
      dashboard: artwork.optional(),
      draft: artwork.optional(),
      result: artwork.optional(),
    })
    .optional(),
  ratingImport: z.boolean().optional(),
  ratingRefresh: z.boolean().optional(),
  ratings: z.boolean().optional(),
});
export type SeasonSettings = z.infer<typeof seasonSettingsSchema>;
export function seasonSettings(e: {
  slug: string;
  season?: string | null;
  seasonSettings?: SeasonSettings;
}) {
  const official = e.slug === "s11";
  const preview = official || e.slug === "dev-s11";
  const value = e.seasonSettings;
  return {
    playoffWeeks: value?.playoffWeeks ?? 3,
    playoffs: value?.playoffs ?? (official ? "four-groups-v1" : "standard"),
    referee:
      value?.referee ??
      (/^s?11$/i.test(e.season ?? "") ? "split-v1" : "standard"),
    exTiers: value?.exTiers ?? preview,
    artwork: value?.artwork ?? {},
    branding: value?.branding ?? (preview ? "nebula-v1" : "standard"),
    ratingImport: value?.ratingImport ?? official,
    ratingRefresh: value?.ratingRefresh ?? official,
    ratings: value?.ratings ?? official,
  } satisfies Required<SeasonSettings>;
}
export function publicSeasonSettings(value?: SeasonSettings) {
  if (!value) return undefined;
  const { playoffs, branding, ratings } = value;
  const artwork = value.artwork && {
    banner: value.artwork.banner,
    draft: value.artwork.draft,
  };
  return { playoffs, branding, ratings, ...(artwork && { artwork }) };
}
