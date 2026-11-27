import { median } from "@/features/budget/budget";
import type { CommittedParts } from "@/features/budget/progress";
import type { YearMonth } from "@/lib/dates";

export type ProjectionMethod = "median6" | "avg3" | "none";

export const PROJECTION_METHODS: readonly ProjectionMethod[] = ["median6", "avg3", "none"];

export const METHOD_LABELS: Record<ProjectionMethod, string> = {
  median6: "Mediana de 6 meses",
  avg3: "Média de 3 meses",
  none: "Não projetar",
};

/** Complete months of history behind the estimates. */
export const HISTORY_MONTHS = 6;

/** First month with categorized transactions: uncategorized money before it was left so on purpose and doesn't count. */
export const HISTORY_START: YearMonth = "2026-09";

/** A category's estimate for a month from its monthly nets (oldest first, one per month, zeros included). Signed cents. */
export function estimate(method: ProjectionMethod, history: readonly number[]): number {
  if (method === "none" || history.length === 0) return 0;
  if (method === "median6") return median(history.slice(-6)) ?? 0;
  const last = history.slice(-3);
  return Math.round(last.reduce((a, b) => a + b, 0) / last.length);
}

export type ForecastCategory = {
  /** null: uncategorized money (its history should hold outflows only). */
  id: string | null;
  name: string;
  color: string;
  method: ProjectionMethod;
  history: readonly number[];
};

/** Positive cents. */
/** `note`: where a derived entry comes from ("13º e férias · estimado", "projeto"); stored ones have none. */
export type ForecastItem = { name: string; amount: number; note?: string };

export type ForecastLine = {
  categoryId: string | null;
  name: string;
  color: string;
  /** Positive cents, on top of what is committed in the category. */
  amount: number;
  basis: ProjectionMethod | "cap";
};

export type MonthForecastInput = {
  month: YearMonth;
  categories: readonly ForecastCategory[];
  /** Caps in force in the month, by (top-level) category. */
  caps: ReadonlyMap<string, number>;
  /** For top-level categories without a cap: the sum of their subcategories' caps, as a floor. */
  childCaps?: ReadonlyMap<string, number>;
  /** Fixed expenses and installments expected in the month, by category. */
  committed: ReadonlyMap<string | null, CommittedParts>;
  /** Fixed income expected in the month. */
  recurringIncome: readonly (ForecastItem & { categoryId: string | null })[];
  planned: readonly ForecastItem[];
  /** Debts due in the month: what's left of them. */
  receivable: readonly ForecastItem[];
  payable: readonly ForecastItem[];
  /** Outflows planned by hand and project items expected in the month and not paid yet. */
  plannedExpense: readonly ForecastItem[];
};

export type MonthForecast = {
  month: YearMonth;
  income: {
    total: number;
    categories: ForecastLine[];
    recurring: ForecastItem[];
    planned: ForecastItem[];
    receivable: ForecastItem[];
  };
  expense: {
    total: number;
    fixed: number;
    installments: number;
    categories: ForecastLine[];
    payable: ForecastItem[];
    planned: ForecastItem[];
    /** Known before any estimate: recurring, installments, debts due and planned outflows. */
    committed: number;
  };
  /** income − expense. */
  balance: number;
};

const sum = (items: readonly { amount: number }[]) => items.reduce((total, i) => total + i.amount, 0);
const biggestFirst = (a: { amount: number }, b: { amount: number }) => b.amount - a.amount;

/**
 * A future month's income and expenses. Fixos, installments, planned income, project items and
 * dated debts are known; categories add their estimate only past what is already committed in them, so
 * nothing counts twice: a category projects max(committed, estimate), where the estimate is
 * its cap when it has one, else its history by the category's method.
 */
export function forecastMonth(input: MonthForecastInput): MonthForecast {
  const recurringIn = new Map<string | null, number>();
  for (const r of input.recurringIncome) recurringIn.set(r.categoryId, (recurringIn.get(r.categoryId) ?? 0) + r.amount);

  const incomeLines: ForecastLine[] = [];
  const expenseLines: ForecastLine[] = [];
  for (const category of input.categories) {
    const parts = input.committed.get(category.id);
    const committedOut = parts ? parts.installments + parts.fixed : 0;
    // A cap is day-to-day spending: installments are inside it, recurring items come on top.
    const insideCap = parts ? parts.installments : 0;
    const line = { categoryId: category.id, name: category.name, color: category.color };
    const cap = category.id === null ? undefined : input.caps.get(category.id);
    if (cap !== undefined) {
      const amount = Math.max(cap - insideCap, 0);
      if (amount > 0) expenseLines.push({ ...line, amount, basis: "cap" });
      continue;
    }
    const value = estimate(category.method, category.history);
    const floor = category.id === null ? 0 : (input.childCaps?.get(category.id) ?? 0);
    if (floor > 0 && floor >= -value) {
      const amount = Math.max(floor - insideCap, 0);
      if (amount > 0) expenseLines.push({ ...line, amount, basis: "cap" });
    } else if (value < 0) {
      const amount = Math.max(-value - committedOut, 0);
      if (amount > 0) expenseLines.push({ ...line, amount, basis: category.method });
    } else if (value > 0 && category.id !== null) {
      const amount = Math.max(value - (recurringIn.get(category.id) ?? 0), 0);
      if (amount > 0) incomeLines.push({ ...line, amount, basis: category.method });
    }
  }

  let fixed = 0;
  let installments = 0;
  for (const parts of input.committed.values()) {
    fixed += parts.fixed;
    installments += parts.installments;
  }

  const income = {
    categories: incomeLines.sort(biggestFirst),
    recurring: input.recurringIncome.map(({ name, amount }) => ({ name, amount })),
    planned: [...input.planned],
    receivable: [...input.receivable],
  };
  const incomeTotal = sum(income.categories) + sum(income.recurring) + sum(income.planned) + sum(income.receivable);
  const expense = {
    fixed,
    installments,
    categories: expenseLines.sort(biggestFirst),
    payable: [...input.payable],
    planned: [...input.plannedExpense],
  };
  const committed = fixed + installments + sum(expense.payable) + sum(expense.planned);
  const expenseTotal = committed + sum(expense.categories);

  return {
    month: input.month,
    income: { total: incomeTotal, ...income },
    expense: { total: expenseTotal, ...expense, committed },
    balance: incomeTotal - expenseTotal,
  };
}
