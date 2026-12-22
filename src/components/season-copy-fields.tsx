"use client";
import { useAppTranslations } from "@/i18n/shared";
import type { CopyPreview, Section } from "@/lib/season-copy";
import controls from "./compact-controls.module.css";

export function CopyFields({
  preview,
  sections,
  onChange,
}: {
  preview: CopyPreview;
  sections: Section[];
  onChange: (next: Section[]) => void;
}) {
  const tr = useAppTranslations();
  const o = preview.options;
  const choices: [Section, string, string][] = [
    [
      "general",
      tr("Time zone and summary"),
      [o.general.timeZone, o.general.summary].filter(Boolean).join(" · "),
    ],
    [
      "rules",
      tr("Rules and eligibility"),
      [
        o.rules.rules?.version,
        ...(o.rules.rules?.sections.map((s) => s.heading) ?? []),
        o.rules.eligibility,
        ...Object.entries(o.rules.automaticEligibility ?? {})
          .filter(([, n]) => n != null)
          .map(([k, n]) => k + " " + n),
      ]
        .filter(Boolean)
        .join(" · "),
    ],
    [
      "questions",
      tr("Registration questions"),
      o.questions.questionTemplate.map((q) => q.label).join(" · "),
    ],
    [
      "roster",
      tr("Roster capacity and coaches"),
      [
        o.roster.rosterCapacity ?? "—",
        o.roster.coachesEnabled ? tr("Enabled") : tr("Disabled"),
      ].join(" · "),
    ],
    [
      "mods",
      tr("FM and EZ settings"),
      [
        o.mods.fmMode,
        o.mods.fmRestrictions,
        "EZ × " + (o.mods.ezScoreMultiplier ?? 1),
      ]
        .filter(Boolean)
        .join(" · "),
    ],
  ];
  return (
    <fieldset className={`settings-card form-stack ${controls.fields}`}>
      <legend>
        {tr("Copy preview")} · {preview.source} · v{preview.revision}
      </legend>
      <p className="small muted">
        {tr(
          "Only checked settings will be copied. Review season references and enter new dates before publishing.",
        )}
      </p>
      {choices.map(([key, label, description]) => (
        <label key={key} className="field">
          <span>
            <input
              type="checkbox"
              disabled={!description}
              checked={sections.includes(key)}
              onChange={(e) =>
                onChange(
                  e.target.checked
                    ? [...sections, key]
                    : sections.filter((k) => k !== key),
                )
              }
            />{" "}
            {label}
          </span>
          <small className="muted" style={{ overflowWrap: "anywhere" }}>
            {description || tr("Not configured")}
          </small>
        </label>
      ))}
      <p className="small muted">
        {tr(
          "Registration stays closed. People, permissions, credentials, assignments, maps and results are excluded.",
        )}
      </p>
    </fieldset>
  );
}
