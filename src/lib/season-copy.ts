import type { z } from "zod";
import type { copyRequest } from "./tournament-write-contracts";
import { coachingEnabled, type Edition } from "./editions";
import type { FmPolicy } from "./mappool-model";

export type CopyRequest = z.infer<typeof copyRequest>;
export type Section = CopyRequest["sections"][number];

// Only allowlisted configuration may cross the edition boundary.
export function copyOptions(e: Edition, fm: FmPolicy) {
  return {
    general: { timeZone: e.timeZone, summary: e.summary },
    rules: {
      rules: e.rules,
      eligibility: e.eligibility,
      automaticEligibility: e.automaticEligibility,
      rankGraceRange: e.rankGraceRange,
    },
    questions: {
      questionTemplate: e.registration?.questions ?? e.questionTemplate ?? [],
    },
    roster: {
      coachesEnabled: coachingEnabled(e),
      rosterCapacity: e.rosterCapacity,
    },
    mods: { ezScoreMultiplier: e.ezScoreMultiplier, ...fm },
  };
}
export type CopyOptions = ReturnType<typeof copyOptions>;
export type CopyPreview = {
  source: string;
  revision: number;
  digest: string;
  options: CopyOptions;
};
export function selectedOptions(options: CopyOptions, sections: Section[]) {
  const has = (section: Section) => sections.includes(section);
  return {
    fields: {
      ...(has("general") && options.general),
      ...(has("rules") && options.rules),
      ...(has("questions") && options.questions),
      ...(has("roster") && options.roster),
      ...(has("mods") && { ezScoreMultiplier: options.mods.ezScoreMultiplier }),
    },
    fm: has("mods")
      ? {
          fmMode: options.mods.fmMode,
          fmRestrictions: options.mods.fmRestrictions,
        }
      : {},
  };
}
