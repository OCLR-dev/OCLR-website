import { isMilestoneName, milestoneName } from "./milestone-names";
import type { Edition } from "./editions";
/** Plans remain plans: a passed date alone never establishes that an event happened. */
export function nextConfirmedMilestone(editions: Edition[], now = new Date()) {
  return editions
    .filter((e) => e.published && e.status !== "completed")
    .flatMap((e) =>
      [
        ...(e.registration
          ? [
              {
                kind: "registration_opens" as const,
                label: "Registration window begins",
                at: e.registration.opensAt,
                path: "register",
              },
              {
                kind: "registration_closes" as const,
                label: "Registration window ends",
                at: e.registration.closesAt,
                path: "register",
              },
              ...(e.registration.withdrawUntil
                ? [
                    {
                      kind: "withdrawal_deadline" as const,
                      label: "Withdrawal deadline",
                      at: e.registration.withdrawUntil,
                      path: "register",
                    },
                  ]
                : []),
            ]
          : []),
        ...e.schedule
          .filter((s): s is typeof s & { at: string } => Boolean(s.at))
          .map((s) => ({
            ...s,
            kind: isMilestoneName(s.kind, s.label)
              ? ("milestone" as const)
              : ("authored" as const),
            path: "schedule",
          })),
      ].map((s) => ({
        ...s,
        edition: e.name,
        timeZone: e.timeZone,
        url: `/tournaments/${e.slug}/${s.path}`,
      })),
    )
    .filter((s) => Date.parse(s.at) > now.getTime())
    .sort(
      (a, b) =>
        Date.parse(a.at) - Date.parse(b.at) ||
        a.url.localeCompare(b.url) ||
        a.label.localeCompare(b.label),
    )[0];
}

export function nextPlannedMilestone(
  schedule: Edition["schedule"],
  now: number,
) {
  return schedule.reduce((next, milestone, index) => {
    const at = milestone.at ? Date.parse(milestone.at) : NaN;
    return Number.isFinite(at) &&
      at > now &&
      (next === -1 || at < Date.parse(schedule[next].at!))
      ? index
      : next;
  }, -1);
}

/** Translate only semantic system events, never organizer-authored labels. */
export function milestoneLabel(
  event: { kind?: string; label: string },
  tr: (message: string) => string,
) {
  switch (event.kind) {
    case "milestone":
      return milestoneName(event.label, tr);
    case "registration_opens":
      return tr("Registration window begins");
    case "registration_closes":
      return tr("Registration window ends");
    case "withdrawal_deadline":
      return tr("Withdrawal deadline");
    default:
      return event.label;
  }
}
