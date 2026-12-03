"use client";
import { cachedImageUrl } from "@/lib/osu-image-urls";
import { useAppTranslations } from "@/i18n/shared";

import {
  beatmapCoverSources,
  isOfficialBeatmapFullsize,
} from "@/lib/beatmap-artwork";
import Image from "next/image";
import { useState } from "react";
import { BeatmapImagePreview } from "./beatmap-image-preview";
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
  variant?: "cover" | "list" | "thumbnail";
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
      width={variant === "thumbnail" ? 96 : variant === "list" ? 152 : 180}
      height={variant === "thumbnail" ? 54 : variant === "list" ? 80 : 100}
      unoptimized={variant !== "thumbnail" || !isOfficialBeatmapFullsize(src)}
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
