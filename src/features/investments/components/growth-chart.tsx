import { formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { GrowthBar } from "../investments";

const WIDTH = 720;
const HEIGHT = 180;
const AXIS = 18;
const GAP = 6;

const shortMonth = (ym: string) => formatYearMonth(ym).slice(0, 3);

/** Bars per month: money put in at the bottom, what it earned on top (a loss shows in red inside the bar). */
export function GrowthChart({ bars }: { bars: GrowthBar[] }) {
  const max = Math.max(1, ...bars.map((b) => Math.max(b.total, b.contributed)));
  const plot = HEIGHT - AXIS;
  const width = WIDTH / bars.length - GAP;
  const y = (cents: number) => plot - (cents / max) * plot;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="h-48 w-full" role="img" aria-label="Aportes e rendimento por mês">
      {bars.map((b, i) => {
        const x = i * (width + GAP) + GAP / 2;
        const base = Math.min(b.contributed, b.total);
        const title = b.rebuilt
          ? `${formatYearMonth(b.month)}: ${formatBRL(b.total)} (reconstruído pelas movimentações)`
          : `${formatYearMonth(b.month)}: ${formatBRL(b.total)} · aportes ${formatBRL(b.contributed)} · rendimento ${formatBRL(b.growth)}`;
        return (
          <g key={b.month}>
            <title>{title}</title>
            <rect x={x} y={y(base)} width={width} height={plot - y(base)} className={b.rebuilt ? "fill-bar-soft" : "fill-bar"} />
            {b.growth > 0 && <rect x={x} y={y(b.total)} width={width} height={y(base) - y(b.total)} className="fill-positive-strong" />}
            {b.growth < 0 && <rect x={x} y={y(b.contributed)} width={width} height={y(b.total) - y(b.contributed)} className="fill-negative-strong/40" />}
            <text x={x + width / 2} y={HEIGHT - 4} textAnchor="middle" className="fill-muted-foreground text-[11px] capitalize">
              {shortMonth(b.month)}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
