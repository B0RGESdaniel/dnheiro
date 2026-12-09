import { Money } from "@/features/privacy/components/money";
import { formatBRL } from "@/lib/money";
import type { AllocationView, Slice } from "../investments";

/** Neutral to strong, then accents: enough for the few slices a portfolio has. */
const SHADES = ["bg-chart-4", "bg-chart-6", "bg-chart-5", "bg-chart-8", "bg-chart-2", "bg-chart-7", "bg-chart-1", "bg-chart-3"];

/** One bar split by slice, like a phone's storage bar; a legend under it. */
export function DistributionBar({ slices, view }: { slices: Slice[]; view: AllocationView }) {
  const shade = (i: number) => SHADES[i % SHADES.length];
  return (
    <div className="space-y-2.5">
      <div className="flex h-3 gap-0.5 overflow-hidden rounded-full bg-muted">
        {slices.map((s, i) => (
          <span key={s.label} className={shade(i)} style={{ width: `${s.share * 100}%` }} title={`${s.label}: ${formatBRL(s.total)}`} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span className={`size-2.5 shrink-0 rounded-full ${shade(i)}`} />
            {s.label}
            <span className="text-muted-foreground tabular-nums">
              {view === "share" ? `${Math.round(s.share * 100)}%` : <Money cents={s.total} />}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
