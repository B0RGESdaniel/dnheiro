/** A percent the way the page shows it: one decimal under 10% ("4,8%"), whole above ("27%"). */
export function formatPct(value: number): string {
  const digits = Math.abs(value) < 10 ? 1 : 0;
  const factor = 10 ** digits;
  const rounded = Math.round(value * factor) / factor || 0; // no "-0%"
  return `${rounded.toLocaleString("pt-BR", { maximumFractionDigits: digits })}%`;
}
