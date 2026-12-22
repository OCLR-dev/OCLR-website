import {
  refereePolicySchema,
  type RefereePolicy,
  type RefereeMap,
} from "./referee-model";

export type BoundRefereeDraft = {
  digest: string;
  policy: RefereePolicy;
  bindings: {
    step: number;
    pool: string | null;
    category: string | null;
    position: number | null;
  }[];
};

export function compatibleBinding(
  step: RefereePolicy["steps"][number],
  category: string,
) {
  return (
    (!step.categories.length || step.categories.includes(category)) &&
    (step.kind === "tb" || category !== "TB")
  );
}

/** Rebuild from the saved draft, never from client-supplied commands or step restrictions. */
export function rebindRefereePolicy(
  draft: BoundRefereeDraft,
  maps: Pick<RefereeMap, "id" | "category">[],
  selections: string[],
) {
  if (selections.length !== draft.bindings.length) return;
  const entries = new Map(maps.map((m) => [m.id, m]));
  const steps = draft.policy.steps.map((step) => ({
    ...step,
    entryIds: [] as string[],
  }));
  for (const [i, binding] of draft.bindings.entries()) {
    const step = steps[binding.step];
    const map = entries.get(selections[i]);
    if (
      !step ||
      !map ||
      !compatibleBinding(step, map.category) ||
      step.entryIds.includes(map.id)
    )
      return;
    step.entryIds.push(map.id);
  }
  const checked = refereePolicySchema.safeParse({ ...draft.policy, steps });
  return checked.success ? checked.data : undefined;
}
