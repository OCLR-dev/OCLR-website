import { categories, parseBeatmapId } from "./mappool-model";
import { previewConfigurations } from "./difficulty-display";
export const candidateCategories = ["unassigned", ...categories] as const;
export type CandidateCategory = (typeof candidateCategories)[number];
export const candidateFreeMods = ["HD", "HR"] as const;
export function candidateDifficultyConfigurations(category: CandidateCategory) {
  return category === "FM"
    ? candidateFreeMods
    : previewConfigurations(category);
}
export const candidateBatchLimit = 50;
export const candidateLimit = 500;
export const commentLimit = 200;
export const commentLength = 2000;

export function abbreviateWorkbenchRound(name: string): string {
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  if (
    /^qualif/.test(lower) ||
    trimmed.includes("資格") ||
    trimmed.includes("资格")
  )
    return "Q";
  if (
    /group\s*stage/.test(lower) ||
    trimmed.includes("小組") ||
    trimmed.includes("小组")
  )
    return "GS";
  const roundOf = lower.match(/(?:round\s*of\s*|\bro)(\d+)\b/);
  if (roundOf) return `RO${roundOf[1]}`;
  if (
    /quarter\s*-?\s*final/.test(lower) ||
    trimmed.includes("八強") ||
    trimmed.includes("八强")
  )
    return "QF";
  if (
    /semi\s*-?\s*final/.test(lower) ||
    trimmed.includes("四強") ||
    trimmed.includes("四强")
  )
    return "SF";
  if (
    /grand\s*-?\s*final/.test(lower) ||
    trimmed.includes("總決賽") ||
    trimmed.includes("总决赛")
  )
    return "GF";
  if (/^finals?$/.test(lower) || trimmed === "決賽" || trimmed === "决赛")
    return "F";
  return trimmed;
}
export function parseCandidateRows(
  text: string,
  existing: readonly number[] = [],
) {
  const lines = text
    .split(/\r?\n/)
    .map((input, index) => ({ input: input.trim(), line: index + 1 }))
    .filter((r) => r.input);
  if (
    !lines.length ||
    lines.length > candidateBatchLimit ||
    text.length > 16000
  )
    throw new Error("Enter between 1 and 50 map rows.");
  const seen = new Set(existing);
  return lines.map((row) => {
    const beatmapId = parseBeatmapId(row.input);
    const status: "invalid" | "duplicate" | "ready" = !beatmapId
      ? "invalid"
      : seen.has(beatmapId)
        ? "duplicate"
        : "ready";
    if (beatmapId) seen.add(beatmapId);
    return { ...row, beatmapId, status };
  });
}
