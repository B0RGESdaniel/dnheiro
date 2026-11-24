import Link from "next/link";
import { Suspense } from "react";
import { NetWorthChart, type NetWorthPoint } from "@/features/net-worth/components/net-worth-chart";
import {
  groupInvestments,
  investmentTerms,
  netWorthOf,
  shortInvestmentName,
} from "@/features/net-worth/net-worth";
import { currentNetWorthParts, listInvestments, listSnapshots } from "@/features/net-worth/queries";
import { formatIsoDate } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

export default function NetWorthPage() {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
      <NetWorthView />
    </Suspense>
  );
}

async function NetWorthView() {
  await requireSession();
  const [parts, snapshots, investments] = await Promise.all([currentNetWorthParts(), listSnapshots(), listInvestments()]);
  const groups = groupInvestments(investments);
  const points: NetWorthPoint[] = snapshots.map((s) => ({ ...s, netWorth: netWorthOf(s) }));
  const updatedAt = investments.reduce<Date | null>((d, i) => (!d || i.updatedAt > d ? i.updatedAt : d), null);

  return (
    <div className="space-y-10">
      <section aria-label="Patrimônio líquido" className="space-y-3">
        <h1 className="text-sm font-medium text-zinc-500">Patrimônio líquido</h1>
        <p className="text-4xl font-semibold tabular-nums">{formatBRL(netWorthOf(parts))}</p>
        <dl className="grid gap-3 sm:grid-cols-3">
          <Tile label="Contas" value={parts.cash} />
          <Tile label="Investimentos" value={parts.investments} />
          <Tile label="Dívida nos cartões" value={-parts.cardDebt} />
        </dl>
        <p className="text-xs text-zinc-500">
          Saldos da última sincronização. Cartões: faturas em aberto mais a fatura atual. Contas manuais não têm saldo e
          não entram. <Link href="/accounts" className="underline">Sincronizar</Link>
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Evolução</h2>
        {points.length === 0 ? (
          <p className="text-sm text-zinc-500">
            Ainda não há histórico. Cada sincronização grava o patrimônio do dia, e a evolução começa a partir da
            primeira.
          </p>
        ) : (
          <>
            <NetWorthChart points={points} />
            {points.length === 1 && (
              <p className="text-xs text-zinc-500">Primeiro registro. A linha aparece a partir da próxima sincronização.</p>
            )}
            <details className="text-sm">
              <summary className="cursor-pointer text-zinc-600">Ver tabela</summary>
              <table className="mt-2 w-full text-right tabular-nums">
                <thead className="text-xs text-zinc-500">
                  <tr>
                    <th className="py-1 text-left font-normal">Dia</th>
                    <th className="font-normal">Contas</th>
                    <th className="font-normal">Investimentos</th>
                    <th className="font-normal">Cartões</th>
                    <th className="font-normal">Patrimônio</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {points.toReversed().map((p) => (
                    <tr key={p.date}>
                      <td className="py-1 text-left">{formatIsoDate(p.date)}</td>
                      <td>{formatBRL(p.cash)}</td>
                      <td>{formatBRL(p.investments)}</td>
                      <td>{formatBRL(-p.cardDebt)}</td>
                      <td className="font-medium">{formatBRL(p.netWorth)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </section>

      <section className="space-y-4">
        <div className="flex items-baseline gap-3">
          <h2 className="flex-1 text-lg font-semibold">Investimentos</h2>
          {updatedAt && (
            <span className="text-xs text-zinc-500">
              atualizado em {updatedAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" })}
            </span>
          )}
        </div>
        {groups.length === 0 && (
          <p className="text-sm text-zinc-500">Nenhum investimento. Eles vêm do Open Finance ao sincronizar.</p>
        )}
        {groups.map((group) => (
          <div key={group.label} className="space-y-1">
            <h3 className="flex justify-between border-b border-zinc-200 pb-1 text-sm font-medium">
              <span>{group.label}</span>
              <span className="tabular-nums">{formatBRL(group.total)}</span>
            </h3>
            <ul className="divide-y divide-zinc-100 text-sm">
              {group.items.map((inv) => {
                const terms = investmentTerms(inv);
                const profit = inv.investedAmount !== null ? inv.balance - inv.investedAmount : null;
                return (
                  <li key={inv.id} className="flex items-baseline gap-3 py-1.5">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate" title={inv.name}>
                        {shortInvestmentName(inv.name)}
                      </span>
                      {terms && <span className="block text-xs text-zinc-500">{terms}</span>}
                    </span>
                    {profit !== null && (
                      <span className="text-xs text-zinc-500 tabular-nums" title="Saldo líquido menos o valor aplicado">
                        {profit >= 0 ? "+" : ""}
                        {formatBRL(profit)}
                      </span>
                    )}
                    <span className="w-28 text-right tabular-nums">{formatBRL(inv.balance)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-zinc-200 px-4 py-3">
      <dt className="text-sm text-zinc-500">{label}</dt>
      <dd className="text-xl tabular-nums">{formatBRL(value)}</dd>
    </div>
  );
}
