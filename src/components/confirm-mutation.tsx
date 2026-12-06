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
  refreshAfterRequest = true,
  requireConfirmation = true,
  canConfirm = true,
  confirmLabel,
  destructive,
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
  refreshAfterRequest?: boolean;
  requireConfirmation?: boolean;
  canConfirm?: boolean;
  confirmLabel?: string;
  destructive?: boolean;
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
  const isDestructive =
    destructive ??
    (/\b(destructive-action|role-revoke)\b/.test(className) ||
      /(?:^|_)(delete|remove|revoke|purge|reset|withdraw|clear|discard)(?:$|_)/i.test(
        String(payload.action ?? ""),
      ));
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
        if (refreshAfterRequest) refresh();
        return;
      }
      await onSuccess?.();
      dialog.current?.close();
      if (refreshAfterRequest) refresh();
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
          data-tone={isDestructive ? "danger" : "neutral"}
          aria-labelledby={`${id}-title`}
          aria-describedby={description ? `${id}-description` : undefined}
          onCancel={(event) => {
            if (pending) event.preventDefault();
          }}
        >
          {(requestPending || (refreshing && !!error)) && <LoadingRegion />}
          <header className={styles.heading}>
            <div className={styles.titleWrap}>
              <span className={styles.iconBadge} aria-hidden="true">
                {isDestructive ? (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
                    <line x1="12" y1="9" x2="12" y2="13" />
                    <line x1="12" y1="17" x2="12.01" y2="17" />
                  </svg>
                ) : (
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <circle cx="12" cy="12" r="9" />
                    <path d="m9 12 2 2 4-4" />
                  </svg>
                )}
              </span>
              <div className={styles.titleStack}>
                <h2 id={`${id}-title`}>{tr(title)}</h2>
                {description && (
                  <p id={`${id}-description`} className="muted">
                    {tr(description)}
                  </p>
                )}
              </div>
            </div>
            <button
              type="button"
              className={`secondary ${styles.closeBtn}`}
              aria-label={tr("Close")}
              disabled={pending}
              onClick={() => dialog.current?.close()}
            >
              {"×"}
            </button>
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
              className={isDestructive ? styles.dangerConfirm : undefined}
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
