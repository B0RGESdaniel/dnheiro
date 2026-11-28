"use client";

import Link from "next/link";
import { filtersToSearch, hasActiveFilters, UNCATEGORIZED, type TransactionFilters } from "../filters";

type Option = { id: string; name: string };

type Props = { filters: TransactionFilters; accounts: Option[]; categories: Option[]; projects: Option[] };

const pill = "input w-auto max-w-44 rounded-full py-1 text-[13px]";

/** Plain GET form: filters live in the URL. A picker applies as soon as it changes; the search on Enter. */
export function FilterBar({ filters, accounts, categories, projects }: Props) {
  const inclusiveTo = new Date(`${filters.to}T00:00:00Z`);
  inclusiveTo.setUTCDate(inclusiveTo.getUTCDate() - 1);
  // Clearing keeps the month (or the review tab) being browsed.
  const clearHref = `/transactions${filtersToSearch({ ...filters, accountId: null, categoryId: null, projectId: null, kind: null, q: "", month: filters.month ?? filters.from.slice(0, 7) }, { page: 1 })}`;
  const submit = (e: React.ChangeEvent<HTMLSelectElement | HTMLInputElement>) => e.currentTarget.form?.requestSubmit();

  return (
    <form action="/transactions" className="flex flex-wrap items-center gap-2">
      {filters.month && <input type="hidden" name="m" value={filters.month} />}
      {filters.review && <input type="hidden" name="review" value="1" />}
      <input name="q" type="search" defaultValue={filters.q} placeholder="Buscar na descrição" aria-label="Buscar na descrição" className="input min-w-52 flex-1" />
      <select name="account" aria-label="Conta ou cartão" defaultValue={filters.accountId ?? ""} onChange={submit} className={pill}>
        <option value="">Conta</option>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </select>
      <select name="category" aria-label="Categoria" defaultValue={filters.categoryId ?? ""} onChange={submit} className={pill}>
        <option value="">Categoria</option>
        <option value={UNCATEGORIZED}>Sem categoria</option>
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
      <select name="project" aria-label="Tag" defaultValue={filters.projectId ?? ""} onChange={submit} className={pill}>
        <option value="">Tag</option>
        {projects.map((p) => (
          <option key={p.id} value={p.id}>
            {p.name}
          </option>
        ))}
      </select>
      <select name="kind" aria-label="Tipo" defaultValue={filters.kind ?? ""} onChange={submit} className={pill}>
        <option value="">Tipo</option>
        <option value="expense">Despesas</option>
        <option value="income">Receitas</option>
        <option value="transfer">Transferências</option>
      </select>
      {!filters.review && (
        <details className="relative">
          <summary className="input w-auto cursor-pointer list-none rounded-full py-1 text-[13px]">{filters.month ? "Período" : "Período personalizado"}</summary>
          <div className="absolute right-0 z-20 mt-1 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-popover p-3 text-sm shadow-sm">
            <label className="flex items-center gap-1.5">
              <span className="text-soft">De</span>
              <input name="from" type="date" defaultValue={filters.month ? "" : filters.from} className="input w-auto" />
            </label>
            <label className="flex items-center gap-1.5">
              <span className="text-soft">até</span>
              <input name="to" type="date" defaultValue={filters.month ? "" : inclusiveTo.toISOString().slice(0, 10)} className="input w-auto" />
            </label>
            <button type="submit" className="btn-primary py-1.5">
              Aplicar
            </button>
          </div>
        </details>
      )}
      {hasActiveFilters(filters) && (
        <Link href={clearHref} className="text-sm text-primary hover:underline">
          Limpar filtros
        </Link>
      )}
    </form>
  );
}
