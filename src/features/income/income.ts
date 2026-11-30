import { shiftYearMonth, type IsoDate, type YearMonth } from "@/lib/dates";
import { paychecksInMonth, type Paycheck, type PaycheckKind, type Vacation } from "./payroll";

export const PAYCHECK_LABEL: Record<PaycheckKind, string> = {
  salary: "Salário",
  vacation: "Pagamento das férias",
  "thirteenth-first": "13º · 1ª parcela",
  "thirteenth-second": "13º · 2ª parcela",
};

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

/**
 * The paychecks still to come from today to `until`: this month's not paid yet by `deposits`
 * (this month's salary deposits) and the later months' expected ones. One expected before today
 * and not in yet is counted today.
 */
export function upcomingPaychecks(input: {
  gross: number;
  vacations: readonly Vacation[];
  today: IsoDate;
  until: IsoDate;
  deposits: readonly SalaryDeposit[];
}): Paycheck[] {
  const current = input.today.slice(0, 7);
  const out: Paycheck[] = [];
  for (let month = current; month <= input.until.slice(0, 7); month = shiftYearMonth(month, 1)) {
    const expected = paychecksInMonth(input.gross, month, input.vacations);
    const open: Paycheck[] = month === current ? matchPaychecks(expected, input.deposits).paychecks.filter((p) => p.deposit === null) : expected;
    for (const p of open) {
      if (p.date <= input.until) out.push({ kind: p.kind, date: p.date < input.today ? input.today : p.date, amount: p.amount, vacationId: p.vacationId });
    }
  }
  return out;
}
