import Link from "next/link";
import { formatYearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { MonthForecast } from "../forecast";

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-red-700" : "text-green-700");

/** One row per future month: income, expenses, what's left and the running total. */
export function ForecastTable({ months }: { months: (MonthForecast & { cumulative: number })[] }) {
  return (
    <table className="w-full text-sm tabular-nums">
      <thead className="text-left text-zinc-500">
        <tr>
          <th className="py-1 font-normal">Mês</th>
          <th className="py-1 text-right font-normal">Entradas</th>
          <th className="py-1 text-right font-normal">Saídas</th>
          <th className="py-1 text-right font-normal">Sobra</th>
          <th className="py-1 text-right font-normal">Acumulado</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-zinc-100">
        {months.map((m) => (
          <tr key={m.month}>
            <td className="py-1.5">
              <Link href={`/?m=${m.month}`} className="capitalize hover:underline">
                {formatYearMonth(m.month)}
              </Link>
            </td>
            <td className="py-1.5 text-right">{formatBRL(m.income.total)}</td>
            <td className="py-1.5 text-right">{formatBRL(m.expense.total)}</td>
            <td className={`py-1.5 text-right ${tone(m.balance)}`}>{signed(m.balance)}</td>
            <td className={`py-1.5 text-right ${tone(m.cumulative)}`}>{signed(m.cumulative)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
