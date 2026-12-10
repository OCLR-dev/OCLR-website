import { seasonArtwork } from "./season-artwork";

export const editionArtworkDimensions = new Map([
  ["/archive/s1/key-visual.webp", { width: 1728, height: 1080 }],
  ["/archive/s2/key-visual.avif", { width: 1379, height: 862 }],
  ["/archive/s3/key-visual.avif", { width: 995, height: 621 }],
  ["/archive/s4/key-visual.avif", { width: 1728, height: 1080 }],
  ["/archive/s5/key-visual.webp", { width: 1920, height: 1080 }],
  ["/archive/s6/key-visual.webp", { width: 1920, height: 1080 }],
  ["/archive/s7/key-visual.jpg", { width: 1920, height: 1080 }],
  ["/archive/s8/thumbnail.webp", { width: 1920, height: 1080 }],
  ["/archive/s9/thumbnail.webp", { width: 1920, height: 1080 }],
  ["/archive/s10/thumbnail.webp", { width: 1024, height: 1024 }],
  ["/oclr-s11-square-logo.webp", { width: 1200, height: 1200 }],
]);

const editionWidths = [256, 384, 640, 768] as const;
const beatmapWidths = [96, 192, 320, 384, 640] as const;
export const artworkWidths: ReadonlyMap<string, readonly number[]> = new Map<
  string,
  readonly number[]
>([
  ...Array.from(
    editionArtworkDimensions.keys(),
    (src) => [src, editionWidths] as const,
  ),
  ...Object.values(seasonArtwork).flatMap(({ light, raster }) =>
    raster ? [[light, editionWidths] as const] : [],
  ),
  ["/archive/beatmaps/1009329/cover.jpg", beatmapWidths],
  ["/archive/beatmaps/2314568/cover.jpg", beatmapWidths],
]);

export function artworkVariantPath(src: string, width: number) {
  return `/branding/responsive-artwork${src}/${width}.webp`;
}

export function artworkSrcSet(src: string) {
  return artworkWidths
    .get(src)
    ?.map((width) => `${artworkVariantPath(src, width)} ${width}w`)
    .join(", ");
}
