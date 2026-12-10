import type { CSSProperties } from "react";
import type { SeasonArtwork } from "@/lib/season-artwork";
import { ResponsiveArtwork } from "./responsive-artwork";
import styles from "./season-artwork-backdrop.module.css";

/** Fill the visible box while reserving enough image pixels for cover cropping. */
export function SeasonArtworkBackdrop({
  artwork,
  className,
  width,
  height,
}: {
  artwork: SeasonArtwork;
  className: string;
  width: number;
  height: number;
}) {
  const raster = artwork.light === artwork.dark ? artwork.raster : undefined;
  if (raster) {
    const coverWidth = Math.ceil(
      Math.max(width, (height * raster.width) / raster.height),
    );
    return (
      <span className={className} aria-hidden="true">
        <ResponsiveArtwork
          className={styles.image}
          src={artwork.light}
          sizes={`${coverWidth}px`}
          alt=""
          fill
        />
      </span>
    );
  }
  return (
    <span
      className={`${className} ${styles.background}`}
      aria-hidden="true"
      style={
        {
          "--season-art-light": `url("${artwork.light}")`,
          "--season-art-dark": `url("${artwork.dark}")`,
        } as CSSProperties
      }
    />
  );
}
