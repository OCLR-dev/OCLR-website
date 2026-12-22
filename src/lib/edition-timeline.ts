import { z } from "zod";
import { seasonAppearances } from "./preferences";

export const editionTimelineSchema = z
  .strictObject({
    start: z.iso.date(),
    end: z.iso.date().nullish(),
    appearance: z.enum(seasonAppearances).nullish(),
  })
  .refine(({ start, end }) => !end || start <= end, {
    path: ["end"],
    message: "The timeline end date must not precede the start date.",
  });

/** Stored season values are inconsistent ("10", "S9", " 3 "). */
export function seasonNumber(
  value: string | number | null | undefined,
): number | null {
  if (typeof value === "number")
    return Number.isInteger(value) && value > 0 ? value : null;
  if (typeof value !== "string") return null;
  const match = /^(?:s|season)?\s*0*(\d{1,3})$/i.exec(value.trim());
  if (!match) return null;
  const season = Number(match[1]);
  return season > 0 ? season : null;
}
