import type { AppTranslator } from "@/i18n/translate";
import { seasonNumber } from "./edition-timeline";
import { seasonAppearances } from "./preferences";
import type { CopyPreview, Section } from "./season-copy";
import { artworkSlots, type ArtworkSlot } from "./edition-artwork-model";

// Flag examples for review without rewriting authored text. Bound the samples
// per field so a long rulebook does not turn into a second copy of the rules.
const date =
  /(?<!\d)(?:\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|(?:\d{4}年)?\d{1,2}月\d{1,2}日?|(?:0?[1-9]|1[0-2])\/(?:[12]\d|3[01]|0?[1-9])|(?:0[1-9]|1[0-2])\.(?:0[1-9]|[12]\d|3[01]))(?!\d)|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}\b/i;
const link =
  /(?:https?:\/\/|www\.|discord\.gg\/|\/tournaments\/)[^\s/?#，。；、)\]]+/i;

export function copyWarnings(
  preview: CopyPreview,
  sections: Section[],
  tr: AppTranslator,
) {
  const { options, advanced } = preview;
  const warnings = new Map<Section, string[]>();
  const warn = (section: Section, message: string) => {
    const group = warnings.get(section) ?? [];
    group.push(message);
    warnings.set(section, group);
  };
  const season = options.sourceSeason?.normalize("NFKC") || preview.source;
  const number =
    seasonNumber(season) ?? seasonNumber(preview.source.replace(/^dev-/, ""));
  const marker = number
    ? new RegExp(
        `(?:s(?:eason)?\\s*|OCLR\\s*)0*${number}(?!\\d)|第\\s*0*${number}\\s*[屆届季]`,
        "i",
      )
    : undefined;
  function scan(section: Section, label: string, value?: string | null) {
    if (!value) return;
    const text = value.normalize("NFKC");
    const reference =
      marker?.exec(text)?.[0] ??
      (!number && options.sourceSeason && text.includes(season)
        ? season
        : null);
    const when = date.exec(text)?.[0];
    const url = link.exec(text)?.[0];
    const items = [
      reference,
      when && tr("Date") + " " + when,
      url && tr("Link") + " " + url.slice(0, 80),
    ].filter(Boolean);
    if (items.length)
      warn(
        section,
        tr("Review {field} · {items}", {
          field: label,
          items: items.join(" · "),
        }),
      );
  }
  if (sections.includes("general"))
    scan("general", tr("Summary"), options.general.summary);
  if (sections.includes("rules")) {
    scan("rules", tr("Rules version"), options.rules.rules?.version);
    scan("rules", tr("Eligibility"), options.rules.eligibility);
    options.rules.rules?.sections.forEach(({ heading, body }, index) => {
      scan("rules", tr("Rules section ") + (index + 1), heading + "\n" + body);
    });
  }
  if (sections.includes("questions")) {
    options.questions.questionTemplate.forEach((question, index) => {
      const label = tr("Question {number}", { number: index + 1 });
      scan("questions", label, question.label);
      if (question.type === "single_choice")
        question.options.forEach((option, i) => {
          scan(
            "questions",
            label + " · " + tr("Option {number}", { number: i + 1 }),
            option.label,
          );
        });
    });
  }
  if (sections.includes("schedule"))
    options.schedule.forEach((event, i) =>
      scan(
        "schedule",
        tr("Milestones without dates") + " " + (i + 1),
        event.label,
      ),
    );
  if (sections.includes("groups"))
    advanced.groups.forEach((name, i) =>
      scan("groups", tr("Groups without teams") + " " + (i + 1), name),
    );
  if (sections.includes("keyRules"))
    advanced.keyRules?.forEach((item, i) =>
      scan(
        "keyRules",
        tr("Referee reminders and organizer template") + " " + (i + 1),
        item.title + "\n" + item.content,
      ),
    );
  if (sections.includes("mods"))
    scan("mods", tr("FM and EZ settings"), options.mods.fmRestrictions);
  if (sections.includes("rounds"))
    advanced.rounds.forEach((round, index) => {
      const label = tr("Round") + " " + (index + 1);
      scan("rounds", label, round.name);
      if (sections.includes("pools"))
        round.pools.forEach((pool, i) =>
          scan("pools", label + " · " + (i + 1), pool.name),
        );
      if (sections.includes("keyRules"))
        round.reminders?.forEach((item, i) =>
          scan(
            "keyRules",
            label + " · " + (i + 1),
            item.title + "\n" + item.content,
          ),
        );
      if (sections.includes("referee") && round.policy)
        scan(
          "referee",
          label,
          round.policy.steps.flatMap((step) => step.categories).join("\n"),
        );
    });
  if (sections.includes("branding")) {
    const labels: Record<ArtworkSlot, string> = {
      logo: tr("Square logo"),
      background: tr("Website background"),
      keyVisual: tr("Key visual"),
    };
    if (options.omittedArtwork.length)
      warn(
        "branding",
        tr(
          "Upload new files for {slots}. Files uploaded to the source tournament are excluded.",
          {
            slots: options.omittedArtwork.map((key) => labels[key]).join(", "),
          },
        ),
      );
    const retained = artworkSlots
      .filter((key) => options.branding.branding[key])
      .map((key) => labels[key]);
    if (
      seasonAppearances.some(
        (theme) => theme === options.branding.defaultAppearance,
      )
    )
      retained.push(tr("Appearance"));
    if (retained.length)
      warn(
        "branding",
        tr("Check the season shown in the copied artwork and theme · {slots}", {
          slots: retained.join(", "),
        }),
      );
  }
  return warnings;
}
