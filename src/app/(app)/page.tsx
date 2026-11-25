import Link from "next/link";
import { Suspense } from "react";
import { AccountName } from "@/features/accounts/components/account-name";
import { CashFlowChart } from "@/features/cash-flow/components/cash-flow-chart";
import { HORIZONS, parseHorizon, type BillParts, type CashFlowEvent } from "@/features/cash-flow/projection";
import { getCashFlow } from "@/features/cash-flow/queries";
import { listBalances, type AccountBalance } from "@/features/month/overview-queries";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function NowPage({ searchParams }: PageProps<"/">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
      <NowView searchParams={searchParams} />
    </Suspense>
  );
}

/** "atual R$ 1.200 · parcelas R$ 340 · fixos R$ 55", leaving out what's zero. */
function partsNote(parts: BillParts): string {
  return [
    ["atual", parts.open],
    ["parcelas", parts.installments],
    ["fixos", parts.fixed],
  ]
    .filter(([, value]) => Number(value) > 0)
    .map(([label, value]) => `${label} ${formatBRL(Number(value))}`)
    .join(" · ");
}

async function NowView({ searchParams }: Pick<PageProps<"/">, "searchParams">) {
  await requireSession();
  const horizon = parseHorizon((await searchParams).d);
  const [flow, balances] = await Promise.all([getCashFlow(horizon), listBalances()]);

  return (
    <div className="space-y-10">
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="flex-1 text-2xl font-semibold">Agora</h1>
        <nav aria-label="Período" className="flex gap-1">
          {HORIZONS.map((h) => (
            <Link
              key={h}
              href={`/?d=${h}`}
              aria-current={h === horizon ? "page" : undefined}
              className={h === horizon ? "btn-primary" : "btn-secondary"}
            >
              {h} dias
            </Link>
          ))}
        </nav>
      </header>

      {!flow.hasBalance ? (
        <p className="text-sm text-zinc-500">Conecte uma conta corrente ao Open Finance para projetar o saldo.</p>
      ) : (
        <>
          <section aria-label="Resumo" className="space-y-3">
            <dl className="grid gap-3 sm:grid-cols-3">
              <Tile label="Saldo nas contas hoje" value={flow.startBalance} />
              <Tile label={`Comprometido até ${formatIsoDate(flow.end)}`} value={-flow.committed} />
              <Tile label="Livre, se nada entrar" value={flow.free} negative={flow.free < 0} />
            </dl>
            {balances.length > 1 && <BalanceList balances={balances} />}
            {(flow.receivable > 0 || flow.undatedPayable > 0) && (
              <p className="text-sm text-zinc-600">
                {flow.receivable > 0 && (
                  <>
                    <span className="text-green-700 tabular-nums">+{formatBRL(flow.receivable)}</span> a receber até{" "}
                    {formatIsoDate(flow.end)} (não entra no saldo).{" "}
                  </>
                )}
                {flow.undatedPayable > 0 && (
                  <>
                    <span className="tabular-nums">{formatBRL(flow.undatedPayable)}</span> a pagar sem data, fora da projeção.{" "}
                  </>
                )}
                <Link href="/debts" className="underline">
                  Ver pendências
                </Link>
              </p>
            )}
            {flow.shortfall && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-800">
                Se nada entrar, o saldo fica negativo em {formatIsoDate(flow.shortfall)}.
              </p>
            )}
            <p className="text-xs text-zinc-500">
              Faturas a pagar, a fatura atual, as parcelas que faltam, os fixos de saída ainda não pagos e o que você
              deve com data. Entradas (salário) não entram: variam
              demais para prever, então isto mostra até onde o saldo de hoje vai. Gastos variáveis futuros também não
              entram.
            </p>
          </section>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Saldo projetado</h2>
            <CashFlowChart days={flow.days} events={flow.events} />
          </section>

          <section className="space-y-1">
            <h2 className="text-lg font-semibold">O que vai sair</h2>
            {flow.events.length === 0 ? (
              <p className="text-sm text-zinc-500">Nada comprometido nos próximos {horizon} dias.</p>
            ) : (
              <ul className="divide-y divide-zinc-100 border-y border-zinc-200 text-sm">
                {flow.events.map((e, i) => (
                  <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                    <span className="w-20 text-zinc-500 tabular-nums">{formatIsoDate(e.date)}</span>
                    <span className="min-w-0 flex-1">
                      <EventLabel event={e} />
                      {e.parts && <span className="ml-2 text-xs text-zinc-500">{partsNote(e.parts)}</span>}
                      {e.late && <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs text-red-700">atrasado</span>}
                    </span>
                    <span className="w-28 text-right tabular-nums">{formatBRL(e.amount)}</span>
                    <span
                      className={`w-28 text-right tabular-nums ${e.balance < 0 ? "text-red-700" : "text-zinc-500"}`}
                      title="Saldo depois"
                    >
                      {formatBRL(e.balance)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

const BILL_KINDS = new Set<CashFlowEvent["kind"]>(["bill", "open-bill", "future-bill"]);

/** Bills link to their card. */
function EventLabel({ event }: { event: CashFlowEvent }) {
  if (!event.account) return event.label;
  const name = <AccountName name={event.label} color={event.account.color} />;
  if (!BILL_KINDS.has(event.kind)) return name;
  return (
    <Link href={`/cards?card=${event.account.id}`} className="hover:underline">
      {name}
    </Link>
  );
}

const updatedAt = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

function BalanceList({ balances }: { balances: AccountBalance[] }) {
  return (
    <ul className="space-y-1 text-sm sm:max-w-md">
      {balances.map((b) => (
        <li key={b.id} className="flex items-baseline gap-3">
          <AccountName name={b.name} color={b.color} className="flex-1" />
          <span className="text-xs text-zinc-400">{updatedAt.format(b.updatedAt)}</span>
          <span className="w-28 text-right tabular-nums">{formatBRL(b.balance)}</span>
        </li>
      ))}
    </ul>
  );
}

function Tile({ label, value, negative = false }: { label: string; value: number; negative?: boolean }) {
  return (
    <div className="rounded-lg border border-zinc-200 px-4 py-3">
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className={`text-2xl tabular-nums ${negative ? "text-red-700" : ""}`}>{formatBRL(value)}</dd>
    </div>
  );
}
