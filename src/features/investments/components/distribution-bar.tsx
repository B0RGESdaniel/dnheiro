import { ColorDot } from "@/components/color-dot";
import { formatBRL } from "@/lib/money";
import type { Slice } from "../investments";

/** Neutral to strong, then accents: enough for the few slices a portfolio has. */
const SHADES = ["bg-chart-1", "bg-chart-2", "bg-chart-3", "bg-chart-4", "bg-chart-5", "bg-chart-6", "bg-chart-7", "bg-chart-8"];

/** One bar split by slice, like a phone's storage bar; a legend under it. */
export function DistributionBar({ slices }: { slices: Slice[] }) {
  const shade = (i: number) => SHADES[i % SHADES.length];
  return (
    <div className="space-y-2">
      <div className="flex h-3 overflow-hidden rounded-full bg-muted">
        {slices.map((s, i) => (
          <span
            key={s.label}
            className={s.color ? undefined : shade(i)}
            style={{ width: `${s.share * 100}%`, backgroundColor: s.color }}
            title={`${s.label}: ${formatBRL(s.total)}`}
          />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-1.5">
            {s.color ? <ColorDot color={s.color} /> : <span className={`size-2.5 shrink-0 rounded-full ${shade(i)}`} />}
            {s.label}
            <span className="text-muted-foreground tabular-nums">
              {Math.round(s.share * 100)}% · {formatBRL(s.total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
