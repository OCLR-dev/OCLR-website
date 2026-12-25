"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import {
  forceDeleteBlockerMessage,
  type FixtureForceDeletePreview,
} from "@/lib/fixture-force-delete-model";
import { useStaffReadOnly } from "./staff-read-only";

export function ForceFixtureDelete({
  slug,
  fixtureId,
  onDeleted,
  inline = false,
  onCancel,
}: {
  slug: string;
  fixtureId: string;
  onDeleted: () => void;
  inline?: boolean;
  onCancel?: () => void;
}) {
  const tr = useAppTranslations(),
    router = useRouter(),
    id = useId();
  const readOnly = useStaffReadOnly();
  const dialog = useRef<HTMLDialogElement>(null),
    generation = useRef(0);
  const [preview, setPreview] = useState<FixtureForceDeletePreview | null>(
    null,
  );
  const [loading, setLoading] = useState(inline && !readOnly),
    [busy, setBusy] = useState(false);
  const [label, setLabel] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [error, setError] = useState("");
  const endpoint = `/api/admin/tournaments/${slug}/matches`;
  useEffect(
    () => () => {
      generation.current++;
    },
    [],
  );
  useEffect(() => {
    if (readOnly) {
      if (inline) onCancel?.();
      else dialog.current?.close();
    }
  }, [inline, onCancel, readOnly]);
  async function load() {
    if (readOnly) return;
    const current = ++generation.current;
    setLoading(true);
    setError("");
    setPreview(null);
    setLabel("");
    setConfirmed(false);
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "preview_force_delete", fixtureId }),
      });
      const body = await response.json();
      if (!response.ok) {
        if (current === generation.current)
          setError(body.error ?? "The action could not be completed.");
        return;
      }
      if (current === generation.current) setPreview(body);
    } catch {
      if (current === generation.current)
        setError("The action could not be completed.");
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    if (!inline || readOnly) return;
    const current = ++generation.current;
    let active = true;
    void (async () => {
      try {
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "preview_force_delete", fixtureId }),
        });
        const body = await response.json();
        if (!active || current !== generation.current) return;
        if (!response.ok) {
          setError(body.error ?? "The action could not be completed.");
          return;
        }
        setPreview(body);
      } catch {
        if (active && current === generation.current)
          setError("The action could not be completed.");
      } finally {
        if (active && current === generation.current) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [inline, readOnly, endpoint, fixtureId]);
  function close() {
    if (busy) return;
    generation.current++;
    setLoading(false);
    if (inline) onCancel?.();
    else dialog.current?.close();
  }
  const canConfirm =
    !readOnly &&
    !busy &&
    !loading &&
    preview &&
    !preview.blocker &&
    confirmed &&
    label === preview.label;
  async function remove() {
    if (!canConfirm || !preview) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "force_delete",
          fixtureId,
          expectedVersion: preview.version,
          expectedAssignmentRevision: preview.assignmentRevision,
          expectedDeletionFingerprint: preview.fingerprint,
          confirmationLabel: label,
          testFixtureConfirmed: confirmed,
          confirmed: true,
        }),
      });
      if (!response.ok) {
        const body = await response.json();
        if (response.status === 409) {
          setPreview(null);
          setLabel("");
          setConfirmed(false);
        }
        setError(body.error ?? "The action could not be completed.");
        return;
      }
      if (!inline) dialog.current?.close();
      onDeleted();
      router.refresh();
    } catch {
      setError(
        tr(
          "Connection interrupted. Refresh to check the saved state before retrying.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }
  const content = (
    <>
      <div className="oclr-dialog-body">
        {inline && (
          <p id={`${id}-description`} className="small muted">
            {tr(
              "Remove this test fixture and its unapproved records. Approved results and bracket references remain protected. This cannot be undone from the interface; deletion evidence is retained in the audit log.",
            )}
          </p>
        )}
        {loading && (
          <div
            className="oclr-impact-skeleton"
            role="status"
            aria-label={tr("Loading deletion preview…")}
          >
            <span className="sr-only">{tr("Loading deletion preview…")}</span>
            <span className="oclr-skel oclr-skel-heading" aria-hidden="true" />
            <div className="oclr-impact-grid" aria-hidden="true">
              {[0, 1, 2, 3, 4, 5, 6].map((index) => (
                <div key={index}>
                  <span className="oclr-skel oclr-skel-label" />
                  <span className="oclr-skel oclr-skel-value" />
                </div>
              ))}
            </div>
          </div>
        )}
        {preview && (
          <>
            <h3>{preview.label}</h3>
            <dl className="oclr-impact-grid">
              {[
                [
                  tr("Referee session / events"),
                  `${preview.counts.refereeSessions} / ${preview.counts.refereeEvents}`,
                ],
                [
                  tr("MP imports / games"),
                  `${preview.counts.imports} / ${preview.counts.games}`,
                ],
                [
                  tr("Unapproved results / revisions"),
                  `${preview.counts.results} / ${preview.counts.resultRevisions}`,
                ],
                [
                  tr("Reconciliation records"),
                  preview.counts.reconciliations,
                ],
                [
                  tr("IRC bindings / commands"),
                  `${preview.counts.connections} / ${preview.counts.commands}`,
                ],
                [
                  tr("Referee / streaming / commentary assignments"),
                  `${preview.counts.referees} / ${preview.counts.streams} / ${preview.counts.commentators}`,
                ],
                [tr("Statistics drafts"), preview.counts.statistics],
              ].map(([itemLabel, value]) => (
                <div key={itemLabel}>
                  <dt>{itemLabel}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {preview.blocker ? (
              <p role="alert" className="notice error-text">
                {forceDeleteBlockerMessage(tr, preview.blocker)}
              </p>
            ) : (
              <fieldset
                disabled={busy || readOnly}
                className="form-stack staff-readonly-fields"
              >
                <p className="oclr-dialog-warning">
                  {tr(
                    "Website IRC bindings and pending commands will be removed. Commands already sent to IRC cannot be recalled.",
                  )}
                </p>
                <div className="oclr-dialog-card">
                  <label className="field">
                    <span>{tr("Type the fixture label to confirm")}</span>
                    <input
                      value={label}
                      maxLength={100}
                      autoComplete="off"
                      onChange={(event) => setLabel(event.target.value)}
                    />
                  </label>
                  <label className="check-field">
                    <input
                      type="checkbox"
                      checked={confirmed}
                      onChange={(event) => setConfirmed(event.target.checked)}
                    />
                    <span>
                      {tr(
                        "I confirm this is test data and agree to remove its unapproved records.",
                      )}
                    </span>
                  </label>
                </div>
              </fieldset>
            )}
          </>
        )}
        {error && (
          <p role="alert" className="notice error-text">
            {tr(error)}
          </p>
        )}
      </div>
      <footer className="actions oclr-dialog-footer oclr-dialog-footer--split">
        <button
          type="button"
          className="secondary"
          disabled={busy || loading || readOnly}
          onClick={() => void load()}
        >
          {tr("Reload deletion preview")}
        </button>
        <div className="oclr-dialog-footer-group">
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={close}
          >
            {inline ? tr("Back to editing") : tr("Cancel")}
          </button>
          <button
            type="button"
            className="destructive-action oclr-dialog-btn--danger"
            disabled={!canConfirm}
            onClick={() => void remove()}
          >
            {busy ? tr("Deleting…") : tr("Confirm force deletion")}
          </button>
        </div>
      </footer>
    </>
  );
  if (inline) return content;
  return (
    <>
      <button
        type="button"
        className="secondary destructive-action"
        disabled={readOnly || busy}
        onClick={() => {
          dialog.current?.showModal();
          void load();
        }}
      >
        {tr("Force delete test fixture")}
      </button>
      <dialog
        ref={dialog}
        className="oclr-dialog oclr-dialog--md oclr-dialog--danger"
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-description`}
        onCancel={(event) => {
          if (busy) event.preventDefault();
          else {
            generation.current++;
            setLoading(false);
          }
        }}
      >
        <header className="oclr-dialog-header">
          <div className="oclr-dialog-title-wrap">
            <span className="oclr-dialog-icon" aria-hidden="true">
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
            </span>
            <div className="oclr-dialog-title-stack">
              <h2 id={`${id}-title`}>{tr("Force delete test fixture")}</h2>
              <p id={`${id}-description`}>
                {tr(
                  "Remove this test fixture and its unapproved records. Approved results and bracket references remain protected. This cannot be undone from the interface; deletion evidence is retained in the audit log.",
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="secondary oclr-dialog-close"
            aria-label={tr("Close")}
            disabled={busy}
            onClick={close}
          >
            {"×"}
          </button>
        </header>
        {content}
      </dialog>
    </>
  );
}
