import { Suspense } from "react";
import { SavingsForm } from "@/features/goals/components/savings-form";
import { SavingsRow } from "@/features/goals/components/savings-row";
import { listSavingsGoals } from "@/features/goals/savings-queries";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function GoalsPage() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
      <GoalsView />
    </Suspense>
  );
}

/** Savings goals. Monthly category goals live on the month page. */
async function GoalsView() {
  await requireSession();
  const savings = await listSavingsGoals();
  const { allocation } = savings;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Objetivos</h1>

      <section className="space-y-3">
        <p className="text-sm text-zinc-500">
          Juntar um valor até um mês. Você diz quanto do que já está investido é de cada objetivo e atualiza quando
          aportar.
        </p>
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
