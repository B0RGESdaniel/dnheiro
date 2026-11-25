import { Suspense } from "react";
import { InvestmentLinks } from "@/features/goals/components/investment-links";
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
          Juntar um valor até um mês. O guardado é o saldo dos investimentos vinculados (as caixinhas, que chegam como um
          CDB por depósito) mais um valor fora deles, atualizado à mão.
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

      {savings.goals.length > 0 && savings.investments.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Investimentos nos objetivos</h2>
          <p className="text-sm text-zinc-500">
            Cada depósito numa caixinha vira um CDB separado, sem o nome da caixinha. Diga de qual objetivo é cada um;
            os novos aparecem no Inbox.
          </p>
          <InvestmentLinks investments={savings.investments} goals={savings.goals.map(({ id, name }) => ({ id, name }))} />
        </section>
      )}
    </div>
  );
}
