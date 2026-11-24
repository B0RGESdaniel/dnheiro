export type CategoryTotalsRow = {
  categoryId: string | null;
  /** Sum of positive amounts (cents), transfers excluded. */
  inflow: number;
  /** Sum of negative amounts (cents, ≤ 0), transfers excluded. */
  outflow: number;
};

export type CategoryInfo = { id: string; name: string; color: string };

export type CategoryShare = {
  categoryId: string | null;
  name: string;
  color: string | null;
  /** Positive cents. */
  amount: number;
  /** 0–1, relative to the list total. */
  share: number;
};

export type MonthSummary = {
  income: number;
  expense: number;
  balance: number;
  spending: CategoryShare[];
  earnings: CategoryShare[];
};

const UNCATEGORIZED_NAME = "Sem categoria";

function withShares(items: Omit<CategoryShare, "share">[]): CategoryShare[] {
  const total = items.reduce((sum, i) => sum + i.amount, 0);
  return items
    .filter((i) => i.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "pt-BR"))
    .map((i) => ({ ...i, share: total > 0 ? i.amount / total : 0 }));
}

/**
 * Categories are neutral: each one's net (inflow + outflow) decides where it shows up,
 * so a refund in "Alimentação" lowers that category's spending. Uncategorized money has
 * no shared meaning, so its outflows and inflows are listed separately.
 */
export function summarizeMonth(rows: CategoryTotalsRow[], categories: CategoryInfo[]): MonthSummary {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const spending: Omit<CategoryShare, "share">[] = [];
  const earnings: Omit<CategoryShare, "share">[] = [];
  let income = 0;
  let expense = 0;

  for (const row of rows) {
    income += row.inflow;
    expense += row.outflow;

    if (row.categoryId === null) {
      spending.push({ categoryId: null, name: UNCATEGORIZED_NAME, color: null, amount: -row.outflow });
      earnings.push({ categoryId: null, name: UNCATEGORIZED_NAME, color: null, amount: row.inflow });
      continue;
    }

    const category = byId.get(row.categoryId);
    const base = { categoryId: row.categoryId, name: category?.name ?? "?", color: category?.color ?? null };
    const net = row.inflow + row.outflow;
    if (net < 0) spending.push({ ...base, amount: -net });
    else if (net > 0) earnings.push({ ...base, amount: net });
  }

  return { income, expense, balance: income + expense, spending: withShares(spending), earnings: withShares(earnings) };
}
