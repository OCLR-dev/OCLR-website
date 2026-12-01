"use client";

import { useStaffReadOnly } from "./staff-read-only";
import { useAppTranslations } from "@/i18n/shared";

import { useEffect, useId, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { usePendingRefresh } from "./use-pending-refresh";
import { LoadingRegion } from "./loading-region";
import { Spinner } from "./spinner";
import { PublicationSwitch } from "./publication-switch";
import { PendingButtonLabel } from "./pending-button-label";
import { jsonMutationRequest } from "./json-mutation-request";
import styles from "./confirm-mutation.module.css";
export function ConfirmMutation({
  label,
  className = "secondary",
  title,
  description,
  url,
  payload,
  compressJson,
  onOpen,
  onSuccess,
  onError,
  requireConfirmation = true,
  canConfirm = true,
  confirmLabel,
  disabled = false,
  loadingFeedback = "region",
  icon,
  errorTarget,
  children,
  switchChecked,
}: {
  label: string;
  className?: string;
  title: string;
  description?: string;
  url: string;
  payload: Record<string, unknown>;
  compressJson?: boolean;
  onOpen?: () => void;
  onSuccess?: () => void | Promise<void>;
  onError?: (message: string) => void;
  requireConfirmation?: boolean;
  canConfirm?: boolean;
  confirmLabel?: string;
  disabled?: boolean;
  loadingFeedback?: "region" | "button";
  icon?: ReactNode;
  errorTarget?: HTMLElement | null;
  children?: ReactNode;
  switchChecked?: boolean;
}) {
  const readOnly = useStaffReadOnly();
  const tr = useAppTranslations();

  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const { refreshing, refresh } = usePendingRefresh();
  const [requestPending, setPending] = useState(false);
  const [error, setError] = useState("");
  const pending = requestPending || refreshing;
  const inlineLoading =
    loadingFeedback === "button" || (!!icon && !requireConfirmation);
  useEffect(() => {
    if (readOnly || disabled) dialog.current?.close();
  }, [readOnly, disabled]);
  async function confirm() {
    if (readOnly || disabled || pending || !canConfirm) return;
    setPending(true);
    setError("");
    try {
      const response = await jsonMutationRequest(url, payload, compressJson);
      if (!response.ok) {
        const result = await response.json();
        const message = result.error ?? "The action could not be completed.";
        setError(message);
        onError?.(message);
        refresh();
        return;
      }
      await onSuccess?.();
      dialog.current?.close();
      refresh();
    } catch {
      const message =
        "Connection interrupted. Refresh to check the saved state before retrying.";
      setError(message);
      onError?.(message);
    } finally {
      setPending(false);
    }
  }
  const feedback =
    !requireConfirmation && error ? (
      <p role="alert" className="notice error-text">
        {tr(error)}
      </p>
    ) : null;
  const triggerDisabled =
    readOnly || disabled || pending || (!requireConfirmation && !canConfirm);
  function activate() {
    setError("");
    if (requireConfirmation) {
      onOpen?.();
      dialog.current?.showModal();
    } else {
      void confirm();
    }
  }
  return (
    <>
      {pending &&
        !inlineLoading &&
        (!requireConfirmation || (refreshing && !error)) && <LoadingRegion />}
      {switchChecked !== undefined ? (
        <PublicationSwitch
          label={tr(label)}
          checked={switchChecked}
          disabled={triggerDisabled}
          pending={pending}
          onChange={activate}
        />
      ) : (
        <button
          type="button"
          aria-busy={pending}
          aria-label={icon ? tr(label) : undefined}
          title={icon ? tr(label) : undefined}
          className={className}
          disabled={triggerDisabled}
          onClick={activate}
        >
          {pending && inlineLoading ? (
            icon ? (
              <Spinner compact />
            ) : (
              <PendingButtonLabel pending>{tr(label)}</PendingButtonLabel>
            )
          ) : (
            (icon ?? tr(label))
          )}
        </button>
      )}
      {feedback &&
        (errorTarget ? createPortal(feedback, errorTarget) : feedback)}
      {requireConfirmation && (
        <dialog
          ref={dialog}
          className={styles.dialog}
          aria-labelledby={`${id}-title`}
          aria-describedby={description ? `${id}-description` : undefined}
          onCancel={(event) => {
            if (pending) event.preventDefault();
          }}
        >
          {(requestPending || (refreshing && !!error)) && <LoadingRegion />}
          <header className={styles.heading}>
            <h2 id={`${id}-title`}>{tr(title)}</h2>
            {description && (
              <p id={`${id}-description`} className="muted">
                {tr(description)}
              </p>
            )}
          </header>
          {(children || error) && (
            <div className={styles.content}>
              {children}
              {error && (
                <p role="alert" className="notice error-text">
                  {tr(error)}
                </p>
              )}
            </div>
          )}
          <footer className={`actions ${styles.footer}`}>
            <button
              type="button"
              className="secondary"
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              {tr("Cancel")}
            </button>
            <button
              type="button"
              aria-busy={pending}
              disabled={readOnly || disabled || pending || !canConfirm}
              onClick={confirm}
            >
              {confirmLabel ?? tr("Confirm")}
            </button>
          </footer>
        </dialog>
      )}
    </>
  );
}
