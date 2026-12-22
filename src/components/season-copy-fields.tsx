"use client";
import { useAppTranslations } from "@/i18n/shared";
import type { CopyPreview, Section } from "@/lib/season-copy";
import { copyWarnings } from "@/lib/season-copy-warnings";
import controls from "./compact-controls.module.css";

export function initialCopySections(source?: string): Section[] {
  return source ? ["community", "streamerRooms"] : [];
}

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
  const warnings = copyWarnings(preview, sections, tr);
  const {
    draftPreset,
    awards,
    rounds,
    groups,
    keyRules,
    discordLocale,
    pickem,
  } = preview.advanced;
  const { settings } = o;
  const flag = (value: boolean) => (value ? tr("Enabled") : tr("Disabled"));
  const choices: [Section, string, string][] = [
    [
      "general",
      tr("Time zone and summary"),
      [o.general.timeZone, o.general.summary].filter(Boolean).join(" · "),
    ],
    [
      "community",
      tr("Community invitations"),
      [
        tr("QQ group") +
          " " +
          (o.community.qq
            ? o.community.qq.id + " · " + o.community.qq.href
            : tr("Disabled")),
        "Discord " + (o.community.discord ?? tr("Disabled")),
      ].join(" · "),
    ],
    [
      "streamerRooms",
      tr("Stream room links"),
      o.streamerRooms.map((r) => r.osuId + " · " + r.url).join(" · ") ||
        tr("No stream rooms"),
    ],
    [
      "discordLocale",
      tr("Discord notification language"),
      discordLocale
        ? discordLocale + " · " + tr("Notifications stay disabled")
        : "",
    ],
    [
      "pickem",
      tr("Match prediction preference"),
      flag(pickem) + " · " + tr("Confirm separately after publishing."),
    ],
    [
      "schedule",
      tr("Milestones without dates"),
      o.schedule.map((m) => m.label).join(" · "),
    ],
    [
      "rules",
      tr("Rules and eligibility"),
      [
        o.rules.rules?.version,
        ...(o.rules.rules?.sections.map((s) => s.heading) ?? []),
        o.rules.eligibility,
        o.rules.rankGraceRange &&
          `${tr("Rank grace range (manual review)")} #${o.rules.rankGraceRange.minRank}–#${o.rules.rankGraceRange.maxRank}`,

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
      o.questions.questionTemplate
        .map((q) =>
          o.questions.introductionTemplateId === q.id
            ? q.label +
              " · " +
              tr("Confirm public use before enabling registration.")
            : q.label,
        )
        .join(" · "),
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
    [
      "playoffs",
      tr("Playoffs and schedule"),
      settings.playoffs === "standard"
        ? tr("Standard")
        : `${settings.playoffs} · ${settings.playoffWeeks} ${tr("weeks")}`,
    ],
    ["groups", tr("Groups without teams"), groups.join(" · ")],
    [
      "rounds",
      tr("Rounds, scoring and standings"),
      rounds
        .map((r) =>
          [
            r.name,
            r.scoring?.series.type === "first_to"
              ? "BO" + (r.scoring.series.wins * 2 - 1)
              : r.scoring?.series.count,
            r.standings?.tiebreakers.join(" → "),
          ]
            .filter(Boolean)
            .join(" "),
        )
        .join(" · "),
    ],
    [
      "pools",
      tr("Empty mappools and slot counts"),
      rounds
        .flatMap((r) =>
          r.pools.map((p) =>
            [
              r.name,
              p.name,
              p.referenceSr != null ? p.referenceSr + "★" : "",
              Object.entries(p.plannedSlotCounts)
                .map(([category, n]) => category + " × " + n)
                .join(", "),
            ]
              .filter(Boolean)
              .join(" · "),
          ),
        )
        .join(" / "),
    ],
    [
      "keyRules",
      tr("Referee reminders and organizer template"),
      [
        ...(keyRules ?? []).map((rule) => rule.title),
        ...rounds
          .filter((r) => r.reminders?.length)
          .map((r) => r.name + " × " + r.reminders!.length),
        ...(!sections.includes("rounds") &&
        rounds.some((r) => r.reminders?.length)
          ? [tr("Select rounds to include their reminders.")]
          : []),
      ].join(" · "),
    ],
    [
      "referee",
      tr("Referee template"),
      [
        settings.referee,
        sections.includes("rounds")
          ? tr("Include compatible round policies")
          : tr("Select rounds to include saved policies"),
      ].join(" · "),
    ],
    ["ex", tr("EX lineup checks"), flag(settings.exTiers)],
    [
      "draft",
      tr("Draft order and rounds"),
      draftPreset?.mode === "custom"
        ? [
            tr("Custom"),
            tr("{count} captain teams", { count: draftPreset.teamCount }),
            draftPreset.positions.join(" → "),
            tr(
              "Confirm the order against the new captain positions before saving.",
            ),
          ].join(" · ")
        : draftPreset
          ? `${draftPreset.mode === "snake" ? tr("Snake") : tr("Repeat forward")} × ${draftPreset.rounds}`
          : "",
    ],
    [
      "awards",
      tr("Weekly awards"),
      [
        awards.policy,
        "MVP " + awards.thresholds.mvp,
        "MIP " + awards.thresholds.mip,
        tr("Rookie") +
          " " +
          awards.thresholds.rookie +
          " · T" +
          awards.thresholds.rookieTier +
          "+",
      ].join(" · "),
    ],
    [
      "awardWeeks",
      tr("Award week intervals"),
      awards.awardWeekTemplate?.length
        ? awards.awardWeekTemplate.length +
          " " +
          tr("weeks") +
          " · " +
          tr("Set a new start date in Awards.")
        : "",
    ],
    [
      "ratings",
      tr("Player ratings"),
      [
        tr("Import") + " " + flag(settings.ratingImport),
        tr("Refresh") + " " + flag(settings.ratingRefresh),
        tr("Public") + " " + flag(settings.ratings),
      ].join(" · "),
    ],
    [
      "branding",
      tr("Artwork & branding"),
      [
        settings.branding,
        ...Object.values(settings.artwork),
        o.branding.defaultAppearance,
        ...Object.values(o.branding.branding),
      ]
        .filter(Boolean)
        .join(" · "),
    ],
  ];
  return (
    <fieldset className={`settings-card form-stack ${controls.fields}`}>
      <legend>
        {tr("Copy preview")} · {preview.source} · v{preview.revision}
        {o.sourceSeason && ` · ${tr("Season")} ${o.sourceSeason}`}
      </legend>
      <p className="small muted">
        {tr(
          "Only checked settings will be copied. Review season references and enter new dates before publishing.",
        )}
      </p>
      {sections.includes("referee") &&
        sections.includes("rounds") &&
        rounds.some((r) => r.bound) && (
          <p role="status">
            {tr(
              "Reconfigure these map-specific policies after creating the new pools:",
            )}{" "}
            {rounds
              .filter((r) => r.bound)
              .map((r) => r.name)
              .join(", ")}
          </p>
        )}
      {choices.map(([key, label, description]) => (
        <label key={key} className="field">
          <span>
            <input
              type="checkbox"
              disabled={!description}
              checked={sections.includes(key)}
              onChange={(event) => {
                const needsRounds = (field: Section) =>
                  field === "pools" || (field === "keyRules" && !keyRules);
                const next = new Set(sections);
                if (event.target.checked) {
                  if (needsRounds(key)) next.add("rounds");
                  next.add(key);
                } else {
                  next.delete(key);
                  if (key === "rounds")
                    for (const field of next)
                      if (needsRounds(field)) next.delete(field);
                }
                onChange([...next]);
              }}
            />{" "}
            {label}
          </span>
          <small className="muted" style={{ overflowWrap: "anywhere" }}>
            {description || tr("Not configured")}
          </small>
          {warnings.has(key) && (
            <small role="status" style={{ overflowWrap: "anywhere" }}>
              {warnings.get(key)?.map((warning) => (
                <span key={warning} style={{ display: "block" }}>
                  {warning}
                </span>
              ))}
            </small>
          )}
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
