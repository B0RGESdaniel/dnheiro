import Link from "next/link";
import { Suspense } from "react";
import {
  DIMENSION_LABELS,
  diversification,
  incomeSince,
  monthlyHistory,
  type Dimension,
  type MonthRow,
} from "@/features/investments/investments";
import { listDayTotals, listMovements } from "@/features/investments/queries";
import { groupInvestments, investmentTerms, shortInvestmentName } from "@/features/net-worth/net-worth";
import { listInvestments } from "@/features/net-worth/queries";
import { AllocationEditor } from "@/features/reserves/components/allocation-editor";
import { listInvestmentChoices, listReserveOptions } from "@/features/reserves/queries";
import {
  addMonths,
  currentYearMonth,
  formatDateTime,
  formatIsoDate,
  formatYearMonth,
  shiftYearMonth,
  todayInSaoPaulo,
} from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import { requireSession } from "@/lib/session";

/** Months in the month-by-month table. */
const HISTORY_MONTHS = 12;
const DIMENSIONS = Object.keys(DIMENSION_LABELS) as Dimension[];

export default function InvestmentsPage({ searchParams }: PageProps<"/investments">) {
  return (
    <Suspense fallback={<p className="text-sm text-zinc-500">Carregando…</p>}>
      <InvestmentsView searchParams={searchParams} />
    </Suspense>
  );
}

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-red-700" : cents > 0 ? "text-green-700" : "");

async function InvestmentsView({ searchParams }: Pick<PageProps<"/investments">, "searchParams">) {
  await requireSession();
  const { by } = await searchParams;
  const dimension: Dimension = DIMENSIONS.includes(by as Dimension) ? (by as Dimension) : "class";
  const [holdings, movements, days, choices, reserves] = await Promise.all([
    listInvestments(),
    listMovements(),
    listDayTotals(),
    listInvestmentChoices(),
    listReserveOptions(),
  ]);
  const choiceById = new Map(choices.map((c) => [c.id, c]));

  const current = currentYearMonth();
  const first = movements[0]?.date.slice(0, 7) ?? current;
  const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => shiftYearMonth(current, -i)).filter((m) => m >= first);
  const history = monthlyHistory({ months, movements, days });
  const now = history[0];
  const groups = groupInvestments(holdings);
  const total = groups.reduce((s, g) => s + g.total, 0);
  const income12 = incomeSince(movements, addMonths(todayInSaoPaulo(), -12));
  const updatedAt = holdings.reduce<Date | null>((d, i) => (!d || i.updatedAt > d ? i.updatedAt : d), null);

  return (
    <div className="space-y-10">
      <section aria-label="Resumo" className="space-y-2">
        <h1 className="text-sm font-medium text-zinc-500">Investimentos</h1>
        <p className="text-4xl font-semibold tabular-nums">{formatBRL(total)}</p>
        {now && (
          <p className="text-sm text-zinc-600">
            Em {formatYearMonth(current)}:{" "}
            {now.growth !== null ? (
              <span className={tone(now.growth)}>rendimento {signed(now.growth)}</span>
            ) : (
              "rendimento ainda sem medida"
            )}
            {now.growthSince && <> desde {formatIsoDate(now.growthSince)}</>} · proventos {formatBRL(now.income)}
            {now.buys > 0 && <> · aportes {formatBRL(now.buys)}</>}
            {now.sells > 0 && <> · resgates {formatBRL(now.sells)}</>}
          </p>
        )}
        <p className="text-xs text-zinc-500">
          Saldos líquidos de impostos da última sincronização{updatedAt && <> ({formatDateTime(updatedAt)})</>}.{" "}
          <Link href="/data" className="underline">
            Sincronizar
          </Link>
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-semibold">Mês a mês</h2>
        {history.length === 0 ? (
          <p className="text-sm text-zinc-500">Nenhuma movimentação ainda. Elas vêm do Open Finance ao sincronizar.</p>
        ) : (
          <HistoryTable rows={history} />
        )}
        <p className="text-xs text-zinc-500">
          Rendimento é a variação do saldo sem os aportes e resgates: o quanto os investimentos renderam sozinhos. Ele só
          aparece a partir do primeiro saldo gravado; proventos (FII, juros) caem na conta e ficam à parte.
        </p>
      </section>

      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="flex-1 text-lg font-semibold">Diversificação</h2>
          <nav className="flex gap-1 text-sm" aria-label="Dividir por">
            {DIMENSIONS.map((d) => (
              <Link
                key={d}
                href={d === "class" ? "/investments" : `/investments?by=${d}`}
                className={`rounded px-2 py-0.5 ${d === dimension ? "bg-zinc-900 text-white" : "text-zinc-600 hover:bg-zinc-100"}`}
              >
                {DIMENSION_LABELS[d]}
              </Link>
            ))}
          </nav>
        </div>
        <ul className="space-y-1.5 text-sm">
          {diversification(holdings, dimension).map((slice) => (
            <li key={slice.label} className="grid grid-cols-[10rem_1fr_3rem_7rem] items-center gap-3">
              <span className="truncate" title={slice.label}>
                {slice.label} <span className="text-xs text-zinc-500">({slice.count})</span>
              </span>
              <span className="h-2 rounded-full bg-zinc-100">
                <span className="block h-2 rounded-full bg-zinc-700" style={{ width: `${slice.share * 100}%` }} />
              </span>
              <span className="text-right tabular-nums">{Math.round(slice.share * 100)}%</span>
              <span className="text-right tabular-nums">{formatBRL(slice.total)}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-4">
        <h2 className="text-lg font-semibold">Ativos</h2>
        {reserves.length > 0 && (
          <p className="text-sm text-zinc-500">
            Diga de qual reserva é cada ativo, inteiro ou em parte. Cada depósito numa caixinha vira um CDB separado, sem o
            nome da caixinha; os novos aparecem no Inbox.{" "}
            <Link href="/reserves" className="underline">
              Reservas
            </Link>
          </p>
        )}
        {groups.length === 0 && <p className="text-sm text-zinc-500">Nenhum investimento com saldo.</p>}
        {groups.map((group) => (
          <div key={group.label} className="space-y-1">
            <h3 className="flex justify-between border-b border-zinc-200 pb-1 text-sm font-medium">
              <span>{group.label}</span>
              <span className="tabular-nums">{formatBRL(group.total)}</span>
            </h3>
            <ul className="divide-y divide-zinc-100 text-sm">
              {group.items.map((inv) => {
                const terms = investmentTerms(inv);
                const profit = inv.investedAmount ? inv.balance - inv.investedAmount : null;
                const income = income12.get(inv.externalId) ?? 0;
                const choice = choiceById.get(inv.id);
                return (
                  <li key={inv.id} className="space-y-1 py-1.5">
                    <div className="flex items-baseline gap-3">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate" title={inv.name}>
                          {shortInvestmentName(inv.name)}
                        </span>
                        {terms && <span className="block text-xs text-zinc-500">{terms}</span>}
                      </span>
                      {profit !== null && (
                        <span className={`text-xs tabular-nums ${tone(profit)}`} title="Saldo líquido menos o valor aplicado">
                          {signed(profit)} desde a compra
                        </span>
                      )}
                      {income > 0 && (
                        <span className="text-xs text-zinc-500 tabular-nums">proventos 12m {formatBRL(income)}</span>
                      )}
                      <span className="w-28 text-right tabular-nums">{formatBRL(inv.balance)}</span>
                    </div>
                    {choice && reserves.length > 0 && <AllocationEditor investment={choice} reserves={reserves} />}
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

function HistoryTable({ rows }: { rows: MonthRow[] }) {
  const cell = (cents: number) => (cents === 0 ? <span className="text-zinc-400">—</span> : formatBRL(cents));
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="text-left text-zinc-500">
        <tr>
          <th className="py-1 font-normal">Mês</th>
          <th className="py-1 text-right font-normal">Aportes</th>
          <th className="py-1 text-right font-normal">Resgates</th>
          <th className="py-1 text-right font-normal">Proventos</th>
          <th className="py-1 text-right font-normal">Rendimento</th>
          <th className="py-1 text-right font-normal">Saldo no fim</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {rows.map((r) => (
          <tr key={r.month}>
            <td className="py-1.5 capitalize">{formatYearMonth(r.month)}</td>
            <td className="py-1.5 text-right">{cell(r.buys)}</td>
            <td className="py-1.5 text-right">{cell(r.sells)}</td>
            <td className="py-1.5 text-right">{cell(r.income)}</td>
            <td className={`py-1.5 text-right ${r.growth === null ? "" : tone(r.growth)}`}>
              {r.growth === null ? <span className="text-zinc-400">—</span> : signed(r.growth)}
              {r.growthSince && <span className="block text-xs text-zinc-500">desde {formatIsoDate(r.growthSince)}</span>}
            </td>
            <td className="py-1.5 text-right">{r.endBalance === null ? <span className="text-zinc-400">—</span> : formatBRL(r.endBalance)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
