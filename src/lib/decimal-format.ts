/** Fixed decimals without trailing zeros: 12.50 → 12.5, 12.00 → 12. */
export function fixedDecimal(value: number, digits = 2): string {
  if (!Number.isFinite(value)) return String(value);
  const text = value.toFixed(digits);
  const trimmed = text.includes(".") ? text.replace(/\.?0+$/, "") : text;
  return trimmed === "-0" ? "0" : trimmed;
}
