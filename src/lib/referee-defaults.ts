import type { ScoringRules } from "./competition-model";
import type { RefereeCommandPolicy } from "./referee-commands";
import type { RefereePolicy } from "./referee-model";

export const defaultRefereeCommandValues = { roomSize: 16, startSeconds: 10 };

export type RefereeDefaults = {
  wins: number;
  policy: RefereePolicy;
  commands: RefereeCommandPolicy;
};
/** Split bans per S11 public rules v2.2. A draft, never persisted on read. */
export function refereeDefaults(
  template: "standard" | "split-v1",
  series: ScoringRules["series"] | null,
): RefereeDefaults | null {
  if (
    template !== "split-v1" ||
    series?.type !== "first_to" ||
    ![6, 7].includes(series.wins)
  )
    return null;
  return {
    wins: series.wins,
    policy: {
      steps: twoBanRefereeSteps(series.wins, "split"),
      commands: null,
      banCategoryRules: { allowRepeats: false, repeatExceptions: ["NM", "FM"] },
    },
    commands: {
      ...defaultRefereeCommandValues,
      noFail: true,
      banSeconds: 60,
      pickSeconds: 90,
      prepareSeconds: 120,
      categoryMods: standardRefereeCategoryMods(),
    },
  };
}

/** The split template uses a second ban after each first pick. Other formats can move both bans to the opening. */
export function twoBanRefereeSteps(
  wins: number,
  placement: "split" | "opening",
): RefereePolicy["steps"] {
  const step = (
    kind: "ban" | "pick" | "tb",
    actor: RefereePolicy["steps"][number]["actor"],
  ): RefereePolicy["steps"][number] => ({
    kind,
    actor,
    categories: kind === "tb" ? ["TB"] : [],
    entryIds: [],
    avoidRepeatCategory: false,
    tiedAt: kind === "tb" ? wins - 1 : null,
  });
  const first = [step("ban", "firstBan"), step("ban", "secondBan")];
  const second = [step("ban", "firstBan"), step("ban", "secondBan")];
  const picks = Array.from({ length: 2 * (wins - 1) }, (_, i) =>
    step("pick", i % 2 ? "secondPick" : "firstPick"),
  );
  return placement === "opening"
    ? [...first, ...second, ...picks, step("tb", "neutral")]
    : [
        ...first,
        ...picks.slice(0, 2),
        ...second,
        ...picks.slice(2),
        step("tb", "neutral"),
      ];
}

/** Room Mod mapping used by the simplified editor; NF is applied separately. */
export function standardRefereeCategoryMods(): RefereeCommandPolicy["categoryMods"] {
  return {
    NM: { mods: [], freemod: false },
    HD: { mods: ["HD"], freemod: false },
    HR: { mods: ["HR"], freemod: false },
    DT: { mods: ["DT"], freemod: false },
    FM: { mods: [], freemod: true },
    TB: { mods: [], freemod: true },
  };
}
