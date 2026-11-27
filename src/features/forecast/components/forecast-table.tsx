import Link from "next/link";
import type { ReactNode } from "react";
import { formatYearMonth, type YearMonth } from "@/lib/dates";
import { formatBRL } from "@/lib/money";
import type { CashMonth } from "../cash";
import type { MonthForecast } from "../forecast";

const signed = (cents: number) => `${cents > 0 ? "+" : ""}${formatBRL(cents)}`;
const tone = (cents: number) => (cents < 0 ? "text-negative" : "text-positive");

/** "dez/26". */
const shortMonth = (month: YearMonth) => {
  const label = formatYearMonth(month);
  return `${label.slice(0, 3)}/${month.slice(2, 4)}`;
};

/**
 * The months ahead side by side, one column each: income, expenses and the month's result,
 * plus the checking balance projected at its end (cash basis) when there are bank balances.
 * Scrolls sideways on narrow screens.
 */
export function ForecastTable({ months, cash }: { months: MonthForecast[]; cash: CashMonth[] | null }) {
  const balanceOf = new Map(cash?.map((c) => [c.month, c.endBalance]));
  const row = (label: string, cell: (m: MonthForecast) => ReactNode, className = "") => (
    <tr className={className}>
      <th scope="row" className="sticky left-0 bg-background py-1.5 pr-4 text-left font-normal whitespace-nowrap text-muted-foreground">
        {label}
      </th>
      {months.map((m) => (
        <td key={m.month} className="px-2 py-1.5 text-right whitespace-nowrap">
          {cell(m)}
        </td>
      ))}
    </tr>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm tabular-nums">
        <thead>
          <tr>
            <th className="sticky left-0 bg-background" />
            {months.map((m) => (
              <th key={m.month} scope="col" className="px-2 py-1 text-right font-medium">
                <Link href={`/?m=${m.month}`} className="hover:underline" title={formatYearMonth(m.month)}>
                  {shortMonth(m.month)}
                </Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-divider">
          {row("Entradas", (m) => formatBRL(m.income.total))}
          {row("Saídas", (m) => formatBRL(m.expense.total))}
          {row("Resultado", (m) => <span className={tone(m.balance)}>{signed(m.balance)}</span>)}
          {cash &&
            row(
              "Saldo projetado",
              (m) => {
                const balance = balanceOf.get(m.month);
                return balance === undefined ? "—" : <span className={balance < 0 ? "text-negative" : ""}>{formatBRL(balance)}</span>;
              },
              "font-medium",
            )}
        </tbody>
      </table>
    </div>
  );
}
