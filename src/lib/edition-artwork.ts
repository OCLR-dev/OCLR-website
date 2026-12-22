import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { editionState, editionArtwork } from "@/db/schema";
import type { Edition } from "./editions";
import type { User } from "./auth/sessions";
import { assertReadCapability } from "./auth/staff";
import { HttpError } from "./http-error";
import {
  artworkSlots,
  artworkPath,
  artworkUploadLimit,
  isUploadedArtwork,
  type ArtworkSlot,
} from "./edition-artwork-model";

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];
type Uploads = Partial<Record<ArtworkSlot, string>>;
type Images = Partial<Record<ArtworkSlot, Buffer>>;

export async function prepareArtwork(uploads: Uploads = {}): Promise<Images> {
  const normalized: Images = {};
  let total = 0;
  // Decode sequentially before taking the tournament lock.
  for (const slot of artworkSlots) {
    const encoded = uploads[slot];
    if (!encoded) continue;
    const input = Buffer.from(encoded, "base64");
    total += input.length;
    if (total > artworkUploadLimit)
      throw new HttpError(413, "Choose up to 5 MB of artwork per save.");
    try {
      const image = sharp(input, {
        failOn: "warning",
        limitInputPixels: 4096 ** 2,
      });
      const { width, height, format, pages = 1 } = await image.metadata();
      if (
        !["jpeg", "png", "webp"].includes(format) ||
        !width ||
        !height ||
        width > 4096 ||
        height > 4096 ||
        pages !== 1
      )
        throw new Error();
      const out = await image
        .autoOrient()
        .resize(
          slot === "logo"
            ? { width: 768, height: 768, fit: "cover" }
            : {
                width: 2560,
                height: 1600,
                fit: "inside",
                withoutEnlargement: true,
              },
        )
        .webp({ quality: 85 })
        .toBuffer();
      if (out.length > 1048576)
        throw new HttpError(
          400,
          "The processed image exceeds 1 MB. Choose a smaller image.",
        );
      normalized[slot] = out;
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(
        400,
        "Choose a still JPEG, PNG or WebP image up to 4096 × 4096 pixels.",
      );
    }
  }
  return normalized;
}

// Caller holds the edition row lock and has checked the source revision.
export async function saveArtwork(
  tx: Tx,
  edition: Edition,
  requested: Edition["branding"],
  images: Images,
) {
  const branding = { ...requested };
  for (const slot of artworkSlots) {
    const before = edition.branding[slot],
      image = images[slot];
    if (isUploadedArtwork(branding[slot]) && branding[slot] !== before)
      throw new HttpError(400, "Keep the current upload or choose a new file.");
    if (image) {
      const id = randomUUID();
      await tx
        .insert(editionArtwork)
        .values({ editionSlug: edition.slug, slot, id, image })
        .onConflictDoUpdate({
          target: [editionArtwork.editionSlug, editionArtwork.slot],
          set: { id, image },
        });
      branding[slot] = artworkPath(edition.slug, id);
    } else if (isUploadedArtwork(before) && before !== branding[slot]) {
      await tx
        .delete(editionArtwork)
        .where(
          and(
            eq(editionArtwork.editionSlug, edition.slug),
            eq(editionArtwork.slot, slot),
          ),
        );
    }
  }
  return branding;
}

export async function readArtwork(
  slug: string,
  id: string,
  viewer: () => Promise<User | null | undefined>,
) {
  const [row] = await db()
    .select({
      image: editionArtwork.image,
      published: sql<boolean>`${editionState.configuration}->'published'='true'::jsonb`,
    })
    .from(editionArtwork)
    .innerJoin(editionState, eq(editionState.slug, editionArtwork.editionSlug))
    .where(
      and(
        eq(editionArtwork.editionSlug, slug),
        eq(editionArtwork.id, id),
        sql`${editionState.configuration}->'branding'->>${editionArtwork.slot}=${artworkPath(slug, id)}`,
      ),
    );
  if (!row) throw new HttpError(404, "Artwork not found.");
  if (!row.published) {
    const user = await viewer();
    if (!user) throw new HttpError(404, "Artwork not found.");
    await assertReadCapability(user, "configure_tournament", slug);
  }
  return row.image;
}
