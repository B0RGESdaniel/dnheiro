"use client";

import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatIsoDate, formatYearMonth, shiftYearMonth, type YearMonth } from "@/lib/dates";
import { ANY_RECURRING, filtersToSearch, hasActiveFilters, UNCATEGORIZED, type PeriodPreset, type TransactionFilters } from "../filters";

type Option = { id: string; name: string };

type Props = { filters: TransactionFilters; accounts: Option[]; categories: Option[]; projects: Option[]; recurring: Option[] };

const pill = "input w-auto max-w-44 rounded-full py-1 text-[13px]";
const pillOn = "border-transparent bg-brand-soft font-medium text-primary";

const PERIOD_PARAMS = ["m", "period", "from", "to"];
const FILTER_PARAMS = ["q", "account", "category", "project", "kind", "recurring", "review"];

/** The current filters as hidden fields, but `omit`: a GET form changes only its own fields. */
function Hidden({ filters, omit }: { filters: TransactionFilters; omit: string[] }) {
  const params = new URLSearchParams(filtersToSearch(filters, { page: 1 }));
  return [...params]
    .filter(([name]) => !omit.includes(name))
    .map(([name, value]) => <input key={name} type="hidden" name={name} value={value} />);
}

/** Plain GET form: filters live in the URL. A picker applies as soon as it changes; the search on Enter. */
export function FilterBar({ filters, accounts, categories, projects, recurring }: Props) {
  const clearHref = `/transactions${filtersToSearch({ ...filters, accountId: null, categoryId: null, projectId: null, kind: null, recurring: null, review: null, q: "" }, { page: 1 })}`;
  const submit = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => e.currentTarget.form?.requestSubmit();
  const select = (on: boolean) => `${pill} ${on ? pillOn : ""}`;

  return (
    <form action="/transactions" className="flex flex-wrap items-center gap-2">
      <Hidden filters={filters} omit={FILTER_PARAMS} />
      <input name="q" type="search" defaultValue={filters.q} placeholder="Buscar na descrição" aria-label="Buscar na descrição" className="input min-w-52 flex-1" />
      <select name="account" aria-label="Conta ou cartão" defaultValue={filters.accountId ?? ""} onChange={submit} className={select(!!filters.accountId)}>
        <option value="">Conta</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <select name="category" aria-label="Categoria" defaultValue={filters.categoryId ?? ""} onChange={submit} className={select(!!filters.categoryId)}>
        <option value="">Categoria</option>
        <option value={UNCATEGORIZED}>Sem categoria</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select name="project" aria-label="Tag" defaultValue={filters.projectId ?? ""} onChange={submit} className={select(!!filters.projectId)}>
        <option value="">Tag</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <select name="kind" aria-label="Tipo" defaultValue={filters.kind ?? ""} onChange={submit} className={select(!!filters.kind)}>
        <option value="">Tipo</option>
        <option value="expense">Despesas</option>
        <option value="income">Receitas</option>
        <option value="transfer">Transferências</option>
      </select>
      <select name="recurring" aria-label="Recorrente" defaultValue={filters.recurring ?? ""} onChange={submit} className={select(!!filters.recurring)}>
        <option value="">Recorrente</option>
        <option value={ANY_RECURRING}>Qualquer recorrente</option>
        {recurring.map((r) => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
      {filters.tab === "all" && (
        <select name="review" aria-label="Revisão" defaultValue={filters.review ?? ""} onChange={submit} className={select(!!filters.review)}>
          <option value="">Revisão</option>
          <option value="pending">Não revisadas</option>
          <option value="reviewed">Revisadas</option>
        </select>
      )}
      {hasActiveFilters(filters) && (
        <Link href={clearHref} className="text-sm text-primary hover:underline">
          Limpar filtros
        </Link>
      )}
    </form>
  );
}

const PRESETS: { value: PeriodPreset; label: string }[] = [
  { value: "last-3-months", label: "Últimos 3 meses" },
  { value: "this-year", label: "Este ano" },
  { value: "last-year", label: "Ano passado" },
];

function periodLabel(filters: TransactionFilters, inclusiveTo: string): string {
  if (filters.month) return formatYearMonth(filters.month);
  const preset = PRESETS.find((p) => p.value === filters.period);
  if (preset) return preset.label;
  return `${formatIsoDate(filters.from)} – ${formatIsoDate(inclusiveTo)}`;
}

/** Beside the title: arrows through months, and a menu with longer periods and a custom range. */
export function PeriodPicker({ filters, current }: { filters: TransactionFilters; current: YearMonth }) {
  const inclusiveTo = new Date(`${filters.to}T00:00:00Z`);
  inclusiveTo.setUTCDate(inclusiveTo.getUTCDate() - 1);
  const to = inclusiveTo.toISOString().slice(0, 10);
  const href = (overrides: Partial<TransactionFilters>) =>
    `/transactions${filtersToSearch({ ...filters, month: null, period: null, ...overrides }, { page: 1 })}`;
  const options = [
    { key: "this-month", label: "Este mês", href: href({ month: current }), on: filters.month === current },
    { key: "last-month", label: "Mês passado", href: href({ month: shiftYearMonth(current, -1) }), on: filters.month === shiftYearMonth(current, -1) },
    ...PRESETS.map((p) => ({ key: p.value, label: p.label, href: href({ period: p.value }), on: filters.period === p.value })),
  ];
  const arrow = "btn-secondary inline-flex size-11 shrink-0 items-center justify-center p-0 sm:size-9";

  return (
    <div className="flex items-center gap-2">
      {filters.month && (
        <Link href={href({ month: shiftYearMonth(filters.month, -1) })} className={arrow} aria-label="Mês anterior">
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
      )}
      <details className="relative">
        <summary className="flex cursor-pointer list-none items-center justify-center gap-1.5 rounded-lg px-2 py-1 text-base font-medium first-letter:uppercase hover:bg-muted sm:min-w-44">
          <span className="first-letter:uppercase">{periodLabel(filters, to)}</span>
          <ChevronDown className="size-3.5 text-faint" aria-hidden />
        </summary>
        <div className="absolute right-0 z-30 mt-1 w-72 rounded-xl border border-border bg-popover p-2 text-sm shadow-lg">
          {options.map((o) => (
            <Link
              key={o.key}
              href={o.href}
              aria-current={o.on ? "true" : undefined}
              className={`flex justify-between rounded-lg px-2.5 py-1.5 hover:bg-muted ${o.on ? "bg-brand-soft font-medium text-primary hover:bg-brand-soft" : ""}`}
            >
              {o.label}
              {o.on && <span aria-hidden>✓</span>}
            </Link>
          ))}
          <form action="/transactions" className="mt-1.5 border-t border-divider pt-2">
            <Hidden filters={filters} omit={PERIOD_PARAMS} />
            <div className="flex items-center gap-2 px-1 text-xs">
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-muted-foreground">De</span>
                <input name="from" type="date" required defaultValue={filters.month || filters.period ? "" : filters.from} className="input w-full py-1 text-xs" />
              </label>
              <label className="flex flex-1 flex-col gap-1">
                <span className="text-muted-foreground">Até</span>
                <input name="to" type="date" required defaultValue={filters.month || filters.period ? "" : to} className="input w-full py-1 text-xs" />
              </label>
            </div>
            <div className="flex justify-end px-1 pt-2">
              <button type="submit" className="btn-primary px-3 py-1 text-xs">
                Aplicar
              </button>
            </div>
          </form>
        </div>
      </details>
      {filters.month && (
        <Link href={href({ month: shiftYearMonth(filters.month, 1) })} className={arrow} aria-label="Próximo mês">
          <ChevronRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
