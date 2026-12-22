"use client";
import { useState } from "react";
import { useAppTranslations } from "@/i18n/shared";
import { refereeMessage } from "@/i18n/referee";
import { slotLabel } from "@/lib/mappool-model";
import {
  compatibleBinding,
  rebindRefereePolicy,
  type BoundRefereeDraft,
} from "@/lib/referee-binding";
import type { RefereeMap, RefereePolicy } from "@/lib/referee-model";
import controls from "./compact-controls.module.css";
import styles from "./referee-policy-editor.module.css";

export function RefereeBindingForm({
  draft,
  maps,
  busy,
  onSave,
}: {
  draft: BoundRefereeDraft;
  maps: (RefereeMap & { poolName?: string })[];
  busy: boolean;
  onSave: (policy: RefereePolicy) => Promise<void>;
}) {
  const tr = useAppTranslations();
  const [selections, setSelections] = useState(() =>
    draft.bindings.map(() => ""),
  );
  const policy = rebindRefereePolicy(draft, maps, selections);
  const { steps, commands } = draft.policy;
  return (
    <form
      className={styles.sectionCard}
      onSubmit={(event) => {
        event.preventDefault();
        if (policy && !busy) void onSave(policy);
      }}
    >
      <h3 className={styles.sectionTitle}>
        {tr("Confirm copied Ban / Pick slots")}
      </h3>
      <p className={styles.sectionHint}>
        {tr(
          "This draft is inactive. Choose a new slot for each restriction before applying it.",
        )}
      </p>
      <p className={styles.sectionHint}>
        {steps
          .map((s) =>
            [
              s.kind === "tb" ? "TB" : null,
              refereeMessage(tr, s.actor),
              s.categories.join("/"),
            ]
              .filter(Boolean)
              .join(" "),
          )
          .join(" → ")}
      </p>
      {commands && (
        <p className={styles.sectionHint}>
          {tr("Ban timer seconds")} {commands.banSeconds ?? "—"} ·{" "}
          {tr("Pick timer seconds")} {commands.pickSeconds ?? "—"} ·{" "}
          {tr("Preparation timer seconds")} {commands.prepareSeconds ?? "—"}
        </p>
      )}
      {draft.bindings.map((binding, index) => {
        const candidates = maps.filter((map) =>
          compatibleBinding(steps[binding.step], map.category),
        );
        return (
          <label key={index} className="field">
            <span>
              {tr("Step {number} action", { number: binding.step + 1 })} ·{" "}
              {binding.category && binding.position
                ? [
                    binding.pool,
                    slotLabel(binding.category, binding.position),
                  ].join(" · ")
                : tr("Previous slot unavailable")}
            </span>
            <select
              required
              disabled={busy || !candidates.length}
              value={selections[index]}
              onChange={(e) => {
                const next = selections.slice();
                next[index] = e.target.value;
                setSelections(next);
              }}
            >
              <option value="">
                {candidates.length
                  ? tr("Choose a new map slot")
                  : tr("Add a compatible map to this round first.")}
              </option>
              {candidates.map((map) => (
                <option
                  key={map.id}
                  value={map.id}
                  disabled={selections.some(
                    (id, i) =>
                      i !== index &&
                      id === map.id &&
                      draft.bindings[i].step === binding.step,
                  )}
                >
                  {[
                    map.poolName,
                    slotLabel(map.category, map.position),
                    map.beatmapId,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </option>
              ))}
            </select>
          </label>
        );
      })}
      <div>
        <button
          className={controls.primary}
          disabled={busy || !policy}
          type="submit"
        >
          {tr("Confirm slots and apply policy")}
        </button>
      </div>
    </form>
  );
}
