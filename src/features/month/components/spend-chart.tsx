import { formatBRL } from "@/lib/money";

const W = 600;
const H = 160;

/**
 * Day-to-day spending accumulated through the month against an even pace over the budget (the
 * target, or what the month has when that is less; `budgetLabel` names it).
 * `daily` runs to the last day shown (today in the current month); `days` is the month's length.
 */
export function SpendChart({ daily, days, budget, budgetLabel }: { daily: number[]; days: number; budget: number; budgetLabel: string }) {
  const spent = daily.at(-1) ?? 0;
  const max = Math.max(budget, spent, 1) * 1.08;
  const x = (day: number) => (day / days) * W;
  const y = (v: number) => H - (v / max) * H;
  const line = [`M0,${H}`, ...daily.map((v, i) => `L${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`)].join("");
  const last = daily.length;
  const pace = budget > 0 ? Math.round((budget * last) / days) : null;

  return (
    <figure className="mt-3">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-40 w-full overflow-visible" aria-hidden>
          {budget > 0 && (
            <line x1={0} y1={H} x2={W} y2={y(budget)} stroke="var(--faint)" strokeDasharray="4 4" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          )}
          <path d={`${line}L${x(last)},${H}Z`} fill="var(--primary)" opacity={0.08} />
          <path d={line} fill="none" stroke="var(--primary)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        </svg>
        {last > 0 && (
          <span
            aria-hidden
            className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary"
            style={{ left: `${(x(last) / W) * 100}%`, top: `${(y(spent) / H) * 100}%` }}
          />
        )}
      </div>
      <figcaption className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-3.5 bg-primary" />
          gasto <b className="font-medium text-foreground tabular-nums">{formatBRL(spent)}</b>
        </span>
        {pace !== null && (
          <span className="flex items-center gap-1.5">
            <span aria-hidden className="h-0.5 w-3.5 bg-faint" />
            {last < days ? `ritmo do ${budgetLabel} até hoje` : budgetLabel} <span className="tabular-nums">{formatBRL(pace)}</span>
          </span>
        )}
      </figcaption>
    </figure>
  );
}
