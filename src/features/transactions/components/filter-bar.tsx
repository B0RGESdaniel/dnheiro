import Link from "next/link";
import { formatYearMonth, shiftYearMonth } from "@/lib/dates";
import { filtersToSearch, UNCATEGORIZED, type TransactionFilters } from "../filters";

type Option = { id: string; name: string };

type Props = { filters: TransactionFilters; accounts: Option[]; categories: Option[]; projects: Option[] };

/** Plain GET form: filters live in the URL. */
export function FilterBar({ filters, accounts, categories, projects }: Props) {
  const month = filters.month;
  const inclusiveTo = new Date(`${filters.to}T00:00:00Z`);
  inclusiveTo.setUTCDate(inclusiveTo.getUTCDate() - 1);

  return (
    <div className="space-y-3">
      {month && (
        <div className="flex items-center gap-3">
          <Link href={`/transactions${filtersToSearch(filters, { month: shiftYearMonth(month, -1), page: 1 })}`} className="btn-secondary" aria-label="Mês anterior">
            ←
          </Link>
          <span className="min-w-40 text-center font-medium capitalize">{formatYearMonth(month)}</span>
          <Link href={`/transactions${filtersToSearch(filters, { month: shiftYearMonth(month, 1), page: 1 })}`} className="btn-secondary" aria-label="Próximo mês">
            →
          </Link>
        </div>
      )}

      <form action="/transactions" className="grid gap-3 sm:grid-cols-[1fr_10rem_10rem_10rem_10rem_10rem_10rem_auto] sm:items-end">
        {month && <input type="hidden" name="m" value={month} />}
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600">Buscar</span>
          <input name="q" defaultValue={filters.q} placeholder="Descrição" className="input" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600">Conta ou cartão</span>
          <select name="account" defaultValue={filters.accountId ?? ""} className="input">
            <option value="">Todas</option>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600">Categoria</span>
          <select name="category" defaultValue={filters.categoryId ?? ""} className="input">
            <option value="">Todas</option>
            <option value={UNCATEGORIZED}>Sem categoria</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600">Projeto</span>
          <select name="project" defaultValue={filters.projectId ?? ""} className="input">
            <option value="">Todos</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600">Tipo</span>
          <select name="kind" defaultValue={filters.kind ?? ""} className="input">
            <option value="">Todos</option>
            <option value="expense">Despesas</option>
            <option value="income">Receitas</option>
            <option value="transfer">Transferências</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600">De</span>
          <input name="from" type="date" defaultValue={month ? "" : filters.from} className="input" />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-zinc-600">Até</span>
          <input name="to" type="date" defaultValue={month ? "" : inclusiveTo.toISOString().slice(0, 10)} className="input" />
        </label>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary">
            Filtrar
          </button>
          <Link href="/transactions" className="btn-secondary">
            Limpar
          </Link>
        </div>
      </form>
      {!month && (
        <p className="text-xs text-zinc-500">
          Período personalizado.{" "}
          <Link href={`/transactions${filtersToSearch({ ...filters, month: filters.from.slice(0, 7) }, { page: 1 })}`} className="underline">
            Voltar para navegação por mês
          </Link>
        </p>
      )}
    </div>
  );
}
