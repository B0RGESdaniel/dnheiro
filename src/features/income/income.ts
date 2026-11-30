import type { IsoDate, YearMonth } from "@/lib/dates";
import type { Paycheck } from "./payroll";

/** A deposit in the salary category. */
export type SalaryDeposit = { date: IsoDate; amount: number };

export type PaycheckInMonth = Paycheck & {
  /** The deposit that paid it, if it came. */
  deposit: SalaryDeposit | null;
};

/**
 * Pairs the month's expected paychecks with the salary deposits in date order: the first deposit
 * pays the first paycheck, and so on. Deposits beyond the expected ones are left over (a bonus).
 */
export function matchPaychecks(
  expected: readonly Paycheck[],
  deposits: readonly SalaryDeposit[],
): { paychecks: PaycheckInMonth[]; unexpected: SalaryDeposit[] } {
  const byDate = [...deposits].sort((a, b) => a.date.localeCompare(b.date));
  const paychecks = [...expected]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((p, i) => ({ ...p, deposit: byDate[i] ?? null }));
  return { paychecks, unexpected: byDate.slice(expected.length) };
}

/**
 * What the month counts as income: everything received, plus the paychecks still to come. A
 * past month only counts what came in.
 */
export function monthIncome(input: {
  month: YearMonth;
  current: YearMonth;
  received: number;
  paychecks: readonly PaycheckInMonth[];
}): { income: number; pending: number } {
  const pending =
    input.month < input.current ? 0 : input.paychecks.filter((p) => p.deposit === null).reduce((sum, p) => sum + p.amount, 0);
  return { income: input.received + pending, pending };
}
