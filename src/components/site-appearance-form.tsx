"use client";

import { ReadOnlyFields } from "./staff-read-only";
import { PublicationSwitch } from "./publication-switch";
import { appearanceLabel } from "@/i18n/appearance";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAppTranslations } from "@/i18n/shared";
import type { SiteAppearanceInput } from "@/lib/admin-operations-write-contracts";
import {
  publicAppearances,
  readSiteAppearance,
  type Appearance,
  type PublicAppearance,
} from "@/lib/preferences";

export function SiteAppearanceForm({
  initialAppearance,
  initialDominanceEnabled,
  revision,
}: {
  initialAppearance: Appearance;
  initialDominanceEnabled: boolean;
  revision: number;
}) {
  const tr = useAppTranslations();
  const router = useRouter();
  const [appearance, setAppearance] = useState(
    readSiteAppearance(initialAppearance),
  );
  const [dominanceEnabled, setDominanceEnabled] = useState(
    initialDominanceEnabled,
  );
  const [saved, setSaved] = useState({
    appearance: initialAppearance,
    dominanceEnabled: initialDominanceEnabled,
    revision,
  });
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  async function save(
    event: FormEvent,
    changes:
      { defaultAppearance: PublicAppearance } | { dominanceEnabled: boolean },
  ) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setFeedback("");
    setError("");
    try {
      const response = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...changes,
          expectedRevision: saved.revision,
        } satisfies SiteAppearanceInput),
      });
      const body = await response.json();
      if (!response.ok) {
        setError(tr(body.error));
        return;
      }
      setSaved({
        appearance: body.defaultAppearance,
        dominanceEnabled: body.dominanceEnabled,
        revision: body.revision,
      });
      setFeedback(
        "dominanceEnabled" in changes
          ? tr("Dominance setting saved.")
          : tr("Website appearance saved."),
      );
      router.refresh();
    } catch {
      setError(tr("This request could not be completed. Please try again."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <ReadOnlyFields>
      <div className="form-stack" aria-busy={busy}>
        <form
          onSubmit={(event) =>
            void save(event, { defaultAppearance: appearance })
          }
        >
          <fieldset className="settings-card form-stack" disabled={busy}>
            <legend>{tr("Default website appearance")}</legend>
            <label className="field">
              <span>{tr("Design")}</span>
              <select
                aria-label={tr("Design")}
                value={appearance}
                onChange={(event) =>
                  setAppearance(event.target.value as PublicAppearance)
                }
              >
                {publicAppearances.map((value) => (
                  <option key={value} value={value}>
                    {appearanceLabel(value, tr)}
                  </option>
                ))}
              </select>
            </label>
            <div className="actions">
              <button
                type="submit"
                disabled={busy || appearance === saved.appearance}
              >
                {busy ? tr("Saving…") : tr("Save")}
              </button>
            </div>
          </fieldset>
        </form>
        <form onSubmit={(event) => void save(event, { dominanceEnabled })}>
          <fieldset className="settings-card form-stack" disabled={busy}>
            <legend>{tr("Dominance graph")}</legend>
            <div className="actions">
              <PublicationSwitch
                label={tr("Enable the public Dominance graph")}
                checked={dominanceEnabled}
                onChange={setDominanceEnabled}
              />
              <button
                type="submit"
                disabled={busy || dominanceEnabled === saved.dominanceEnabled}
              >
                {busy ? tr("Saving…") : tr("Save Dominance setting")}
              </button>
            </div>
          </fieldset>
        </form>
        {feedback && (
          <p role="status" className="notice">
            {feedback}
          </p>
        )}
        {error && (
          <div role="alert" className="notice error-text">
            <p>{error}</p>
            <button
              type="button"
              className="secondary"
              onClick={() => window.location.reload()}
            >
              {tr("Refresh")}
            </button>
          </div>
        )}
      </div>
    </ReadOnlyFields>
  );
}
