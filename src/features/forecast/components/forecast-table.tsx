import Link from "next/link";
import { formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { CashMonth } from "../cash";
import type { MonthForecast } from "../forecast";

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-red-700" : "text-green-700");

/**
 * One row per future month: income, expenses and the month's result, plus the checking balance
 * projected at its end (cash basis) when there are bank balances.
 */
export function ForecastTable({ months, cash }: { months: MonthForecast[]; cash: CashMonth[] | null }) {
  const balanceOf = new Map(cash?.map((c) => [c.month, c.endBalance]));
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="text-left text-zinc-500">
        <tr>
          <th className="py-1 font-normal">Mês</th>
          <th className="py-1 text-right font-normal">Entradas</th>
          <th className="py-1 text-right font-normal">Saídas</th>
          <th className="py-1 text-right font-normal">Resultado</th>
          {cash && <th className="py-1 text-right font-normal">Saldo projetado</th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {months.map((m) => {
          const balance = balanceOf.get(m.month);
          return (
            <tr key={m.month}>
              <td className="py-1.5">
                <Link href={`/?m=${m.month}`} className="capitalize hover:underline">
                  {formatYearMonth(m.month)}
                </Link>
              </td>
              <td className="py-1.5 text-right">{formatBRL(m.income.total)}</td>
              <td className="py-1.5 text-right">{formatBRL(m.expense.total)}</td>
              <td className={`py-1.5 text-right ${tone(m.balance)}`}>{signed(m.balance)}</td>
              {cash && (
                <td className={`py-1.5 text-right ${balance !== undefined && balance < 0 ? "text-red-700" : ""}`}>
                  {balance === undefined ? "—" : formatBRL(balance)}
                </td>
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
