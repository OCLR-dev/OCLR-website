import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { artworkVariantPath, artworkWidths } from "../src/lib/artwork-variants";

const publicDirectory = new URL("../public/", import.meta.url);
for (const [src, widths] of artworkWidths) {
  const input = new URL(src.slice(1), publicDirectory);
  const inputImage = sharp(fileURLToPath(input));
  const dimensions = await inputImage.metadata();
  if (!dimensions.width || dimensions.width < Math.max(...widths))
    throw new Error(`Artwork cannot provide the registered widths: ${src}`);
  const variants = widths.map((width) => ({
    width,
    url: new URL(artworkVariantPath(src, width).slice(1), publicDirectory),
  }));
  await mkdir(new URL(".", variants[0].url), {
    recursive: true,
  });
  await Promise.all(
    variants.map(({ width, url }) =>
      inputImage
        .clone()
        .resize({ width, withoutEnlargement: true })
        .webp({ quality: 75 })
        .toFile(fileURLToPath(url)),
    ),
  );
}
