"use client";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { useAppTranslations } from "@/i18n/shared";

import {
  beatmapCoverSources,
  isOfficialBeatmapFullsize,
  type BeatmapCoverVariant,
} from "@/lib/beatmap-artwork";
import Image from "next/image";
import { useState } from "react";
import { BeatmapImagePreview } from "./beatmap-image-preview";

const coverDimensions = {
  cover: { width: 180, height: 100 },
  list: { width: 152, height: 80 },
  thumbnail: { width: 96, height: 54 },
  card: { width: 320, height: 180 },
} satisfies Record<BeatmapCoverVariant, { width: number; height: number }>;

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
  const image = src ? (
    <Image
      src={cachedImageUrl(src)}
      alt=""
      {...coverDimensions[variant]}
      sizes={variant === "card" ? "(max-width: 640px) 100vw, 300px" : undefined}
      unoptimized={
        !isOfficialBeatmapFullsize(src) ||
        (variant !== "card" && variant !== "thumbnail")
      }
      onError={() =>
        setFailedSources((value) =>
          value.includes(src) ? value : [...value, src],
        )
      }
    />
  ) : null;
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
