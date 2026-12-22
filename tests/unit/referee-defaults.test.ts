import { seasonSettings } from "../../src/lib/season-settings";
import { describe, expect, it } from "vitest";
import {
  refereeDefaults,
  twoBanRefereeSteps,
} from "../../src/lib/referee-defaults";
import { refereePolicySchema } from "../../src/lib/referee-model";

describe("S11 editable referee defaults", () => {
  it.each([6, 7])(
    "uses the configured first-to %i without guessing the round label",
    (wins) => {
      const defaults = refereeDefaults("split-v1", { type: "first_to", wins })!;
      expect(refereePolicySchema.safeParse(defaults.policy).success).toBe(true);
      expect(
        defaults.policy.steps.map((step) => step.kind).slice(0, 6),
      ).toEqual(["ban", "ban", "pick", "pick", "ban", "ban"]);
      expect(
        defaults.policy.steps.filter((step) => step.kind === "pick"),
      ).toHaveLength((wins - 1) * 2);
      expect(defaults.policy.steps.at(-1)).toMatchObject({
        kind: "tb",
        actor: "neutral",
        categories: ["TB"],
        tiedAt: wins - 1,
      });
      expect(defaults.commands).toMatchObject({
        noFail: true,
        banSeconds: 60,
        pickSeconds: 90,
        prepareSeconds: 120,
        startSeconds: 10,
        roomSize: 16,
      });
      expect(defaults.policy).not.toHaveProperty("maxReplaysPerMap");
      expect(defaults.policy.banCategoryRules).toEqual({
        allowRepeats: false,
        repeatExceptions: ["NM", "FM"],
      });
      expect(
        defaults.policy.steps
          .filter((step) => step.kind === "ban")
          .every(
            (step) =>
              step.categories.length === 0 && step.entryIds.length === 0,
          ),
      ).toBe(true);
      expect(defaults.commands.categoryMods.HD).toEqual({
        mods: ["HD"],
        freemod: false,
      });
      expect(defaults.commands.categoryMods.FM.freemod).toBe(true);
      expect(defaults.commands.categoryMods.TB.freemod).toBe(true);
    },
  );
  it("prefers explicit edition templates over the legacy season fallback", () => {
    const enabled = seasonSettings({
      slug: "cup",
      season: "12",
      seasonSettings: { referee: "split-v1" },
    });
    const disabled = seasonSettings({
      slug: "s11",
      season: "11",
      seasonSettings: { referee: "standard" },
    });
    const series = { type: "first_to", wins: 6 } as const;
    expect(refereeDefaults(enabled.referee, series)).toEqual(
      refereeDefaults(
        seasonSettings({ slug: "s11", season: "11" }).referee,
        series,
      ),
    );
    expect(refereeDefaults(disabled.referee, series)).toBeNull();
  });
  it("does not create defaults for standard or unknown series", () => {
    expect(
      refereeDefaults("standard", { type: "first_to", wins: 6 }),
    ).toBeNull();
    expect(refereeDefaults("split-v1", null)).toBeNull();
    expect(
      refereeDefaults("split-v1", { type: "first_to", wins: 5 }),
    ).toBeNull();
  });
  it("creates independent editable copies and supports an explicitly selected opening-ban order", () => {
    const first = refereeDefaults("split-v1", { type: "first_to", wins: 6 })!;
    first.policy.steps.pop();
    first.commands.categoryMods.NM.mods.push("HD");
    const second = refereeDefaults("split-v1", { type: "first_to", wins: 6 })!;
    expect(second.policy.steps.at(-1)?.kind).toBe("tb");
    expect(second.commands.categoryMods.NM.mods).toEqual([]);
    expect(
      twoBanRefereeSteps(6, "opening")
        .slice(0, 4)
        .every((step) => step.kind === "ban"),
    ).toBe(true);
  });
});
