import type { AppTranslator } from "../i18n/translate";

/** Describe the structured fields instead of splitting the compact graph code. */
export function dominanceTierDescription(
  node: {
    factionCode: string;
    level: number | null;
    branch: string;
    cycleLabel?: string | null;
  },
  tr: AppTranslator,
): string {
  if (node.level === null) return tr("Isolated player");
  const values = { faction: node.factionCode, layer: node.level };
  if (node.cycleLabel)
    return tr("Faction {faction} · Layer {layer} · Cycle member {member}", {
      ...values,
      member: node.cycleLabel,
    });
  return node.branch
    ? tr("Faction {faction} · Layer {layer} · Branch {branch}", {
        ...values,
        branch: node.branch,
      })
    : tr("Faction {faction} · Layer {layer}", values);
}
