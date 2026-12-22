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
