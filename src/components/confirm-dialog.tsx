"use client";

import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import { useAppTranslations } from "@/i18n/shared";

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  destructive = false,
  pending = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const tr = useAppTranslations();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open || typeof document === "undefined") return null;

  return createPortal(
    <dialog
      ref={dialogRef}
      className={`oclr-dialog oclr-dialog--sm${destructive ? " oclr-dialog--danger" : ""}`}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(event) => {
        event.preventDefault();
        if (!pending) onCancel();
      }}
    >
      <header className="oclr-dialog-header">
        <div className="oclr-dialog-heading">
          <h2 id={titleId}>{title}</h2>
        </div>
      </header>
      <div className="oclr-dialog-body">
        <p id={descId}>{description}</p>
      </div>
      <footer className="oclr-dialog-footer">
        <button
          type="button"
          className="secondary oclr-dialog-btn--secondary"
          disabled={pending}
          onClick={onCancel}
        >
          {tr("Cancel")}
        </button>
        <button
          type="button"
          className={
            destructive ? "oclr-dialog-btn--danger" : "oclr-dialog-btn--primary"
          }
          disabled={pending}
          onClick={onConfirm}
        >
          {confirmLabel ?? tr("Confirm")}
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}
