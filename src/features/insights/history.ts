import { monthsBetween, shiftYearMonth, type YearMonth } from "@/lib/dates";

export const HISTORY_PRESETS = ["3m", "6m", "12m", "ytd"] as const;
export type HistoryPreset = (typeof HISTORY_PRESETS)[number];
export type HistoryComparison = "prev" | "yoy";

/** Closed months only: the current one is still happening and lives in Projeções. */
export type HistoryWindow = { from: YearMonth; to: YearMonth };

export function isHistoryPreset(value: string): value is HistoryPreset {
  return (HISTORY_PRESETS as readonly string[]).includes(value);
}

/** Every month from `from` to `to`, both included. */
export function monthsOf({ from, to }: HistoryWindow): YearMonth[] {
  const months: YearMonth[] = [];
  for (let m = from; m <= to; m = shiftYearMonth(m, 1)) months.push(m);
  return months;
}

/** The preset's closed months, ending last month; null when there is none yet (ytd in January). */
export function presetWindow(preset: HistoryPreset, current: YearMonth): HistoryWindow | null {
  const to = shiftYearMonth(current, -1);
  if (preset === "ytd") {
    const from = `${current.slice(0, 4)}-01`;
    return from <= to ? { from, to } : null;
  }
  const count = preset === "3m" ? 3 : preset === "6m" ? 6 : 12;
  return { from: shiftYearMonth(to, -(count - 1)), to };
}

/** A custom range, ordered and clamped to closed months; null when nothing is left. */
export function customWindow(from: YearMonth, to: YearMonth, current: YearMonth): HistoryWindow | null {
  const [a, b] = from <= to ? [from, to] : [to, from];
  const last = shiftYearMonth(current, -1);
  const end = b > last ? last : b;
  return a <= end ? { from: a, to: end } : null;
}

/** The equal window right before, or the same months a year before. */
export function comparisonWindow(window: HistoryWindow, kind: HistoryComparison): HistoryWindow {
  const shift = kind === "yoy" ? -12 : -(monthsBetween(window.from, window.to) + 1);
  return { from: shiftYearMonth(window.from, shift), to: shiftYearMonth(window.to, shift) };
}

/** Where spending goes in the stacked chart: a group, the ungrouped categories, or no category. */
export const UNGROUPED = "ungrouped";
export const UNCATEGORIZED = "uncategorized";

export type CompositionKind = "installments" | "recurring" | "other";

/** One month's regular money of one category and kind (signed cents, the owner's part). */
export type SpendingRow = { month: YearMonth; categoryId: string | null; kind: CompositionKind; net: number };

export type HistoryCategory = { id: string; groupId: string | null; excluded: boolean };

export type MonthFacts = {
  month: YearMonth;
  /** Cash basis: the month's income transactions. */
  income: number;
  /** Accrual, as the budget's `spent`: −net of the regular transactions out of excluded categories. */
  spent: number;
  /** Spending by group id, UNGROUPED or UNCATEGORIZED; adds up to `spent`. */
  byGroup: Map<string, number>;
  /** Mutually exclusive; adds up to `spent`. */
  composition: Record<CompositionKind, number>;
  /** Net deposits into investments (buys − sells). Never spending. */
  invested: number;
  /** The "other" slice (not installment, not recurring) by category (null = none). */
  variableByCategory: Map<string | null, number>;
};

/**
 * Each month's facts from the raw sums: spending on the budget's basis (excluded categories out,
 * refunds lowering their category), split by group and by kind; income and deposits beside it.
 */
export function buildMonthFacts(input: {
  months: readonly YearMonth[];
  spending: readonly SpendingRow[];
  income: ReadonlyMap<YearMonth, number>;
  invested: ReadonlyMap<YearMonth, number>;
  categories: readonly HistoryCategory[];
  groupIds: ReadonlySet<string>;
}): MonthFacts[] {
  const byId = new Map(input.categories.map((c) => [c.id, c]));
  const facts = new Map<YearMonth, MonthFacts>(
    input.months.map((month) => [
      month,
      {
        month,
        income: input.income.get(month) ?? 0,
        spent: 0,
        byGroup: new Map(),
        composition: { installments: 0, recurring: 0, other: 0 },
        invested: input.invested.get(month) ?? 0,
        variableByCategory: new Map(),
      },
    ]),
  );
  for (const row of input.spending) {
    const f = facts.get(row.month);
    if (!f) continue;
    const category = row.categoryId ? byId.get(row.categoryId) : undefined;
    if (category?.excluded) continue;
    // A category deleted meanwhile reads as no category, as its transactions do.
    const key = !category ? UNCATEGORIZED : category.groupId && input.groupIds.has(category.groupId) ? category.groupId : UNGROUPED;
    const spent = -row.net;
    f.spent += spent;
    f.byGroup.set(key, (f.byGroup.get(key) ?? 0) + spent);
    f.composition[row.kind] += spent;
    if (row.kind === "other") {
      const id = category ? category.id : null;
      f.variableByCategory.set(id, (f.variableByCategory.get(id) ?? 0) + spent);
    }
  }
  return [...facts.values()];
}

export type Delta = { amount: number; pct: number | null };

/** The change from `before` to `now`, in cents and in percent (null when `before` is not positive). */
export function delta(now: number, before: number): Delta {
  return { amount: now - before, pct: before > 0 ? ((now - before) / before) * 100 : null };
}

export type WindowSummary = {
  months: number;
  income: number;
  spent: number;
  result: number;
  /** Cumulative result ÷ cumulative income, never the mean of the monthly rates; null without income. */
  savingsRate: number | null;
  invested: number;
  byGroup: Map<string, number>;
  composition: Record<CompositionKind, number>;
};

export function summarize(facts: readonly MonthFacts[]): WindowSummary {
  const byGroup = new Map<string, number>();
  const composition: Record<CompositionKind, number> = { installments: 0, recurring: 0, other: 0 };
  let income = 0;
  let spent = 0;
  let invested = 0;
  for (const f of facts) {
    income += f.income;
    spent += f.spent;
    invested += f.invested;
    for (const [k, v] of f.byGroup) byGroup.set(k, (byGroup.get(k) ?? 0) + v);
    for (const k of Object.keys(composition) as CompositionKind[]) composition[k] += f.composition[k];
  }
  const result = income - spent;
  return { months: facts.length, income, spent, result, savingsRate: savingsRate(result, income), invested, byGroup, composition };
}

export function savingsRate(result: number, income: number): number | null {
  return income > 0 ? (result / income) * 100 : null;
}

/** Each month's result and the running total over the window. */
export function resultSeries(facts: readonly MonthFacts[]): { month: YearMonth; result: number; cumulative: number }[] {
  let cumulative = 0;
  return facts.map((f) => {
    const result = f.income - f.spent;
    cumulative += result;
    return { month: f.month, result, cumulative };
  });
}

export type GroupDriver = { key: string; now: number; before: number; change: Delta };

/**
 * The groups whose spending moved the most between two windows of the same length, biggest
 * change first. Only meaningful when both windows are categorized: the caller checks that.
 */
export function groupDrivers(now: ReadonlyMap<string, number>, before: ReadonlyMap<string, number>, limit: number): GroupDriver[] {
  const keys = new Set([...now.keys(), ...before.keys()]);
  keys.delete(UNCATEGORIZED);
  return [...keys]
    .map((key) => {
      const a = now.get(key) ?? 0;
      const b = before.get(key) ?? 0;
      return { key, now: a, before: b, change: delta(a, b) };
    })
    .filter((d) => d.change.amount !== 0)
    .sort((x, y) => Math.abs(y.change.amount) - Math.abs(x.change.amount))
    .slice(0, limit);
}
