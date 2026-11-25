import Link from "next/link";
import { Suspense } from "react";
import { GoalForm } from "@/features/goals/components/goal-form";
import { GoalRow } from "@/features/goals/components/goal-row";
import { SavingsForm } from "@/features/goals/components/savings-form";
import { SavingsRow } from "@/features/goals/components/savings-row";
import { listMonthGoals } from "@/features/goals/queries";
import { listSavingsGoals } from "@/features/goals/savings-queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { currentYearMonth, formatYearMonth, isValidYearMonth, shiftYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function GoalsPage({ searchParams }: PageProps<"/goals">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
      <GoalsView searchParams={searchParams} />
    </Suspense>
  );
}

async function GoalsView({ searchParams }: Pick<PageProps<"/goals">, "searchParams">) {
  await requireSession();
  const { m } = await searchParams;
  const month = typeof m === "string" && isValidYearMonth(m) ? m : currentYearMonth();
  const [goals, categories, savings] = await Promise.all([listMonthGoals(month), listCategoryOptions(), listSavingsGoals()]);
  const { allocation } = savings;
  const withGoal = new Set(goals.map((g) => g.categoryId));

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-semibold">Metas</h1>
        <Link href={`/goals?m=${shiftYearMonth(month, -1)}`} className="btn-secondary" aria-label="Mês anterior">
          ←
        </Link>
        <span className="min-w-40 text-center font-medium capitalize">{formatYearMonth(month)}</span>
        <Link href={`/goals?m=${shiftYearMonth(month, 1)}`} className="btn-secondary" aria-label="Próximo mês">
          →
        </Link>
      </header>

      <section className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Mensais</h2>
          <p className="text-sm text-zinc-500">
            Por categoria, todo mês: teto de gasto ou meta de receita, pelo líquido da categoria (um reembolso abate o
            gasto). No mês atual, o teto conta também parcelas e fixos que ainda vão cair.
          </p>
        </div>
        {goals.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma meta ainda.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 border-y border-zinc-200">
            {goals.map((goal) => (
              <GoalRow key={goal.id} goal={goal} />
            ))}
          </ul>
        )}
        <GoalForm categories={categories.filter((c) => !withGoal.has(c.id)).map(({ id, name }) => ({ id, name }))} />
      </section>

      <section className="space-y-3">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold">Objetivos</h2>
          <p className="text-sm text-zinc-500">
            Juntar um valor até um mês. Você diz quanto do que já está investido é de cada objetivo e atualiza quando
            aportar.
          </p>
        </div>
        <p className={`text-sm tabular-nums ${allocation.overAllocated ? "text-red-700" : "text-zinc-600"}`}>
          Investido {formatBRL(allocation.invested)} · separado nos objetivos {formatBRL(allocation.allocated)} · livre{" "}
          {formatBRL(allocation.free)}
          {allocation.overAllocated && " — os objetivos somam mais do que há investido (houve resgate?)"}
        </p>
        {savings.goals.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhum objetivo ainda.</p>
        ) : (
          <ul className="divide-y divide-zinc-100 border-y border-zinc-200">
            {savings.goals.map((goal) => (
              <SavingsRow key={goal.id} goal={goal} />
            ))}
          </ul>
        )}
        <SavingsForm />
      </section>
    </div>
  );
}
