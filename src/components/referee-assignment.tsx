"use client";
import { useStaffReadOnly } from "./staff-read-only";

import { useAppTranslations } from "@/i18n/shared";

import { useId, useRef, useState, type ReactNode } from "react";
import { usePendingRefresh } from "./use-pending-refresh";
import { LoadingRegion } from "./loading-region";
import { PendingButtonLabel } from "./pending-button-label";
import type { FixtureWorkspace } from "@/lib/fixture-reads";
import { formatDate } from "@/lib/editions";
export function RefereeAssignment({
  slug,
  fixture,
  data,
  triggerContent,
  triggerClassName,
  triggerTitle,
  triggerAriaLabel,
}: {
  slug: string;
  fixture: FixtureWorkspace["fixtures"][number];
  data: FixtureWorkspace;
  triggerContent?: ReactNode;
  triggerClassName?: string;
  triggerTitle?: string;
  triggerAriaLabel?: string;
}) {
  const readOnly = useStaffReadOnly() || !data.canManage;
  const tr = useAppTranslations();

  const id = useId(),
    dialog = useRef<HTMLDialogElement>(null),
    { refreshing, refresh } = usePendingRefresh();
  const [selected, setSelected] = useState(fixture.refereeIds);
  const [revision, setRevision] = useState(fixture.assignmentRevision);
  const [query, setQuery] = useState("");
  const [requestPending, setPending] = useState(false),
    [error, setError] = useState("");
  const pending = requestPending || refreshing;
  const [activeAction, setActiveAction] = useState<"save" | "reload">("save");
  function reset() {
    setSelected(fixture.refereeIds);
    setRevision(fixture.assignmentRevision);
    setError("");
  }
  async function reload() {
    if (pending) return;
    setActiveAction("reload");
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/admin/tournaments/${slug}/matches`, {
        cache: "no-store",
      });
      if (!response.ok)
        throw new Error(
          "Assignments could not be reloaded. Refresh the page to check your access.",
        );
      const workspace: {
        fixtures: Pick<
          FixtureWorkspace["fixtures"][number],
          "id" | "refereeIds" | "assignmentRevision"
        >[];
      } = await response.json();
      const current = workspace.fixtures.find((f) => f.id === fixture.id);
      if (!current) throw new Error("This fixture is no longer available.");
      setSelected(current.refereeIds);
      setRevision(current.assignmentRevision);
      refresh();
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Connection interrupted. Try reloading again.",
      );
    } finally {
      setPending(false);
    }
  }
  async function save() {
    if (readOnly || pending) return;
    setActiveAction("save");
    setPending(true);
    setError("");
    try {
      const response = await fetch(
        `/api/admin/tournaments/${slug}/matches/${fixture.id}/referees`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedAssignmentRevision: revision,
            refereeIds: selected,
          }),
        },
      );
      if (!response.ok) {
        const result = await response.json();
        setError(result.error ?? "Assignments could not be saved.");
        refresh();
        return;
      }
      dialog.current?.close();
      refresh();
    } catch {
      setError("Connection interrupted. Reload assignments before retrying.");
    } finally {
      setPending(false);
    }
  }
  const names = [
    ...data.eligibleReferees,
    ...fixture.referees.filter(
      (r) => !data.eligibleReferees.some((u) => u.osuId === r.osuId),
    ),
  ];
  const conflicts = fixture.scheduledAt
    ? data.fixtures.filter(
        (f) =>
          f.id !== fixture.id &&
          f.status !== "cancelled" &&
          f.scheduledAt?.getTime() === fixture.scheduledAt?.getTime() &&
          f.refereeIds.some((userId) => selected.includes(userId)),
      )
    : [];
  return (
    <>
      <button
        type="button"
        disabled={pending}
        aria-busy={pending}
        className={triggerClassName ?? "secondary"}
        aria-label={
          triggerContent ? (triggerAriaLabel ?? tr("Assign Referee")) : undefined
        }
        title={triggerTitle}
        onClick={() => {
          reset();
          setQuery("");
          dialog.current?.showModal();
        }}
      >
        {triggerContent ?? (
          <PendingButtonLabel pending={pending}>
            {tr("Assign Referee")}
          </PendingButtonLabel>
        )}
      </button>
      <dialog
        ref={dialog}
        className="oclr-dialog oclr-dialog--md"
        aria-labelledby={`${id}-title`}
        onCancel={(e) => {
          if (pending) e.preventDefault();
        }}
      >
        {(requestPending ||
          (refreshing && (activeAction === "reload" || !!error))) && (
          <LoadingRegion />
        )}
        <header className="oclr-dialog-header">
          <div className="oclr-dialog-title-stack">
            <div className="oclr-dialog-title-row">
              <h2 id={`${id}-title`}>
                {tr("Referees · ")}
                {fixture.label}
              </h2>
              <span className="oclr-dialog-pill">
                {selected.length} {tr(" selected")}
              </span>
            </div>
            <p>
              {fixture.scheduledAt
                ? tr(
                    formatDate(
                      fixture.scheduledAt,
                      fixture.timeZone,
                      tr.locale,
                    ),
                  )
                : tr("Match time TBA")}
            </p>
          </div>
          <button
            type="button"
            className="secondary oclr-dialog-close"
            aria-label={tr("Close")}
            disabled={pending}
            onClick={() => dialog.current?.close()}
          >
            {"×"}
          </button>
        </header>
        <div className="oclr-dialog-body">
          <p className="oclr-referee-meta">
            <span>
              <strong>{tr("Current:")}</strong>{" "}
              {fixture.referees.map((r) => r.username).join(", ") ||
                tr("Unassigned")}
            </span>
          </p>
          <div className="oclr-dialog-card">
            <label className="field">
              <span>{tr("Search referees")}</span>
              <input
                type="search"
                value={query}
                maxLength={100}
                onChange={(e) => setQuery(e.target.value)}
                disabled={pending}
              />
            </label>
            <ul
              className="referee-choices"
              tabIndex={0}
              aria-label={tr("Eligible referee choices")}
            >
              {names
                .filter(
                  (u) =>
                    u.username.toLowerCase().includes(query.toLowerCase()) ||
                    String(u.osuId).includes(query.trim()),
                )
                .map((u) => {
                  const eligible = data.eligibleReferees.some(
                    (p) => p.osuId === u.osuId,
                  );
                  return (
                    <li key={u.osuId}>
                      <label className="check-field oclr-referee-item">
                        <input
                          type="checkbox"
                          checked={selected.includes(u.osuId)}
                          disabled={
                            readOnly ||
                            pending ||
                            (!eligible && !selected.includes(u.osuId))
                          }
                          onChange={(e) =>
                            setSelected(
                              e.target.checked
                                ? [...selected, u.osuId]
                                : selected.filter((n) => n !== u.osuId),
                            )
                          }
                        />
                        <span>
                          {u.username}{" "}
                          <small className="muted">
                            {tr("osu! ID ")}
                            {u.osuId}
                            {!eligible && tr(" · Role no longer active")}
                          </small>
                        </span>
                      </label>
                    </li>
                  );
                })}
            </ul>
            {!names.length && (
              <p className="muted small">
                {tr(
                  "No eligible Referees. Grant an edition-scoped Referee role in Staff Management.",
                )}
              </p>
            )}
          </div>
          {conflicts.length > 0 && (
            <p className="notice small">
              {tr("Also assigned at this exact time:")}{" "}
              {conflicts.map((f) => f.label).join(", ")}
              {tr(". Match duration and availability have not been assumed.")}
            </p>
          )}
          {error && (
            <p className="notice error-text" role="alert">
              {tr(error)}
            </p>
          )}
        </div>
        <footer className="actions oclr-dialog-footer oclr-dialog-footer--split">
          <div className="oclr-dialog-footer-group">
            {(error || (pending && activeAction === "reload")) && (
              <button
                type="button"
                className="secondary"
                aria-busy={pending && activeAction === "reload"}
                disabled={pending}
                onClick={reload}
              >
                {tr("Reload assignments")}
              </button>
            )}
          </div>
          <div className="oclr-dialog-footer-group">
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
              disabled={readOnly || pending}
              aria-busy={pending && activeAction === "save"}
              onClick={save}
            >
              {tr("Save assignments")}
            </button>
          </div>
        </footer>
      </dialog>
    </>
  );
}
