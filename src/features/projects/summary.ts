import type { YearMonth } from "@/lib/dates";

/** A project's non-transfer transactions in one month, as summed by the database. */
export type ProjectMonthRow = { projectId: string; month: YearMonth; income: number; expense: number; count: number };

/** Cents: income positive, expense negative, net = income + expense. */
export type Totals = { income: number; expense: number; net: number; count: number };

export type ProjectSummary = Totals & {
  /** Newest first; only months with transactions. */
  months: (Totals & { month: YearMonth })[];
  first: YearMonth | null;
  last: YearMonth | null;
};

const EMPTY: ProjectSummary = { income: 0, expense: 0, net: 0, count: 0, months: [], first: null, last: null };

/** Project id → its totals and month-by-month breakdown. Projects with no rows are absent. */
export function summarizeProjects(rows: ProjectMonthRow[]): Map<string, ProjectSummary> {
  const out = new Map<string, ProjectSummary>();
  for (const { projectId, month, income, expense, count } of rows) {
    const s = out.get(projectId) ?? { ...EMPTY, months: [] };
    s.income += income;
    s.expense += expense;
    s.net += income + expense;
    s.count += count;
    s.months.push({ month, income, expense, net: income + expense, count });
    out.set(projectId, s);
  }
  for (const s of out.values()) {
    s.months.sort((a, b) => b.month.localeCompare(a.month));
    s.last = s.months[0]?.month ?? null;
    s.first = s.months.at(-1)?.month ?? null;
  }
  return out;
}

export function emptySummary(): ProjectSummary {
  return { ...EMPTY, months: [] };
}
