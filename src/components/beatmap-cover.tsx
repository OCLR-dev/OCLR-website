"use client";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { useAppTranslations } from "@/i18n/shared";

import {
  beatmapCoverSources,
  isArchiveBeatmapCover,
  isOfficialBeatmapFullsize,
  type BeatmapCoverVariant,
} from "@/lib/beatmap-artwork";
import Image from "next/image";
import { useState, type CSSProperties } from "react";
import { BeatmapImagePreview } from "./beatmap-image-preview";
import { ResponsiveArtwork } from "./responsive-artwork";

const coverDimensions = {
  cover: { width: 180, height: 100 },
  list: { width: 152, height: 80 },
  thumbnail: { width: 96, height: 54 },
  card: { width: 320, height: 180 },
} satisfies Record<BeatmapCoverVariant, { width: number; height: number }>;
const cardSizes = "(max-width: 640px) 100vw, 300px";

export function ArchiveBeatmapCoverImage({
  src,
  variant = "card",
  style,
  onError,
}: {
  src: string;
  variant?: BeatmapCoverVariant;
  style?: CSSProperties;
  onError?: () => void;
}) {
  const dimensions = coverDimensions[variant];

  return (
    <ResponsiveArtwork
      src={src}
      alt=""
      {...dimensions}
      sizes={variant === "card" ? cardSizes : `${dimensions.width}px`}
      style={style}
      onError={onError}
    />
  );
}

export function BeatmapCover({
  setId,
  coverPath,
  backgroundSetId,
  fallbackSetId,
  compact = false,
  variant = "cover",
  preview = false,
}: {
  setId: number | null | undefined;
  coverPath?: string;
  backgroundSetId?: number | null;
  fallbackSetId?: number | null;
  compact?: boolean;
  variant?: BeatmapCoverVariant;
  preview?: boolean;
}) {
  const tr = useAppTranslations();

  const sources = beatmapCoverSources({
    setId,
    coverPath,
    backgroundSetId,
    fallbackSetId,
    variant,
  });
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const src = sources.find((value) => !failedSources.includes(value));
  const markFailed = (source: string) =>
    setFailedSources((value) =>
      value.includes(source) ? value : [...value, source],
    );
  const image = !src ? null : isArchiveBeatmapCover(src) ? (
    <ArchiveBeatmapCoverImage
      src={src}
      variant={variant}
      onError={() => markFailed(src)}
    />
  ) : (
    <Image
      src={cachedImageUrl(src)}
      alt=""
      {...coverDimensions[variant]}
      sizes={variant === "card" ? cardSizes : undefined}
      unoptimized={
        !isOfficialBeatmapFullsize(src) ||
        (variant !== "card" && variant !== "thumbnail")
      }
      onError={() => markFailed(src)}
    />
  );
  return (
    <div className="beatmap-cover">
      {!src ? (
        <span
          className="muted small"
          aria-label={compact ? tr("Cover unavailable") : undefined}
          title={compact ? tr("Cover unavailable") : undefined}
        >
          {compact ? "—" : tr("Cover unavailable")}
        </span>
      ) : preview ? (
        <BeatmapImagePreview source={src}>{image}</BeatmapImagePreview>
      ) : (
        image
      )}
    </div>
  );
}
