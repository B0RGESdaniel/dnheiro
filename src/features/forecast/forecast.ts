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
export type ForecastItem = { name: string; amount: number };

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
  /** Project items expected in the month and not paid yet. */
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
  const expenseTotal = fixed + installments + sum(expense.categories) + sum(expense.payable) + sum(expense.planned);

  return {
    month: input.month,
    income: { total: incomeTotal, ...income },
    expense: { total: expenseTotal, ...expense },
    balance: incomeTotal - expenseTotal,
  };
}

/** Each month's balance plus the running total from the first one. */
export function accumulate(forecasts: readonly MonthForecast[]): (MonthForecast & { cumulative: number })[] {
  let cumulative = 0;
  return forecasts.map((f) => ({ ...f, cumulative: (cumulative += f.balance) }));
}

/**
 * The 13th salary and the vacation third of a year, from a monthly net salary: the 13th in
 * halves in November and December, the third (1/3 of the salary) in the vacation month.
 * Net amounts are approximations: taxes come off the second half and the vacation pay.
 */
export function salaryExtras(input: { salary: number; year: number; vacationMonth: number | null }): (ForecastItem & { month: YearMonth })[] {
  const first = Math.round(input.salary / 2);
  const extras = [
    { month: `${input.year}-11`, name: "13º salário (1ª parcela)", amount: first },
    { month: `${input.year}-12`, name: "13º salário (2ª parcela)", amount: input.salary - first },
  ];
  if (input.vacationMonth !== null) {
    extras.push({
      month: `${input.year}-${String(input.vacationMonth).padStart(2, "0")}`,
      name: "1/3 de férias",
      amount: Math.round(input.salary / 3),
    });
  }
  return extras.filter((e) => e.amount > 0).sort((a, b) => a.month.localeCompare(b.month));
}
