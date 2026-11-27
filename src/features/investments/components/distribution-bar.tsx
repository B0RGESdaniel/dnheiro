import { formatBRL } from "@/lib/money";
import type { Slice } from "../investments";

/** Neutral to strong, then accents: enough for the few slices a portfolio has. */
const SHADES = ["bg-zinc-800", "bg-zinc-500", "bg-zinc-300", "bg-sky-600", "bg-amber-500", "bg-emerald-600", "bg-rose-500", "bg-violet-500"];

/** One bar split by slice, like a phone's storage bar; a legend under it. */
export function DistributionBar({ slices }: { slices: Slice[] }) {
  const shade = (i: number) => SHADES[i % SHADES.length];
  return (
    <div className="space-y-2">
      <div className="flex h-3 overflow-hidden rounded-full bg-zinc-100">
        {slices.map((s, i) => (
          <span key={s.label} className={shade(i)} style={{ width: `${s.share * 100}%` }} title={`${s.label}: ${formatBRL(s.total)}`} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {slices.map((s, i) => (
          <li key={s.label} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-full ${shade(i)}`} />
            {s.label}
            <span className="text-zinc-500 tabular-nums">
              {Math.round(s.share * 100)}% · {formatBRL(s.total)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
