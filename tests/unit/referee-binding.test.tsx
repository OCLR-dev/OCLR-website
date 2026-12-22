import { randomUUID } from "node:crypto";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RefereeBindingForm } from "../../src/components/referee-binding-form";
import { rebindRefereePolicy } from "../../src/lib/referee-binding";
import { refereeDefaults } from "../../src/lib/referee-defaults";

vi.mock("../../src/i18n/shared", () => ({
  useAppTranslations: () => (text: string) => text,
}));

it("leaves identical slot names unselected and requires all distinct choices for a step", () => {
  const { policy } = refereeDefaults("split-v1", {
    type: "first_to",
    wins: 6,
  })!;
  policy.steps[0].categories = ["NM"];
  const draft = {
    digest: "a".repeat(64),
    policy,
    bindings: [1, 2].map((position) => ({
      pool: "Previous pool",
      category: "NM",
      position,
      step: 0,
    })),
  };
  const maps = ["North", "South"].map((poolName, i) => ({
    id: randomUUID(),
    category: "NM",
    position: 1,
    beatmapId: 71001 + i,
    poolName,
  }));
  const html = renderToStaticMarkup(
    <RefereeBindingForm
      draft={draft}
      maps={maps}
      busy={false}
      onSave={vi.fn()}
    />,
  );
  expect(html).toContain("Previous pool · NM2");
  expect(html).toContain("North · NM1 · 71001");
  expect(html).toContain("South · NM1 · 71002");
  expect(html).toMatch(/<button[^>]*disabled/);
  const [a, b] = maps.map((m) => m.id);
  expect(rebindRefereePolicy(draft, maps, [a])).toBeUndefined();
  expect(rebindRefereePolicy(draft, maps, [a, a])).toBeUndefined();
  expect(rebindRefereePolicy(draft, maps, [b, a])?.steps[0].entryIds).toEqual([
    b,
    a,
  ]);
});
