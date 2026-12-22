import { z } from "zod";

export const artworkSlots = ["logo", "background", "keyVisual"] as const;
export type ArtworkSlot = (typeof artworkSlots)[number];
export const artworkUploadLimit = 5 * 1024 * 1024;
const encoded = z
  .string()
  .min(4)
  .max(Math.ceil(artworkUploadLimit / 3) * 4)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/)
  .optional();
export const artworkUploads = z.strictObject({
  logo: encoded,
  background: encoded,
  keyVisual: encoded,
});
export const uploadedArtworkPath = z
  .string()
  .max(160)
  .regex(
    /^\/api\/tournaments\/[a-z0-9]+(?:-[a-z0-9]+)*\/artwork\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\.webp$/,
  );
export const isUploadedArtwork = (value?: string | null) =>
  !!value?.startsWith("/api/tournaments/");
export function artworkPath(slug: string, id: string) {
  return "/api/tournaments/" + slug + "/artwork/" + id + ".webp";
}
