"use client";

import { useAppTranslations } from "@/i18n/shared";
import type { MappoolSuggesterEditorData } from "@/lib/mappool-suggesters";
import { useId, useRef, useState } from "react";
import { ConfirmMutation } from "./confirm-mutation";
import { MappoolActionIcon } from "./mappool-action-icon";

export function MappoolSuggester({
  url,
  poolId,
  version,
  entryId,
  disabled,
  mappoolers,
  candidates,
  saved,
}: {
  url: string;
  poolId: string;
  version: number;
  entryId: string;
  disabled: boolean;
  mappoolers: MappoolSuggesterEditorData["mappoolers"];
  candidates: MappoolSuggesterEditorData["candidates"];
  saved?: MappoolSuggesterEditorData["saved"][number];
}) {
  const tr = useAppTranslations();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const isSavedManual = Boolean(
    saved && saved.osuId === null && !saved.candidateId,
  );
  const savedMode = isSavedManual ? "manual" : "list";
  const savedValue = saved?.candidateId
    ? `workbench:${saved.candidateId}`
    : saved && saved.osuId !== null
      ? `mappooler:${saved.osuId}`
      : "";
  const savedManualName = isSavedManual ? (saved?.username ?? "") : "";
  const [mode, setMode] = useState<"list" | "manual">(savedMode);
  const [selection, setSelection] = useState(savedValue);
  const [manualName, setManualName] = useState(savedManualName);
  const [source, value] = selection.split(":");
  const trimmedManual = manualName.trim();
  const selectedSuggester =
    mode === "manual"
      ? trimmedManual
        ? { source: "manual" as const, username: trimmedManual }
        : null
      : source === "workbench"
        ? { source: "workbench" as const, candidateId: value }
        : source === "mappooler"
          ? { source: "mappooler" as const, osuId: Number(value) }
          : null;
  const isUnchanged = (() => {
    if (!saved && !selectedSuggester) return true;
    if (!saved || !selectedSuggester) return false;
    if (selectedSuggester.source === "manual") {
      return (
        saved.osuId === null &&
        !saved.candidateId &&
        saved.username === selectedSuggester.username
      );
    }
    if (selectedSuggester.source === "mappooler") {
      return !saved.candidateId && saved.osuId === selectedSuggester.osuId;
    }
    return saved.candidateId === selectedSuggester.candidateId;
  })();
  const savedOptionMissing =
    saved &&
    !isSavedManual &&
    (saved.candidateId
      ? !candidates.some(({ candidateId }) => candidateId === saved.candidateId)
      : !mappoolers.some(({ osuId }) => osuId === saved.osuId));
  const title = saved ? tr("Edit suggester") : tr("Add suggester");
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className="secondary mappool-labeled-action"
        disabled={disabled}
        aria-haspopup="dialog"
        onClick={() => {
          setMode(savedMode);
          setSelection(savedValue);
          setManualName(savedManualName);
          dialog.current?.showModal();
        }}
      >
        <MappoolActionIcon kind={saved ? "edit" : "suggester"} />
        <span>{title}</span>
      </button>
      <dialog
        ref={dialog}
        className="mappool-suggester-dialog oclr-dialog oclr-dialog--sm"
        aria-labelledby={id}
        onClose={() => trigger.current?.focus()}
      >
        <header className="oclr-dialog-header">
          <div className="oclr-dialog-title-stack">
            <h3 id={id}>{title}</h3>
          </div>
          <button
            type="button"
            className="secondary oclr-dialog-close"
            aria-label={tr("Close")}
            onClick={() => dialog.current?.close()}
          >
            {"×"}
          </button>
        </header>
        <div className="oclr-dialog-body">
          <div className="oclr-dialog-card mappool-suggester-card">
            <div
              className="mappool-suggester-mode"
              role="group"
              aria-label={tr("Suggester input mode")}
            >
              <button
                type="button"
                className="secondary"
                aria-pressed={mode === "list"}
                onClick={() => setMode("list")}
              >
                {tr("Choose from list")}
              </button>
              <button
                type="button"
                className="secondary"
                aria-pressed={mode === "manual"}
                onClick={() => setMode("manual")}
              >
                {tr("Enter manually")}
              </button>
            </div>
            {mode === "list" ? (
              <label className="field">
                <span>{tr("Suggester")}</span>
                <select
                  value={selection}
                  onChange={(event) => setSelection(event.target.value)}
                >
                  <option value="">{tr("Unassigned")}</option>
                  {savedOptionMissing && (
                    <option value={savedValue}>{saved.username}</option>
                  )}
                  {mappoolers.length > 0 && (
                    <optgroup label={tr("Mappoolers")}>
                      {mappoolers.map(({ osuId, username }) => (
                        <option key={osuId} value={`mappooler:${osuId}`}>
                          {username}
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {candidates.length > 0 && (
                    <optgroup label={tr("Inherit from selection workbench")}>
                      {candidates.map(({ candidateId, username, category }) => (
                        <option
                          key={candidateId}
                          value={`workbench:${candidateId}`}
                        >
                          {username}
                          {" · "}
                          {category === "unassigned"
                            ? tr("Unassigned")
                            : category}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </label>
            ) : (
              <label className="field">
                <span>{tr("Suggester name")}</span>
                <input
                  type="text"
                  maxLength={80}
                  value={manualName}
                  placeholder={tr("Enter suggester name")}
                  onChange={(event) => setManualName(event.target.value)}
                />
                <span className="small muted">
                  {tr("Up to 80 characters. Leave blank and save to clear.")}
                </span>
              </label>
            )}
          </div>
        </div>
        <footer className="actions oclr-dialog-footer mappool-suggester-footer">
          {saved && (
            <ConfirmMutation
              label={tr("Clear suggester")}
              className="secondary destructive-action mappool-suggester-clear"
              title={tr("Clear suggester")}
              url={url}
              payload={{
                action: "entry_suggester_set",
                confirmed: true,
                poolId,
                expectedVersion: version,
                entryId,
                suggester: null,
              }}
              requireConfirmation={false}
              loadingFeedback="button"
              disabled={disabled}
              onSuccess={() => dialog.current?.close()}
            />
          )}
          <div className="mappool-suggester-footer-actions">
            <button
              type="button"
              className="secondary"
              onClick={() => dialog.current?.close()}
            >
              {tr("Cancel")}
            </button>
            <ConfirmMutation
              label={tr("Save suggester")}
              className=""
              title={title}
              url={url}
              payload={{
                action: "entry_suggester_set",
                confirmed: true,
                poolId,
                expectedVersion: version,
                entryId,
                suggester: selectedSuggester,
              }}
              requireConfirmation={false}
              loadingFeedback="button"
              disabled={disabled || isUnchanged}
              onSuccess={() => dialog.current?.close()}
            />
          </div>
        </footer>
      </dialog>
    </>
  );
}
