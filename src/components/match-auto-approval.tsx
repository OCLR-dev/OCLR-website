"use client";

import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import controls from "./compact-controls.module.css";
import confirmStyles from "./confirm-mutation.module.css";
import { ConfirmMutation } from "./confirm-mutation";

export function MatchAutoApproval({
  slug,
  fixture,
  resultVersion,
  match,
  onSuccess,
}: {
  slug: string;
  fixture: {
    id: string;
    label: string;
    version: number;
    publishedAt: Date | null;
  };
  resultVersion: number;
  match?: string;
  onSuccess?: () => void;
}) {
  const tr = useAppTranslations();
  const [input, setInput] = useState("");
  const [requestKey, setKey] = useState(() => crypto.randomUUID());
  const target = (match ?? input).trim();
  return (
    <ConfirmMutation
      className={controls.secondary}
      label={tr("Auto-review")}
      title={tr("Auto-review · {fixture}", { fixture: fixture.label })}
      description={
        fixture.publishedAt
          ? tr(
              "If the official MP scores match the referee record and every game passes the rules, the system locks the mappool and publishes the result immediately. This can update standings and later matchups.",
            )
          : tr(
              "Check the official MP scores against the referee record. If every game matches and passes the rules, approve the result and lock the mappool. Publication is separate.",
            )
      }
      confirmLabel={
        fixture.publishedAt ? tr("Check and publish") : tr("Check and approve")
      }
      loadingFeedback="button"
      url={`/api/admin/tournaments/${slug}/matches/${fixture.id}/results`}
      payload={{
        action: "auto_approve",
        requestKey,
        expectedVersion: resultVersion,
        expectedFixtureVersion: fixture.version,
        confirmed: true,
        progressionAcknowledged: true,
        ...(target && { match: target }),
      }}
      onSuccess={() => {
        setKey(crypto.randomUUID());
        onSuccess?.();
      }}
    >
      {match === undefined ? (
        <label className="field">
          <span>{tr("osu! MP link or match ID")}</span>
          <input
            type="text"
            inputMode="url"
            maxLength={250}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
              setKey(crypto.randomUUID());
            }}
          />
          <span className="small muted">
            {tr(
              "Leave blank to use the saved referee room or the latest MP import.",
            )}
          </span>
        </label>
      ) : (
        <p className={confirmStyles.targetChip}>{target}</p>
      )}
    </ConfirmMutation>
  );
}
