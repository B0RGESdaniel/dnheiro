import { Suspense } from "react";
import { listAccounts } from "@/features/accounts/queries";
import { AccountName } from "@/features/accounts/components/account-name";
import { upcomingCycles } from "@/features/bills/cycles";
import { installmentsByCycle, type InstallmentPlan } from "@/features/installments/installments";
import { listInstallmentPlans } from "@/features/installments/queries";
import { listCardOverviews } from "@/features/month/overview-queries";
import { listCategoryOptions } from "@/features/transactions/queries";
import { addMonths, todayInSaoPaulo, type IsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

/** Bills shown ahead, per card. */
const CYCLES = 6;

const shortMonth = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
const monthOf = (date: IsoDate) => shortMonth.format(new Date(`${date}T00:00:00Z`));

export default function InstallmentsPage() {
  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Parcelas</h1>
      <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
        <InstallmentsView />
      </Suspense>
    </div>
  );
}

async function InstallmentsView() {
  await requireSession();
  const [plans, cards, accounts, categories] = await Promise.all([
    listInstallmentPlans(),
    listCardOverviews(),
    listAccounts(),
    listCategoryOptions(),
  ]);
  if (plans.length === 0) {
    return <p className="text-sm text-zinc-500">Nenhuma compra parcelada em andamento.</p>;
  }

  const today = todayInSaoPaulo();
  const total = plans.reduce((sum, p) => sum + p.remainingAmount, 0);
  const lastDate = plans.reduce((max, p) => (p.upcoming.at(-1)!.date > max ? p.upcoming.at(-1)!.date : max), today);
  const accountById = new Map(accounts.map((a) => [a.id, a]));
  const colorOf = new Map(categories.map((c) => [c.id, c.color]));

  return (
    <>
      <section aria-label="Resumo">
        <dl className="grid gap-3 sm:grid-cols-3">
          <Tile label="Falta pagar" value={formatBRL(total)} />
          <Tile label="Compras parceladas" value={String(plans.length)} />
          <Tile label="Última parcela" value={monthOf(lastDate)} />
        </dl>
        <p className="mt-2 text-xs text-zinc-500">
          Calculado das parcelas já importadas: as que faltam são previstas no valor da última. Cada parcela conta no mês
          da compra + (n − 1) meses.
        </p>
      </section>

      {cards.map((card) => {
        const own = plans.filter((p) => p.accountId === card.id);
        const account = accountById.get(card.id);
        if (own.length === 0 || !account || !card.closingDay || !card.dueDay) return null;
        const cycles = upcomingCycles(
          { closingDay: card.closingDay, dueDay: card.dueDay, expectedClose: card.expectedClose },
          today,
          addMonths(today, CYCLES + 1),
        ).slice(0, CYCLES);
        const byCycle = installmentsByCycle(own, cycles.length);
        return (
          <section key={card.id} className="space-y-3">
            <h2 className="text-lg font-semibold">
              <AccountName name={account.name} color={account.color} />
            </h2>

            <div>
              <p className="mb-1 text-sm text-zinc-500">Já comprometido em parcelas, por fatura</p>
              <ol className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {cycles.map((c, i) => (
                  <li key={c.due} className="rounded-md border border-zinc-200 px-3 py-2">
                    <p className="text-xs text-zinc-500">
                      vence {monthOf(c.due)}
                      {i === 0 && " · atual"}
                    </p>
                    <p className="tabular-nums">{formatBRL(byCycle[i]!)}</p>
                  </li>
                ))}
              </ol>
            </div>

            <ul className="divide-y divide-zinc-100 border-y border-zinc-200 text-sm">
              {own.map((p) => (
                <PlanRow key={p.key} plan={p} categoryColor={p.categoryId ? (colorOf.get(p.categoryId) ?? null) : null} />
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function PlanRow({ plan, categoryColor }: { plan: InstallmentPlan; categoryColor: string | null }) {
  const paid = plan.lastNumber / plan.total;
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
      <span
        aria-hidden
        className={`size-2.5 shrink-0 rounded-full ${categoryColor ? "" : "border border-zinc-400"}`}
        style={categoryColor ? { backgroundColor: categoryColor } : undefined}
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate" title={plan.description}>
          {plan.description}
        </span>
        <span className="block text-xs text-zinc-500">
          comprado em {monthOf(plan.purchaseDate)} · última em {monthOf(plan.upcoming.at(-1)!.date)}
        </span>
      </span>
      <span className="flex w-32 items-center gap-2 text-xs text-zinc-500 tabular-nums">
        <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100">
          <span className="block h-full bg-zinc-500" style={{ width: `${paid * 100}%` }} />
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

function Tile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-zinc-200 px-4 py-3">
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="text-2xl tabular-nums">{value}</dd>
    </div>
  );
}
