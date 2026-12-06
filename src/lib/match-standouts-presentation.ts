import type { AppTranslator } from "@/i18n/translate";
import type { StandoutMetric } from "./match-standouts-model";

export function standoutMetricLabels(
  tr: AppTranslator,
): Record<StandoutMetric, string> {
  return {
    wins: tr("Wins"),
    rws: tr("standout_rws"),
    attendance: tr("Participation rate"),
    score: tr("Average score"),
    accuracy: tr("Average accuracy"),
    combo: tr("Average combo"),
  };
}

export function formatStandoutMetric(
  value: number | null,
  metric: StandoutMetric,
  locale: string,
) {
  if (value === null || !Number.isFinite(value)) return "—";
  if (metric === "accuracy" || metric === "attendance")
    return `${(value * 100).toFixed(metric === "accuracy" ? 2 : 0)}%`;
  if (metric === "rws") return (value * 100).toFixed(2);
  if (metric === "score") {
    if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
    if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  }
  return Math.round(value).toLocaleString(locale);
}
