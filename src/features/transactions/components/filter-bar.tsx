import Link from "next/link";
import { formatYearMonth, shiftYearMonth } from "@/lib/dates";
import { filtersToSearch, hasActiveFilters, UNCATEGORIZED, type TransactionFilters } from "../filters";

type Option = { id: string; name: string };

type Props = { filters: TransactionFilters; accounts: Option[]; categories: Option[]; projects: Option[] };

/** Plain GET form: filters live in the URL. Search gets its own row; the pickers sit compact below it. */
export function FilterBar({ filters, accounts, categories, projects }: Props) {
  const month = filters.month;
  const inclusiveTo = new Date(`${filters.to}T00:00:00Z`);
  inclusiveTo.setUTCDate(inclusiveTo.getUTCDate() - 1);
  const active = hasActiveFilters(filters);
  // Clearing keeps the month being browsed.
  const clearHref = month ? `/transactions?m=${month}` : "/transactions";

  return (
    <form action="/transactions" className="space-y-3">
      {month && <input type="hidden" name="m" value={month} />}
      {month ? (
        <div className="flex items-center gap-2">
          <Link href={`/transactions${filtersToSearch(filters, { month: shiftYearMonth(month, -1), page: 1 })}`} className="btn-secondary" aria-label="Mês anterior">
            ←
          </Link>
          <span className="min-w-36 text-center font-medium capitalize">{formatYearMonth(month)}</span>
          <Link href={`/transactions${filtersToSearch(filters, { month: shiftYearMonth(month, 1), page: 1 })}`} className="btn-secondary" aria-label="Próximo mês">
            →
          </Link>
        </div>
      ) : (
        <p className="text-sm text-zinc-600">
          Período personalizado ·{" "}
          <Link href={`/transactions${filtersToSearch({ ...filters, month: filters.from.slice(0, 7) }, { page: 1 })}`} className="underline">
            voltar para navegação por mês
          </Link>
        </p>
      )}

      {/* One grid so every field shares the same column width; search takes two. */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <input
          name="q"
          type="search"
          defaultValue={filters.q}
          placeholder="Buscar na descrição"
          aria-label="Buscar na descrição"
          className="input col-span-2"
        />
        <select name="account" aria-label="Conta ou cartão" defaultValue={filters.accountId ?? ""} className="input">
          <option value="">Todas as contas</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </select>
        <select name="category" aria-label="Categoria" defaultValue={filters.categoryId ?? ""} className="input">
          <option value="">Todas as categorias</option>
          <option value={UNCATEGORIZED}>Sem categoria</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select name="project" aria-label="Projeto" defaultValue={filters.projectId ?? ""} className="input">
          <option value="">Todos os projetos</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <select name="kind" aria-label="Tipo" defaultValue={filters.kind ?? ""} className="input">
          <option value="">Todos os tipos</option>
          <option value="expense">Despesas</option>
          <option value="income">Receitas</option>
          <option value="transfer">Transferências</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {month ? (
          <details className="relative">
            <summary className="btn-secondary cursor-pointer list-none">Período…</summary>
            <div className="absolute left-0 z-20 mt-1 rounded-md border border-zinc-200 bg-white p-3 shadow-sm">
              <DateRange from="" to="" />
            </div>
          </details>
        ) : (
          <DateRange from={filters.from} to={inclusiveTo.toISOString().slice(0, 10)} />
        )}
        <button type="submit" className="btn-primary">
          Filtrar
        </button>
        {active ? (
          <Link href={clearHref} className="btn-secondary">
            Limpar filtros
          </Link>
        ) : (
          <span aria-disabled className="btn-secondary cursor-not-allowed opacity-50">
            Limpar filtros
          </span>
        )}
      </div>
    </form>
  );
}

function DateRange({ from, to }: { from: string; to: string }) {
  return (
    <div className="flex items-center gap-2 text-sm">
      <label className="flex items-center gap-1.5">
        <span className="text-zinc-600">De</span>
        <input name="from" type="date" defaultValue={from} className="input w-auto" />
      </label>
      <label className="flex items-center gap-1.5">
        <span className="text-zinc-600">até</span>
        <input name="to" type="date" defaultValue={to} className="input w-auto" />
      </label>
    </div>
  );
}
