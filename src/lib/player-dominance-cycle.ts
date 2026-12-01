import type { DominanceLink } from "./player-dominance-model";

const GREEK_ALPHABET = "αβγδεζηθικλμνξοπρστυφχψω";

/** Zero-based Greek labels, extended with bijective base 24 after omega. */
function cycleLabel(index: number): string {
  let label = "";
  do {
    label = GREEK_ALPHABET[index % GREEK_ALPHABET.length] + label;
    index = Math.floor(index / GREEK_ALPHABET.length) - 1;
  } while (index >= 0);
  return label;
}

/** Rank each authoritative primary cycle by distinct neighbours in the full graph. */
export function dominanceCycleLabels(
  cycles: readonly (readonly number[])[],
  links: readonly DominanceLink[],
  validIds: ReadonlySet<number>,
): Map<number, string> {
  const neighbours = new Map<number, Set<number>>();
  for (const cycle of cycles) {
    for (const id of cycle) {
      if (validIds.has(id)) neighbours.set(id, new Set<number>());
    }
  }

  if (!neighbours.size) return new Map<number, string>();

  // One pass counts both directions, including secondary and cross-faction links.
  // Only cycle members need sets; reciprocal and repeated links share a neighbour.
  for (const { source, target } of links) {
    if (source === target || !validIds.has(source) || !validIds.has(target))
      continue;
    neighbours.get(source)?.add(target);
    neighbours.get(target)?.add(source);
  }

  const labels = new Map<number, string>();
  for (const cycle of cycles) {
    const ranked = cycle.filter((id) => validIds.has(id));
    ranked.sort(
      (a, b) => neighbours.get(b)!.size - neighbours.get(a)!.size || a - b,
    );
    ranked.forEach((id, index) => labels.set(id, cycleLabel(index)));
  }
  return labels;
}
