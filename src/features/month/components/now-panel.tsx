import Link from "next/link";
import { AccountName } from "@/features/accounts/components/account-name";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { CashFlow } from "@/features/cash-flow/queries";
import type { AccountBalance, CardOverview } from "../overview-queries";

const updatedAt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

/** Current state, independent of the month being browsed: balances and card bills. */
export function NowPanel({
  balances,
  cards,
  cashFlow,
}: {
  balances: AccountBalance[];
  cards: CardOverview[];
  cashFlow: Pick<CashFlow, "horizon" | "committed" | "free" | "shortfall">;
}) {
  const total = balances.reduce((sum, b) => sum + b.balance, 0);

  return (
    <section aria-label="Agora" className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-2 rounded-lg border border-zinc-200 p-4">
        <h2 className="text-sm font-medium text-zinc-500">Saldo nas contas</h2>
        {balances.length === 0 ? (
          <p className="text-sm text-zinc-500">Conecte uma conta ao Open Finance para ver o saldo.</p>
        ) : (
          <>
            <ul className="space-y-1 text-sm">
              {balances.map((b) => (
                <li key={b.id} className="flex items-baseline gap-3">
                  <AccountName name={b.name} color={b.color} className="flex-1" />
                  <span className="text-xs text-zinc-400">{updatedAt.format(b.updatedAt)}</span>
                  <span className="w-28 text-right tabular-nums">{formatBRL(b.balance)}</span>
                </li>
              ))}
            </ul>
            {balances.length > 1 && (
              <p className="flex justify-between border-t border-zinc-100 pt-1 text-sm font-semibold">
                <span>Total</span>
                <span className="tabular-nums">{formatBRL(total)}</span>
              </p>
            )}
            <p className="text-xs text-zinc-500">
              <Link href="/cash-flow" className="hover:underline">
                Comprometido em {cashFlow.horizon} dias {formatBRL(-cashFlow.committed)} · livre{" "}
                <span className={cashFlow.free < 0 ? "text-red-700" : ""}>{formatBRL(cashFlow.free)}</span>
                {cashFlow.shortfall && (
                  <span className="text-red-700"> · negativo em {formatIsoDate(cashFlow.shortfall)}</span>
                )}
              </Link>
            </p>
          </>
        )}
      </div>

      <div className="space-y-3 rounded-lg border border-zinc-200 p-4">
        <h2 className="text-sm font-medium text-zinc-500">Cartões</h2>
        {cards.length === 0 && <p className="text-sm text-zinc-500">Nenhum cartão cadastrado.</p>}
        {cards.map((card) => (
          <div key={card.id} className="space-y-1 text-sm">
            <p className="flex items-baseline gap-3">
              <Link href={`/accounts/${card.id}/bills`} className="flex-1 font-medium hover:underline">
                <AccountName name={card.name} color={card.color} />
              </Link>
              <span className="text-xs text-zinc-500">
                fatura atual{card.expectedClose && ` · fecha ${formatIsoDate(card.expectedClose)}`}
                {card.pendingCount > 0 && ` · ${card.pendingCount} pendentes`}
              </span>
              <span className="w-28 text-right tabular-nums">{formatBRL(card.openAmount)}</span>
            </p>
            {card.unpaid.map((bill) => (
              <p key={bill.id} className={`flex items-baseline gap-3 ${bill.overdue ? "text-red-700" : "text-zinc-600"}`}>
                <span className="flex-1 pl-3">
                  {bill.overdue ? "Vencida em" : "A pagar até"} {formatIsoDate(bill.dueDate)}
                </span>
                <span className="w-28 text-right tabular-nums">{formatBRL(bill.owed)}</span>
              </p>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
