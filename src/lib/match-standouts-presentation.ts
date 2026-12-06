import type { AppTranslator } from "@/i18n/translate";
import { fixedDecimal } from "./decimal-format";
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
  if (metric === "accuracy") return `${fixedDecimal(value * 100)}%`;
  if (metric === "attendance") return `${(value * 100).toFixed(0)}%`;
  if (metric === "rws") return fixedDecimal(value * 100);
  if (metric === "score") {
    if (value >= 1_000_000) return `${fixedDecimal(value / 1_000_000)}M`;
    if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  }
  return Math.round(value).toLocaleString(locale);
}
