"use client";

import { useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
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
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const available = Boolean(
    assetsUrl && (beatmapMd5 || (autoPreview && beatmapMd5 === null)),
  );
  const label = autoPreview ? tr("Auto preview") : tr("Open replay player");
  return (
    <>
      <button
        ref={trigger}
        className="button secondary mappool-icon-action mappool-replay-action"
        type="button"
        disabled={!available}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={`${label} · ${slot}`}
        title={available ? label : tr("No replays attached.")}
        onClick={() => available && setOpen(true)}
      >
        <MappoolActionIcon kind="play" />
      </button>
      {open && assetsUrl && beatmapMd5 !== undefined && (
        <MappoolReplayDialog
          id={id}
          slot={slot}
          map={formatReplayMapLabel(title, difficulty)}
          autoPreview={autoPreview}
          replayer={autoPreview ? undefined : playerName}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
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
      )}
    </>
  );
}
