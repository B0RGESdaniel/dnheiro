"use client";

import { Calendar, Plus, Search, X, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Money } from "@/features/privacy/components/money";
import type { YearMonth } from "@/lib/dates";
import type { TransactionFilters } from "../filters";
import type { TransactionTotals } from "../queries";
import { FilterMenuContent, filterLists, periodLabel, useFilterNav, type FilterOptions } from "./filter-bar";

type Props = FilterOptions & { filters: TransactionFilters; current: YearMonth; totals: TransactionTotals };

/** Above the list once anything narrows it: each filter as a chip that removes it, and what the filter adds up to. */
export function ActiveFilters({ filters, current, totals, ...options }: Props) {
  const nav = useFilterNav(filters);
  const { shown, go } = nav;

  return (
    // A band right under the top bar, ruled off from the list; its content lines up with the rows.
    // On the phone the chips stay on one line that scrolls sideways; the filter button in the top bar adds more.
    <div className="-mx-4 -mt-6 mb-6 bg-card sm:-mx-6 sm:-mt-8 sm:mb-8">
      <div className="flex items-center gap-2 overflow-x-auto border-b border-border px-8 py-2.5 [scrollbar-width:none] sm:px-10 md:flex-wrap">
        {shown.month !== current && <Chip icon={Calendar} label={periodLabel(shown)} onRemove={() => go({ ...shown, month: current, period: null })} />}
        {filterLists(options).map(({ key, label, icon, options: list, extra = [] }) => {
          const selected = shown[key];
          if (selected.length === 0) return null;
          const name = selected.length === 1 ? [...list, ...extra].find((o) => o.id === selected[0])?.name : undefined;
          return <Chip key={key} icon={icon} label={name ?? `${label}: ${selected.length}`} onRemove={() => go({ ...shown, [key]: [] })} />;
        })}
        {shown.q && <Chip icon={Search} label={`“${shown.q}”`} onRemove={() => go({ ...shown, q: "" })} />}
        <DropdownMenu>
          <DropdownMenuTrigger asChild className="max-md:hidden">
            <Button variant="ghost" size="sm" className="text-muted-foreground">
              <Plus aria-hidden />
              Filtro
            </Button>
          </DropdownMenuTrigger>
          <FilterMenuContent current={current} nav={nav} {...options} />
        </DropdownMenu>
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-border px-8 py-3 text-sm tabular-nums sm:px-10">
        <span className="font-semibold">
          {totals.count} {totals.count === 1 ? "transação" : "transações"}
        </span>
        <span className="flex flex-wrap gap-x-5 text-muted-foreground">
          <span>
            Gasto{" "}
            <span className="font-semibold text-foreground">
              <Money cents={-totals.expense} />
            </span>
          </span>
          <span>
            Renda{" "}
            <span className="font-semibold text-positive">
              <Money cents={totals.income} />
            </span>
          </span>
          <span>
            Líquido{" "}
            <span className="font-semibold text-foreground">
              <Money cents={totals.income + totals.expense} />
            </span>
          </span>
        </span>
      </div>
    </div>
  );
}

function Chip({ icon: Icon, label, onRemove }: { icon: LucideIcon; label: string; onRemove: () => void }) {
  return (
    <span className="inline-flex h-8 max-w-64 shrink-0 items-center gap-1.5 rounded-full border border-border pr-1 pl-3 text-sm">
      <Icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <span className="truncate font-medium first-letter:uppercase">{label}</span>
      <button type="button" onClick={onRemove} aria-label={`Remover filtro ${label}`} className="relative rounded-full p-1 text-muted-foreground after:absolute after:-inset-1.5 hover:bg-muted hover:text-foreground">
        <X className="size-3.5" aria-hidden />
      </button>
    </span>
  );
}
