"use client";
import { useRef, useState } from "react";
import {
  artworkSlots,
  artworkUploadLimit,
  type ArtworkSlot,
} from "@/lib/edition-artwork-model";
import { useAppTranslations } from "@/i18n/shared";

type LocalFile = {
  pending?: boolean;
  preview?: string;
  size?: number;
  error?: string;
};

export function useArtworkFiles() {
  const tr = useAppTranslations();
  const [files, setFiles] = useState<Partial<Record<ArtworkSlot, LocalFile>>>(
    {},
  );
  const readers = useRef<Partial<Record<ArtworkSlot, FileReader>>>({});
  function choose(key: ArtworkSlot, file?: File) {
    const update = (data: LocalFile) =>
      setFiles((old) => ({ ...old, [key]: data }));
    readers.current[key]?.abort();
    if (!file) return update({});
    if (
      file.size > artworkUploadLimit ||
      !file.size ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    )
      return update({
        error: tr(
          "Choose a still JPEG, PNG or WebP image up to 4096 × 4096 pixels.",
        ),
      });
    const reader = new FileReader();
    readers.current[key] = reader;
    update({ pending: true });
    reader.onerror = () => update({ error: tr("The file could not be read.") });
    reader.onload = () =>
      update({ preview: String(reader.result), size: file.size });
    reader.readAsDataURL(file);
  }
  const tooLarge =
    artworkSlots.reduce((n, s) => n + (files[s]?.size ?? 0), 0) >
    artworkUploadLimit;
  const uploads = Object.fromEntries(
    artworkSlots.flatMap((s) => {
      const data = files[s]?.preview;
      return data ? [[s, data.slice(data.indexOf(",") + 1)]] : [];
    }),
  );
  return {
    files,
    choose,
    tooLarge,
    valid:
      !tooLarge &&
      !artworkSlots.some((s) => files[s]?.pending || files[s]?.error),
    fields: Object.keys(uploads).length ? { artworkUploads: uploads } : {},
  };
}
