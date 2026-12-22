import { z } from "zod";
import type { AwardWeek } from "./award-model";
import type { Edition } from "./editions";
import { milestonePayload } from "./milestone-payload";

/** Copy the ordered milestones without carrying dates or local editor IDs. */
export function copySchedule(
  schedule: Edition["schedule"],
): Edition["schedule"] {
  return milestonePayload(
    schedule.map(({ label, kind, precision }) => ({
      label,
      kind,
      precision,
      at: null,
    })),
  );
}

/** Durations elapsed since the first opening. No source season dates or IDs. */
export const awardWeekTemplateSchema = z
  .array(
    z.strictObject({
      startOffsetMs: z.number().int().nonnegative(),
      endOffsetMs: z.number().int().positive(),
    }),
  )
  .min(1)
  .max(52)
  .refine((weeks) =>
    weeks.every(
      ({ startOffsetMs, endOffsetMs }, index) =>
        endOffsetMs > startOffsetMs &&
        (index === 0
          ? startOffsetMs === 0
          : startOffsetMs >= weeks[index - 1].endOffsetMs),
    ),
  );

export type AwardWeekTemplate = z.infer<typeof awardWeekTemplateSchema>;
const instant = z.iso.datetime({ offset: true });

export function copyAwardWeekTemplate(
  weeks: readonly AwardWeek[],
  fallback?: AwardWeekTemplate,
): AwardWeekTemplate | undefined {
  if (!weeks.length) return fallback && awardWeekTemplateSchema.parse(fallback);
  const origin = Date.parse(instant.parse(weeks[0].startsAt));
  return awardWeekTemplateSchema.parse(
    weeks.map(({ number, startsAt, endsAt }, index) => {
      if (number !== index + 1) throw new Error("Invalid award week order.");
      return {
        startOffsetMs: Date.parse(instant.parse(startsAt)) - origin,
        endOffsetMs: Date.parse(instant.parse(endsAt)) - origin,
      };
    }),
  );
}

/** Rebase to an explicitly chosen instant, preserving gaps and elapsed durations. */
export function rebuildAwardWeeks(
  template: AwardWeekTemplate,
  startsAt: string,
): AwardWeek[] | null {
  const parsed = awardWeekTemplateSchema.safeParse(template);
  if (!parsed.success || !instant.safeParse(startsAt).success) return null;
  const base = Date.parse(startsAt);
  const last = base + parsed.data[parsed.data.length - 1].endOffsetMs;
  if (
    !Number.isFinite(base) ||
    last > Date.UTC(9999, 11, 31, 23, 59, 59, 999) ||
    base < Date.parse("0000-01-01T00:00:00Z")
  )
    return null;
  return parsed.data.map(({ startOffsetMs, endOffsetMs }, index) => ({
    number: index + 1,
    startsAt: new Date(base + startOffsetMs).toISOString(),
    endsAt: new Date(base + endOffsetMs).toISOString(),
  }));
}
