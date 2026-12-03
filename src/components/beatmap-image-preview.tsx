"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAppTranslations } from "@/i18n/shared";
import { beatmapFullsizeUrl } from "@/lib/beatmap-artwork";
import styles from "./beatmap-image-preview.module.css";

function ImageDialog({ src, onClose }: { src: string; onClose: () => void }) {
  const tr = useAppTranslations();
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "failed">(
    "loading",
  );

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      className={styles.dialog}
      data-beatmap-image-preview
      aria-label={tr("Beatmap preview")}
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <button
        type="button"
        className={styles.close}
        aria-label={tr("Close")}
        title={tr("Close")}
        onClick={onClose}
        autoFocus
      >
        <span aria-hidden="true">×</span>
      </button>
      <div className={styles.canvas} aria-busy={status === "loading"}>
        {status !== "ready" && (
          <p role="status" className={styles.status}>
            {tr(status === "failed" ? "Cover unavailable" : "Loading…")}
          </p>
        )}
        {status !== "failed" && (
          <Image
            className={styles.image}
            src={src}
            alt={tr("Beatmap preview")}
            width={1920}
            height={1080}
            unoptimized
            loading="eager"
            onLoad={() => setStatus("ready")}
            onError={() => setStatus("failed")}
          />
        )}
      </div>
    </dialog>
  );
}

export function BeatmapImagePreview({
  source,
  children,
}: {
  source: string;
  children: ReactNode;
}) {
  const tr = useAppTranslations();
  const [target, setTarget] = useState<Element | null>(null);
  const src = beatmapFullsizeUrl(source);

  return (
    <>
      <a
        className={styles.trigger}
        href={src}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={tr("Beatmap preview")}
        aria-haspopup="dialog"
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
            return;
          event.preventDefault();
          setTarget(
            event.currentTarget.closest(".themed-site") ?? document.body,
          );
        }}
      >
        {children}
      </a>
      {target &&
        createPortal(
          <ImageDialog key={src} src={src} onClose={() => setTarget(null)} />,
          target,
        )}
    </>
  );
}
