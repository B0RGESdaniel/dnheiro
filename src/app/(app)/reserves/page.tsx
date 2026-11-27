import Link from "next/link";
import { Suspense } from "react";
import { getBudgetMonth } from "@/features/budget/queries";
import { listProjectOptions } from "@/features/projects/queries";
import { ReserveDialog } from "@/features/reserves/components/reserve-form";
import { ReserveRow } from "@/features/reserves/components/reserve-row";
import {
  averageMonthlyExpense,
  getCdi,
  listReserves,
} from "@/features/reserves/queries";
import { coverageMonths } from "@/features/reserves/reserve";
import { currentYearMonth, formatIsoDate, formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function ReservesPage() {
  return (
    <section className="space-y-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Reservas</h1>
        <p className="text-sm text-muted-foreground">
          Dinheiro com objetivo: a reserva de emergência e as reservas com meta. Cada uma aponta para os ativos onde está
          guardada (inteiros ou em parte); uma reserva pode pagar um projeto.
        </p>
      </div>
      <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
        <ReserveList />
      </Suspense>
    </section>
  );
}

const coverageLabel = (months: number) => `${months.toLocaleString("pt-BR")} ${months === 1 ? "mês" : "meses"}`;

async function ReserveList() {
  await requireSession();
  const [list, projects, cdi, expense, budget] = await Promise.all([
    listReserves(),
    listProjectOptions(),
    getCdi(),
    averageMonthlyExpense(),
    getBudgetMonth(currentYearMonth()),
  ]);
  const active = list.filter((r) => !r.archived);
  const emergency = list.find((r) => r.kind === "emergency");
  const goals = list.filter((r) => r.kind === "goal");
  const total = active.reduce((s, r) => s + r.balance, 0);
  const goalTotal = active.filter((r) => r.kind === "goal").reduce((s, r) => s + r.balance, 0);
  const asked = active.reduce((s, r) => s + r.pace.perMonth, 0);
  const askedWithYield = active.reduce((s, r) => s + r.pace.perMonthWithYield, 0);
  // What the budget sets aside for the reserves this month (each reserve's line, or its suggestion).
  const budgeted = budget.plan.groups.reserves.planned;
  const coverage = emergency ? coverageMonths(emergency.balance, expense.amount) : null;
  const projectChoices = projects.map(({ id, name }) => ({ id, name }));
  const months = expense.months;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <p className="flex-1 text-sm tabular-nums">
            <span className="font-medium">Guardado {formatBRL(total)}</span>
            <span className="text-soft">
              {emergency && !emergency.archived && <> · emergência {formatBRL(emergency.balance)}</>} · metas {formatBRL(goalTotal)}
            </span>
          </p>
          <ReserveDialog
            projects={projectChoices}
            trigger={
              <button type="button" className="btn-primary">
                Nova reserva
              </button>
            }
          />
        </div>
        {asked > 0 && (
          <p className={`text-sm tabular-nums ${askedWithYield > budgeted ? "text-negative" : "text-soft"}`}>
            As metas pedem {formatBRL(asked)}/mês sem rendimento · ~{formatBRL(askedWithYield)}/mês com rendimento · no orçamento{" "}
            {formatBRL(budgeted)}/mês{" "}
            <Link href="/budget#reserves" className="text-xs underline">
              ajustar
            </Link>
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {cdi
            ? `Rendimento estimado pela taxa de cada ativo (ex.: 115% do CDI) sobre o CDI de ${(cdi.annual * 100).toLocaleString("pt-BR")}% a.a. (Banco Central, ${formatIsoDate(cdi.date)}), sem IR. O que fica fora dos ativos não rende.`
            : "Sem CDI ainda: sincronize para estimar o rendimento das reservas."}
        </p>
      </div>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Emergência</h2>
        {emergency ? (
          <ul className="border-y border-border">
            <ReserveRow
              reserve={emergency}
              projects={projectChoices}
              summary={
                coverage === null
                  ? undefined
                  : `cobre ${coverageLabel(coverage)} de gasto (média de ${formatYearMonth(months[months.length - 1]!)} a ${formatYearMonth(months[0]!)}: ${formatBRL(expense.amount)}/mês)`
              }
            />
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">Nenhuma. Crie uma reserva do tipo &quot;Reserva de emergência&quot;.</p>
        )}
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Reservas com meta</h2>
        {goals.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {goals.map((r) => (
              <ReserveRow key={r.id} reserve={r} projects={projectChoices} />
            ))}
          </ul>
        )}
      </section>

    </div>
  );
}
