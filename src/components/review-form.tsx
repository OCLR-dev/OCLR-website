"use client";
import { ReadOnlyFields } from "./staff-read-only";
import { useAppTranslations } from "@/i18n/shared";

import { useState } from "react";
import { ConfirmMutation } from "./confirm-mutation";
import styles from "./registration-detail.module.css";
export function ReviewForm({
  id,
  updatedAt,
  status: currentStatus = "pending",
}: {
  id: string;
  updatedAt: string;
  status?: "pending" | "deferred";
}) {
  const tr = useAppTranslations();

  const [status, setStatus] = useState<
    "accepted" | "rejected" | "deferred" | "pending"
  >("accepted");
  const [reason, setReason] = useState("");
  const secondaryDecision =
    currentStatus === "pending" ? ("deferred" as const) : ("pending" as const);
  const secondaryLabel =
    currentStatus === "pending"
      ? tr("deferred")
      : tr("Return to pending review");
  const submitClass =
    status === "rejected"
      ? `${styles.actionBtn} ${styles.actionBtnFull} ${styles.actionBtnReject}`
      : status === "accepted"
        ? `${styles.actionBtn} ${styles.actionBtnFull} ${styles.actionBtnAccept}`
        : `primary ${styles.actionBtn} ${styles.actionBtnFull}`;
  return (
    <ReadOnlyFields>
      <section className={`panel form-stack ${styles.card} ${styles.reviewCard}`}>
        <div className={styles.decisionHead}>
          <h2>{tr("Review application")}</h2>
          <label className={styles.decisionSelectInline}>
            <span>{tr("Decision")}</span>
            <select
              aria-label={tr("Decision")}
              value={status}
              onChange={(event) =>
                setStatus(
                  event.target.value as
                    | "accepted"
                    | "rejected"
                    | "deferred"
                    | "pending",
                )
              }
            >
              <option value="accepted">{tr("Accept")}</option>
              <option value="rejected">{tr("Reject")}</option>
              <option value={secondaryDecision}>{secondaryLabel}</option>
            </select>
          </label>
        </div>
        <div className={styles.verdictSeg} role="group" aria-label={tr("Decision")}>
          <button
            type="button"
            className={styles.verdictBtn}
            aria-pressed={status === "accepted"}
            data-active={status === "accepted" ? "accepted" : undefined}
            onClick={() => setStatus("accepted")}
          >
            {tr("Accept")}
          </button>
          <button
            type="button"
            className={styles.verdictBtn}
            aria-pressed={status === secondaryDecision}
            data-active={
              status === secondaryDecision ? secondaryDecision : undefined
            }
            onClick={() => setStatus(secondaryDecision)}
          >
            {secondaryLabel}
          </button>
          <button
            type="button"
            className={styles.verdictBtn}
            aria-pressed={status === "rejected"}
            data-active={status === "rejected" ? "rejected" : undefined}
            onClick={() => setStatus("rejected")}
          >
            {tr("Reject")}
          </button>
        </div>
        <label className="field">
          <span>
            {tr("Explanation to player")}{" "}
            {status === "rejected" ? tr("(required)") : tr("(optional)")}
          </span>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={1000}
            rows={3}
          />
        </label>
        <p className="muted small" style={{ margin: 0 }}>
          {tr(
            "This explanation is visible to the player. Acceptance does not assign a team or captain role.",
          )}
        </p>
        <ConfirmMutation
          className={submitClass}
          destructive={status === "rejected"}
          label={tr("Review decision")}
          title={tr("{value0} this application?", {
            value0:
              status === "accepted"
                ? tr("Accept")
                : status === "rejected"
                  ? tr("Reject")
                  : secondaryLabel,
          })}
          description={tr(
            "The player will see this decision and your explanation. The action is recorded in the staff audit trail.",
          )}
          url={`/api/admin/registrations/${id}/review`}
          payload={{
            status,
            reason,
            expectedUpdatedAt: updatedAt,
            confirmed: true,
          }}
        />
      </section>
    </ReadOnlyFields>
  );
}
