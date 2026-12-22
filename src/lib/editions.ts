import { draftPresetSchema } from "./draft-order";
import { awardWeekTemplateSchema } from "./copy-calendar";
import { uploadedArtworkPath } from "./edition-artwork-model";
import { streamerRoomsSchema } from "./streamer-room-model";
import { communitySchema } from "./community-model";
import { editionTimelineSchema, seasonNumber } from "./edition-timeline";
import { seasonSettingsSchema } from "./season-settings";
import { createUtcOffsetFormatter } from "./edition-time";
import { appearances } from "./preferences";
import { eligibilityLimitsSchema } from "./eligibility-model";
import { z } from "zod";
import { historicalArchiveSchema } from "./historical-archive";
import { ezScoreMultiplierSchema } from "./statistics-score";
const instant = z.iso.datetime({ offset: true });
const questionFields = {
  id: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  label: z.string().trim().min(1).max(200),
  required: z.boolean(),
};
export const questionSchema = z.union([
  z
    .object({
      ...questionFields,
      // Existing stored questions have no discriminator and remain text questions.
      type: z.literal("text").default("text"),
      maxLength: z.number().int().min(1).max(2000).default(500),
    })
    .strict(),
  z
    .object({
      ...questionFields,
      type: z.literal("single_choice"),
      options: z
        .array(
          z
            .object({
              id: questionFields.id,
              label: z.string().trim().min(1).max(200),
            })
            .strict(),
        )
        .min(2)
        .max(20),
    })
    .strict()
    .superRefine((question, context) => {
      for (const field of ["id", "label"] as const) {
        const seen = new Set<string>();
        question.options.forEach((option, index) => {
          const value = option[field];
          if (seen.has(value))
            context.addIssue({
              code: "custom",
              path: ["options", index, field],
              message: "Options must have distinct IDs and labels.",
            });
          seen.add(value);
        });
      }
    }),
]);
export type ApplicationQuestion = z.output<typeof questionSchema>;
// Archived artwork was re-encoded to WebP without changing dimensions. Stored
// edition configuration may still name the old files, so reads map those paths
// before validation instead of dropping an admin's saved choice.
const archiveArtworkPaths = [
  "/archive/s10/thumbnail.webp",
  "/archive/s9/thumbnail.webp",
  "/archive/s8/thumbnail.webp",
  "/archive/s7/key-visual.jpg",
  "/archive/s6/key-visual.webp",
  "/archive/s5/key-visual.webp",
  "/archive/s4/key-visual.avif",
  "/archive/s3/key-visual.avif",
  "/archive/s2/key-visual.avif",
  "/archive/s1/key-visual.webp",
] as const;
type ArchiveArtworkPath = (typeof archiveArtworkPaths)[number];
const legacyBrandingPaths: Record<string, ArchiveArtworkPath> = {
  "/archive/s10/thumbnail.png": "/archive/s10/thumbnail.webp",
  "/archive/s9/thumbnail.png": "/archive/s9/thumbnail.webp",
  "/archive/s8/thumbnail.jpg": "/archive/s8/thumbnail.webp",
  "/archive/s6/key-visual.jpg": "/archive/s6/key-visual.webp",
  "/archive/s5/key-visual.png": "/archive/s5/key-visual.webp",
};
export function normalizeBrandingPath<T extends string | null | undefined>(
  path: T,
): T {
  return (
    typeof path === "string" ? (legacyBrandingPaths[path] ?? path) : path
  ) as T;
}
/**
 * Map branding on a stored edition configuration or edition object onto the
 * current artwork files. Unknown values pass through so validation still
 * rejects arbitrary paths.
 */
export function normalizeEditionBranding<T extends { branding?: unknown }>(
  edition: T,
): T {
  const branding = edition.branding;
  if (!branding || typeof branding !== "object" || Array.isArray(branding))
    return edition;
  const normalized: Record<string, unknown> = { ...branding };
  for (const key of ["logo", "background", "keyVisual"] as const) {
    const value = normalized[key];
    if (typeof value === "string")
      normalized[key] = legacyBrandingPaths[value] ?? value;
  }
  return { ...edition, branding: normalized } as T;
}
const brandingPaths = [
  "/oclr-s11-square-logo.webp",
  ...archiveArtworkPaths,
] as const;
const keyVisualPaths = [
  "/oclr-s11-key-visual.webp",
  ...archiveArtworkPaths,
] as const;
export const staticBrandingSchema = z.strictObject({
  logo: z.enum(brandingPaths).nullable(),
  background: z.enum(["/oclr-s11-website-background.webp"]).nullable(),
  keyVisual: z.enum(keyVisualPaths).nullable(),
});
export const editionSlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(80);
export const editionSchema = z
  .object({
    slug: editionSlugSchema,
    name: z.string().trim().min(1).max(100),
    season: z.string().trim().min(1).max(40).nullable().default(null),
    branding: z
      .object({
        logo: z.enum(brandingPaths).or(uploadedArtworkPath).nullable(),
        background: z
          .enum(["/oclr-s11-website-background.webp"])
          .or(uploadedArtworkPath)
          .nullable(),
        keyVisual: z.enum(keyVisualPaths).or(uploadedArtworkPath).nullable(),
      })
      .strict()
      .default({ logo: null, background: null, keyVisual: null }),
    draftPreset: draftPresetSchema.optional(),
    pickemPreset: z.boolean().optional(),
    awardWeekTemplate: awardWeekTemplateSchema.optional(),
    questionTemplate: z.array(questionSchema).max(16).optional(),
    introductionTemplateId: questionFields.id.optional(),
    streamerRooms: streamerRoomsSchema.optional(),
    seasonSettings: seasonSettingsSchema.optional(),
    community: communitySchema.optional(),
    timeline: editionTimelineSchema.nullish(),
    defaultAppearance: z.enum(appearances).nullable().optional(),
    rosterCapacity: z.number().int().min(1).max(256).nullable().optional(),
    coachesEnabled: z.boolean().optional(),
    ezScoreMultiplier: ezScoreMultiplierSchema.nullable().optional(),
    archive: historicalArchiveSchema.optional(),
    published: z.boolean(),
    status: z.enum(["upcoming", "live", "completed"]),
    summary: z.string().trim().max(2000),
    timeZone: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((value) => {
        if (!/^[A-Za-z][A-Za-z0-9_+/-]*$/.test(value)) return false;
        try {
          new Intl.DateTimeFormat("en", { timeZone: value });
          return true;
        } catch {
          return false;
        }
      }, "Use an IANA time zone"),
    rules: z
      .object({
        version: z.string().trim().min(1).max(80),
        sections: z
          .array(
            z
              .object({
                heading: z.string().trim().min(1).max(200),
                body: z.string().trim().min(1).max(20000),
              })
              .strict(),
          )
          .min(1)
          .max(32),
      })
      .strict()
      .nullable(),
    automaticEligibility: eligibilityLimitsSchema.nullable().optional(),
    rankGraceRange: z
      .object({
        minRank: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        maxRank: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      })
      .strict()
      .refine(
        (v) => v.minRank <= v.maxRank,
        "Minimum numeric rank must not exceed maximum numeric rank.",
      )
      .nullable()
      .optional(),
    eligibility: z.string().trim().min(1).max(4000).nullable(),
    registration: z
      .object({
        enabled: z.boolean().default(true),
        opensAt: instant,
        closesAt: instant,
        withdrawUntil: instant.nullable(),
        questions: z.array(questionSchema).max(16).default([]),
        publicIntroductionQuestionId: questionFields.id.nullable().optional(),
      })
      .strict()
      .refine(
        (v) => Date.parse(v.opensAt) < Date.parse(v.closesAt),
        "Registration must close after it opens",
      )
      .refine(
        (v) =>
          new Set(v.questions.map((q) => q.id)).size === v.questions.length,
        "Question IDs must be unique",
      )
      .refine(
        (v) =>
          !v.publicIntroductionQuestionId ||
          v.questions.some(
            (q) => q.id === v.publicIntroductionQuestionId && q.type === "text",
          ),
        "Choose a text question for the public self introduction.",
      )
      .refine(
        (v) =>
          !v.withdrawUntil ||
          Date.parse(v.withdrawUntil) >= Date.parse(v.opensAt),
        "Withdrawal deadline must not precede opening",
      )
      .nullable(),
    schedule: z
      .array(
        z
          .object({
            label: z.string().trim().min(1).max(200),
            at: instant.nullable(),
            kind: z
              .enum(["draft", "group", "knockout", "exhibition"])
              .optional(),
            endAt: instant.nullable().optional(),
            precision: z.enum(["day", "instant"]).optional(),
          })
          .strict()
          .refine(
            (event) => !event.endAt || Boolean(event.kind),
            "Only competition phases have an end time",
          )
          .refine(
            (event) =>
              !event.at ||
              !event.endAt ||
              Date.parse(event.endAt) >= Date.parse(event.at),
            "End time must not precede start time",
          ),
      )
      .max(64),
  })
  .strict()
  .refine(
    (edition) =>
      !edition.archive ||
      (edition.status === "completed" &&
        edition.archive.editionSlug === edition.slug &&
        !edition.registration),
    {
      message:
        "Historical archives require a matching completed edition without registration.",
    },
  )
  .refine(
    (edition) =>
      !edition.introductionTemplateId ||
      (!edition.registration?.enabled &&
        !edition.registration?.publicIntroductionQuestionId &&
        (edition.registration?.questions ?? edition.questionTemplate)?.some(
          (q) => q.type === "text" && q.id === edition.introductionTemplateId,
        )),
    {
      path: ["introductionTemplateId"],
      message: "Choose a text question for the public self introduction.",
    },
  )
  .refine(
    (edition) => !edition.timeline || seasonNumber(edition.season) !== null,
    {
      path: ["season"],
      message: "Enter a season number for the player timeline.",
    },
  )
  .refine((edition) => !edition.published || Boolean(edition.summary), {
    path: ["summary"],
    message: "Add a public summary before publishing.",
  });
/** Omit only the known bootstrap copy; never rewrite stored/approved content. */
export function publicEditionSummary(summary: string) {
  const normalized = summary.trim().replace(/\s+/g, " ");
  return !normalized ||
    [
      "Tournament information is awaiting organizer approval.",
      "osu! Chinese League Rookie — Season 11. Tournament information is awaiting organizer approval.",
    ].includes(normalized)
    ? null
    : summary.trim();
}
export function suggestEditionSlug(name: string) {
  const slug = name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 80)
    .replace(/^-|-$/g, "");
  return slug === "new" ? "new-tournament" : slug;
}
export type Edition = z.output<typeof editionSchema>;
export type EditionConfiguration = Omit<z.output<typeof editionSchema>, "slug">;
export const editionsSchema = z
  .array(editionSchema)
  .refine(
    (v) => new Set(v.map((e) => e.slug)).size === v.length,
    "Edition slugs must be unique",
  );
export function registrationBlockers(
  edition: Edition,
  privacyConfigured: boolean,
) {
  return [
    ...(!edition.published
      ? ["Publish the tournament before enabling registration."]
      : []),
    ...(!privacyConfigured
      ? ["Complete the server privacy configuration."]
      : []),
    ...(edition.status === "completed"
      ? ["Completed tournaments cannot accept registrations."]
      : []),
  ];
}
export function canEndRegistration(edition: Edition, now = new Date()) {
  const registration = edition.registration;
  return Boolean(
    edition.published &&
    edition.status !== "completed" &&
    registration &&
    Date.parse(registration.opensAt) < now.getTime() &&
    now.getTime() < Date.parse(registration.closesAt),
  );
}

export function enrollmentState(
  edition: Edition,
  now = new Date(),
): "unannounced" | "upcoming" | "open" | "closed" | "paused" {
  if (!edition.published || !edition.registration) return "unannounced";
  if (
    edition.status === "completed" ||
    now.getTime() >= Date.parse(edition.registration.closesAt)
  )
    return "closed";
  if (edition.registration.enabled === false) return "paused";
  if (now.getTime() < Date.parse(edition.registration.opensAt))
    return "upcoming";
  return "open";
}
export function formatDate(
  value: string | Date | null,
  timeZone: string,
  locale = "en-GB",
): string {
  if (!value) return "To be announced";
  // ICU versions can choose thin/nonbreaking spaces differently during hydration.
  const formatted = new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
  })
    .format(new Date(value))
    .replace(/\s+/g, " ");
  const formatOffset = createUtcOffsetFormatter(timeZone);
  return `${formatted} (${formatOffset(value)})`;
}

/** Existing editions retain coaching; S11 and newly created editions opt out. */
export function coachingEnabled(
  edition: Pick<Edition, "slug" | "coachesEnabled">,
) {
  return edition.coachesEnabled ?? edition.slug !== "s11";
}
