"use client";

import { useState } from "react";
import { appearanceLabel } from "@/i18n/appearance";
import { useAppTranslations } from "@/i18n/shared";
import type { Edition } from "@/lib/editions";
import { editionTimelineSchema, seasonNumber } from "@/lib/edition-timeline";
import { seasonAppearances } from "@/lib/preferences";
import controls from "./compact-controls.module.css";
import styles from "./tournament-editor.module.css";

function initial(edition: Edition) {
  return {
    start: edition.timeline?.start ?? "",
    end: edition.timeline?.end ?? "",
    appearance: edition.timeline?.appearance ?? "",
  };
}

export function useTimeline(
  edition: Edition,
  season: string | null,
  revision: number,
) {
  const key = JSON.stringify([edition.slug, revision, edition.timeline]);
  const [baseline, setBaseline] = useState(key);
  const [draft, setDraft] = useState(() => initial(edition));
  if (key !== baseline) {
    setBaseline(key);
    setDraft(initial(edition));
  }
  const { start, end, appearance } = draft;
  const custom = Boolean(start || end || appearance);
  const missingSeason = custom && seasonNumber(season) === null;
  const parsed = editionTimelineSchema
    .nullable()
    .safeParse(
      custom
        ? { start, end: end || null, appearance: appearance || null }
        : null,
    );
  const changed = JSON.stringify(initial(edition)) !== JSON.stringify(draft);
  return {
    draft,
    setDraft,
    missingSeason,
    valid: !missingSeason && parsed.success,
    fields: changed && parsed.success ? { timeline: parsed.data } : {},
  };
}

export function TimelineEditor({
  draft,
  setDraft,
  valid,
  missingSeason,
}: ReturnType<typeof useTimeline>) {
  const tr = useAppTranslations();
  return (
    <fieldset className={`settings-card form-stack ${controls.fields}`}>
      <legend>{tr("Player timeline")}</legend>
      <div className={styles.grid3}>
        <label className="field">
          <span>{tr("Start date (UTC)")}</span>
          <input
            type="date"
            value={draft.start}
            aria-invalid={(!draft.start && !valid) || undefined}
            onChange={(event) =>
              setDraft({ ...draft, start: event.target.value })
            }
          />
        </label>
        <label className="field">
          <span>{tr("End date (UTC, optional)")}</span>
          <input
            type="date"
            value={draft.end}
            min={draft.start || undefined}
            aria-invalid={
              Boolean(draft.end && draft.start && draft.end < draft.start) ||
              undefined
            }
            onChange={(event) =>
              setDraft({ ...draft, end: event.target.value })
            }
          />
        </label>
        <label className="field">
          <span>{tr("Timeline theme")}</span>
          <select
            value={draft.appearance}
            onChange={(event) =>
              setDraft({ ...draft, appearance: event.target.value })
            }
          >
            <option value="">{tr("Automatic")}</option>
            {seasonAppearances.map((item) => (
              <option key={item} value={item}>
                {appearanceLabel(item, tr)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="muted small">
        {tr(
          "Leave all fields blank to use the original timeline. A start date alone shows a single point.",
        )}
      </p>
      {!valid && (
        <p role="alert">
          {missingSeason
            ? tr("Enter a season number for the player timeline.")
            : tr(
                "Enter a start date and check that the end date is not earlier.",
              )}
        </p>
      )}
    </fieldset>
  );
}
