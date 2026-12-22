import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import {
  CopyFields,
  initialCopySections,
} from "../../src/components/season-copy-fields";
import type { AppTranslator } from "../../src/i18n/translate";
import {
  AWARD_POLICY,
  defaultAwardThresholds,
} from "../../src/lib/award-model";
import { artworkPath } from "../../src/lib/edition-artwork-model";
import { editionSchema, type Edition } from "../../src/lib/editions";
import {
  copyOptions,
  selectedOptions,
  type CopyPreview,
  type Section,
} from "../../src/lib/season-copy";
import { seasonCommunity } from "../../src/lib/season-community";
import { copyWarnings } from "../../src/lib/season-copy-warnings";
import { edition } from "../fixtures/edition";

const english: AppTranslator = Object.assign(
  (message: string, values?: Parameters<AppTranslator>[1]) =>
    message.replace(/\{(\w+)\}/g, (_, key: string) => String(values?.[key])),
  { locale: "en" },
);
vi.mock("../../src/i18n/shared", () => ({ useAppTranslations: () => english }));
afterEach(() => vi.unstubAllGlobals());

function previewOf(source: Edition): CopyPreview {
  return {
    source: source.slug,
    revision: 2,
    digest: "a".repeat(64),
    options: copyOptions(source, { fmMode: "free_mod", fmRestrictions: "" }),
    advanced: {
      pickem: false,
      groups: [],
      keyRules: null,
      discordLocale: undefined,
      awards: {
        weeks: [],
        sourceVersion: 0,
        awardWeekTemplate: undefined,
        policy: AWARD_POLICY,
        thresholds: defaultAwardThresholds,
      },
      draftPreset: undefined,
      rounds: [],
    },
  };
}

it("warns only for checked fields and preserves the original wording in the draft", () => {
  vi.stubGlobal("React", React);
  const source = editionSchema.parse({
    ...edition,
    slug: "winter-cup",
    season: "11",
    summary: "OCLR S11 · 2026-11-28 · https://example.org/signup",
    rules: {
      version: "v1",
      sections: [{ heading: "Time", body: "第11屆決賽於12月28日舉辦" }],
    },
    registration: {
      ...edition.registration,
      questions: [
        {
          id: "season",
          label: "Choose one",
          type: "single_choice",
          required: true,
          options: [
            { id: "a", label: "Season 11" },
            { id: "b", label: "Other" },
          ],
        },
      ],
    },
  });
  const preview = previewOf(source);
  const render = (sections: Section[]) =>
    renderToStaticMarkup(
      <CopyFields preview={preview} sections={sections} onChange={vi.fn()} />,
    );
  expect(render([])).not.toContain('role="status"');
  const checked = render(["general", "rules", "questions"]);
  expect(checked.match(/role="status"/g)).toHaveLength(3);
  expect(checked).toContain(
    "Review Summary · S11 · Date 2026-11-28 · Link https://example.org",
  );
  expect(checked).toContain("Review Rules section 1 · 第11屆 · Date 12月28日");
  expect(checked).toContain("Review Question 1 · Option 1 · Season 11");
  const reduced = render(["general"]);
  expect(reduced.match(/role="status"/g)).toHaveLength(1);
  expect(reduced).not.toContain("Review Rules section");
  const chosen = selectedOptions(preview.options, ["general", "rules"]);
  expect(chosen.fields.summary).toBe(source.summary);
  expect(chosen.fields.rules).toEqual(source.rules);
  expect(chosen.fields).not.toHaveProperty("questionTemplate");
});

it("preselects the effective S11 invitations on copy and keeps hidden channels hidden", () => {
  vi.stubGlobal("React", React);
  const source = { ...edition, slug: "s11", season: "11" };
  const preview = previewOf(source);
  const sections = initialCopySections(preview.source);
  expect(initialCopySections("")).toEqual([]);
  expect(sections).toEqual(["community", "streamerRooms"]);
  expect(preview.options.streamerRooms.length).toBeGreaterThan(0);
  expect(
    selectedOptions(preview.options, sections).fields.streamerRooms,
  ).toEqual(preview.options.streamerRooms);
  expect(
    selectedOptions(
      previewOf({ ...source, streamerRooms: [] }).options,
      sections,
    ).fields.streamerRooms,
  ).toEqual([]);
  expect(
    selectedOptions(preview.options, ["rules"]).fields.streamerRooms,
  ).toBeUndefined();
  const original = seasonCommunity(source.slug);
  expect(original.qq).toBeDefined();
  expect(original.discord).toBeDefined();
  const markup = renderToStaticMarkup(
    <CopyFields preview={preview} sections={sections} onChange={vi.fn()} />,
  );
  expect(markup).toContain(original.qq!.id);
  expect(markup).toContain(original.qq!.href);
  expect(markup).toContain(original.discord!);
  const { fields } = selectedOptions(preview.options, sections);
  expect(seasonCommunity("s12", fields.community)).toEqual(original);
  expect(selectedOptions(preview.options, ["rules"]).fields).not.toHaveProperty(
    "community",
  );
  const hidden = previewOf({
    ...source,
    community: { qq: null, discord: null },
  });
  expect(selectedOptions(hidden.options, sections).fields.community).toEqual({
    qq: null,
    discord: null,
  });
});

it("omits uploads at preview and creation, retains reusable presets and warns about static artwork", () => {
  const file = artworkPath("s11", "9c61fadf-2acb-4f0f-8f5f-a784dabb0734");
  const source = editionSchema.parse({
    ...edition,
    slug: "s11",
    season: "11",
    branding: {
      logo: file,
      keyVisual: "/oclr-s11-key-visual.webp",
      background: null,
    },
    seasonSettings: { artwork: { draft: "nebula-v1" } },
    community: { discord: "https://discord.gg/example" },
    timeline: { start: "2026-11-01" },
  });
  const preview = previewOf(source);
  expect(JSON.stringify(preview)).not.toContain(file);
  expect(preview.options.community.discord).toBe(source.community?.discord);
  expect(preview.options).not.toHaveProperty("timeline");
  expect(source.branding.logo).toBe(file);
  expect(preview.options.omittedArtwork).toEqual(["logo"]);
  expect(copyWarnings(preview, [], english).size).toBe(0);
  const notices = copyWarnings(preview, ["branding"], english).get("branding");
  expect(notices).toHaveLength(2);
  expect(notices?.[0]).toContain("Square logo");
  expect(notices?.[1]).toContain("Key visual");
  const target = editionSchema.parse({
    ...edition,
    slug: "s12",
    season: "12",
    ...selectedOptions(preview.options, ["branding"]).fields,
  });
  expect(target.branding).toEqual({ ...source.branding, logo: null });
  expect(target).not.toHaveProperty("community");
  expect(target).not.toHaveProperty("timeline");
  expect(target.seasonSettings?.artwork).toEqual({ draft: "nebula-v1" });
  expect(selectedOptions(preview.options, ["rules"]).fields).not.toHaveProperty(
    "branding",
  );
});

it("does not flag a reusable draft or another season with the same numeric prefix", () => {
  const preview = previewOf({
    ...edition,
    season: "1",
    summary: "Welcoming S11 players.",
    defaultAppearance: "default",
  });
  expect(
    copyWarnings(
      preview,
      ["general", "rules", "questions", "branding"],
      english,
    ).size,
  ).toBe(0);
});

it("can select rules with only an approved rank grace range", () => {
  vi.stubGlobal("React", React);
  const range = { minRank: 2000, maxRank: 9000 };
  const preview = previewOf({
    ...edition,
    rules: null,
    eligibility: null,
    automaticEligibility: null,
    rankGraceRange: range,
  });
  const html = renderToStaticMarkup(
    <CopyFields preview={preview} sections={["rules"]} onChange={vi.fn()} />,
  );
  const label = html
    .match(/<label[^>]*>.*?<\/label>/g)
    ?.find((item) => item.includes("Rules and eligibility"));
  expect(label).toContain("Rank grace range (manual review) #2000–#9000");
  expect(label).toContain('checked=""');
  expect(label).not.toContain("disabled");
  expect(
    selectedOptions(preview.options, ["rules"]).fields.rankGraceRange,
  ).toEqual(range);
  expect(
    selectedOptions(preview.options, ["general"]).fields,
  ).not.toHaveProperty("rankGraceRange");
});
