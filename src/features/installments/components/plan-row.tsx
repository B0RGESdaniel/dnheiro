import { formatBRL } from "@/lib/money";
import type { IsoDate } from "@/lib/dates";
import type { InstallmentPlan } from "../installments";

const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
export const monthOf = (date: IsoDate) => shortMonth.format(new Date(`${date}T00:00:00Z`));

export function PlanRow({ plan, categoryColor }: { plan: InstallmentPlan; categoryColor: string | null }) {
  const paid = plan.lastNumber / plan.total;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
      <span
        aria-hidden
        className={`size-2.5 shrink-0 rounded-full ${categoryColor ? "" : "border border-faint"}`}
        style={categoryColor ? { backgroundColor: categoryColor } : undefined}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate" title={plan.description}>
          {plan.description}
        </span>
        <span className="block text-xs text-muted-foreground">
          comprado em {monthOf(plan.purchaseDate)} · termina em {monthOf(plan.upcoming.at(-1)!.date)}
        </span>
      </span>
      <span className="flex w-32 items-center gap-2 text-xs text-muted-foreground tabular-nums">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
          <span className="block h-full bg-bar-muted" style={{ width: `${paid * 100}%` }} />
        </span>
        {plan.lastNumber}/{plan.total}
      </span>
      <span className="w-24 text-right tabular-nums">{formatBRL(plan.amount)}</span>
      <span className="w-28 text-right tabular-nums" title="Falta pagar">
        {formatBRL(plan.remainingAmount)}
      </span>
    </li>
  );
}
