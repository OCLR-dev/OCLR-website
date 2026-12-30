"use client";

import { useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAppTranslations } from "@/i18n/shared";
import { useBeatmapActionMenu } from "./beatmap-actions";
import { MappoolActionIcon } from "./mappool-action-icon";
import {
  formatReplayMapLabel,
  MappoolReplayDialog,
} from "./mappool-replay-dialog";
import { MappoolReplayPlayer } from "./mappool-replay-player";

export function PublicMappoolReplayButton({
  assetsUrl,
  autoPreview = false,
  beatmapMd5,
  playerName,
  slot,
  title,
  difficulty,
}: {
  assetsUrl?: string;
  autoPreview?: boolean;
  beatmapMd5?: string | null;
  playerName?: string;
  slot: string;
  title: string;
  difficulty: string;
}) {
  const tr = useAppTranslations();
  const menu = useBeatmapActionMenu();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const available = Boolean(
    assetsUrl && (beatmapMd5 || (autoPreview && beatmapMd5 === null)),
  );
  const label = autoPreview ? tr("Auto preview") : tr("Open replay player");
  const badge = available
    ? autoPreview
      ? "Auto"
      : playerName?.trim() || undefined
    : undefined;

  const dialog =
    open && assetsUrl && beatmapMd5 !== undefined ? (
      <MappoolReplayDialog
        id={id}
        slot={slot}
        map={formatReplayMapLabel(title, difficulty)}
        autoPreview={autoPreview}
        replayer={autoPreview ? undefined : playerName}
        onClose={() => {
          setOpen(false);
          if (menu) menu.returnFocus();
          else trigger.current?.focus();
        }}
      >
        <MappoolReplayPlayer
          key={`${assetsUrl}:${beatmapMd5}:${autoPreview ? slot : ""}`}
          {...(autoPreview
            ? { previewSlot: slot }
            : { replayUrl: `${assetsUrl}/replay.osr` })}
          assetsUrl={assetsUrl}
          beatmapMd5={beatmapMd5}
          filename={title}
        />
      </MappoolReplayDialog>
    ) : null;

  return (
    <>
      <button
        ref={trigger}
        className={
          menu
            ? "beatmap-menu-item mappool-replay-action"
            : "button secondary mappool-icon-action mappool-replay-action"
        }
        type="button"
        role={menu ? "menuitem" : undefined}
        disabled={!available}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label} · ${slot}`}
        title={available ? label : tr("No replays attached.")}
        onClick={() => {
          if (!available) return;
          menu?.closeMenu();
          setOpen(true);
        }}
      >
        <MappoolActionIcon kind="play" />
        {menu && <span className="beatmap-menu-item-label">{label}</span>}
        {menu && badge && (
          <span className="beatmap-menu-item-badge" aria-hidden="true">
            {badge}
          </span>
        )}
      </button>
      {dialog &&
        (menu ? menu.dialogHost && createPortal(dialog, menu.dialogHost) : dialog)}
    </>
  );
}
