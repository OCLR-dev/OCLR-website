"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { MappoolActionIcon } from "./mappool-action-icon";
import { SignedMessageBoard } from "./player-message-board";

export type MappoolReviewViewer = { id?: number };

export function MappoolReviewButton({
  endpoint,
  slot,
  title,
  difficulty,
  viewer,
}: {
  endpoint: string;
  slot: string;
  title: string;
  difficulty: string;
  viewer: MappoolReviewViewer;
}) {
  const tr = useAppTranslations();
  const id = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open && dialog.current && !dialog.current.open)
      dialog.current.showModal();
  }, [open]);

  return (
    <>
      <button
        ref={trigger}
        className="secondary mappool-icon-action"
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        aria-label={tr("Review map {value0}", { value0: slot })}
        title={tr("Map reviews")}
        onClick={() => setOpen(true)}
      >
        <MappoolActionIcon kind="review" />
      </button>
      {open && (
        <dialog
          ref={dialog}
          id={id}
          className="map-review-dialog"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-map`}
          onCancel={(event) => event.stopPropagation()}
          onClose={() => {
            setOpen(false);
            trigger.current?.focus();
          }}
        >
          <header>
            <div>
              <h2 id={`${id}-title`}>
                {tr("Review map {value0}", { value0: slot })}
              </h2>
              <p id={`${id}-map`} className="muted">
                {title} · {difficulty}
              </p>
            </div>
            <button
              className="secondary"
              type="button"
              onClick={() => dialog.current?.close()}
            >
              {tr("Close")}
            </button>
          </header>
          <SignedMessageBoard
            endpoint={endpoint}
            name={title}
            signedIn={viewer.id !== undefined}
            viewerId={viewer.id}
            showAll
            review
          />
        </dialog>
      )}
    </>
  );
}
