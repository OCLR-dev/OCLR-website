export type ModCategory = "NM" | "HD" | "HR" | "DT" | "FM" | "TB";

export function modCategoryFromLabel(
  label: string | null | undefined,
): ModCategory | undefined {
  if (!label) return undefined;
  const upper = label.trim().toUpperCase();
  if (upper.startsWith("NM")) return "NM";
  if (upper.startsWith("HD")) return "HD";
  if (upper.startsWith("HR")) return "HR";
  if (upper.startsWith("DT") || upper.startsWith("NC")) return "DT";
  if (upper.startsWith("FM")) return "FM";
  if (upper.startsWith("TB")) return "TB";
  return undefined;
}
