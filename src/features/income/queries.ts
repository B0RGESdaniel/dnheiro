import "server-only";
import { and, asc, eq, gt, gte, lt } from "drizzle-orm";
import { cache } from "react";
import { db } from "@/db";
import { categories, salarySettings, transactions, vacations } from "@/db/schema";
import { monthRange, type IsoDate, type YearMonth } from "@/lib/dates";
import { matchPaychecks, monthIncome, PAYCHECK_LABEL, upcomingPaychecks, type PaycheckInMonth, type SalaryDeposit } from "./income";
import { paychecksInMonth, type Vacation } from "./payroll";

export type Salary = {
  gross: number;
  category: { id: string; name: string } | null;
  vacations: Vacation[];
};

/** The payroll settings and every vacation, or null when no salary was set. */
export const getSalary = cache(async (): Promise<Salary | null> => {
  const [settings, rows] = await Promise.all([
    db
      .select({ gross: salarySettings.gross, categoryId: categories.id, categoryName: categories.name })
      .from(salarySettings)
      .leftJoin(categories, eq(categories.id, salarySettings.categoryId))
      .limit(1),
    db
      .select({ id: vacations.id, start: vacations.startDate, days: vacations.days, thirteenthAdvance: vacations.thirteenthAdvance })
      .from(vacations)
      .orderBy(asc(vacations.startDate)),
  ]);
  const row = settings[0];
  if (!row) return null;
  return {
    gross: row.gross,
    category: row.categoryId && row.categoryName ? { id: row.categoryId, name: row.categoryName } : null,
    vacations: rows,
  };
});

async function salaryDeposits(categoryId: string, month: YearMonth): Promise<SalaryDeposit[]> {
  const { start, end } = monthRange(month);
  return db
    .select({ date: transactions.date, amount: transactions.amount })
    .from(transactions)
    .where(
      and(
        eq(transactions.categoryId, categoryId),
        gt(transactions.amount, 0),
        eq(transactions.isTransfer, false),
        gte(transactions.date, start),
        lt(transactions.date, end),
      ),
    )
    .orderBy(asc(transactions.date));
}

export type IncomeInMonth = {
  /** Whether a salary (with its category) is set; without one the month counts only what came in. */
  configured: boolean;
  paychecks: PaycheckInMonth[];
  /** Deposits in the salary category beyond the expected paychecks. */
  unexpected: SalaryDeposit[];
  /** Paychecks still to come, counted in the income. */
  pending: number;
  income: number;
};

/** The month's income: what was received (`received`, all inflows) plus the paychecks still to come. */
export async function incomeInMonth(month: YearMonth, current: YearMonth, received: number): Promise<IncomeInMonth> {
  const salary = await getSalary();
  // Without the category the deposits can't be told apart: every paycheck would stay pending.
  if (!salary?.category) return { configured: false, paychecks: [], unexpected: [], pending: 0, income: received };
  const expected = paychecksInMonth(salary.gross, month, salary.vacations);
  const deposits = month <= current ? await salaryDeposits(salary.category.id, month) : [];
  const { paychecks, unexpected } = matchPaychecks(expected, deposits);
  const { income, pending } = monthIncome({ month, current, received, paychecks });
  return { configured: true, paychecks, unexpected, pending, income };
}

/** The paychecks still to come from today to `until`, for the cash flow projection. */
export async function listUpcomingPaychecks(today: IsoDate, until: IsoDate): Promise<{ date: IsoDate; amount: number; label: string }[]> {
  const salary = await getSalary();
  if (!salary?.category) return [];
  const deposits = await salaryDeposits(salary.category.id, today.slice(0, 7));
  return upcomingPaychecks({ gross: salary.gross, vacations: salary.vacations, today, until, deposits }).map((p) => ({
    date: p.date,
    amount: p.amount,
    label: PAYCHECK_LABEL[p.kind],
  }));
}
