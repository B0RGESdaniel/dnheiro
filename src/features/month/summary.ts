export type CategoryTotalsRow = {
  categoryId: string | null;
  /** Sum of positive amounts (cents), transfers excluded. */
  inflow: number;
  /** Sum of negative amounts (cents, ≤ 0), transfers excluded. */
  outflow: number;
};

export type CategoryInfo = { id: string; name: string; color: string; parentId?: string | null };

export type CategoryShare = {
  categoryId: string | null;
  name: string;
  color: string | null;
  /** Positive cents. */
  amount: number;
  /** 0–1, relative to the list total (for a subcategory, to its parent's amount). */
  share: number;
  /**
   * Top-level categories: their subcategories on the same side, biggest first. The parent's
   * amount is the whole family's; what's left beyond the children is its own.
   */
  children: CategoryShare[];
};

type Item = Omit<CategoryShare, "share" | "children"> & { children?: Omit<CategoryShare, "share" | "children">[] };

export type MonthSummary = {
  income: number;
  expense: number;
  balance: number;
  spending: CategoryShare[];
  earnings: CategoryShare[];
};

const UNCATEGORIZED_NAME = "Sem categoria";

function withShares(items: Item[], total = items.reduce((sum, i) => sum + i.amount, 0)): CategoryShare[] {
  return items
    .filter((i) => i.amount > 0)
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name, "pt-BR"))
    .map(({ children, ...i }) => ({ ...i, share: total > 0 ? i.amount / total : 0, children: withShares(children ?? [], i.amount) }));
}

/**
 * Categories are neutral: each one's net (inflow + outflow) decides where it shows up,
 * so a refund in "Alimentação" lowers that category's spending. A top-level category counts
 * its subcategories: the family's net places it, and the subcategories on the same side are
 * listed under it. Uncategorized money has no shared meaning, so its outflows and inflows are
 * listed separately.
 */
export function summarizeMonth(rows: CategoryTotalsRow[], categories: CategoryInfo[]): MonthSummary {
  const byId = new Map(categories.map((c) => [c.id, c]));
  const spending: Item[] = [];
  const earnings: Item[] = [];
  let income = 0;
  let expense = 0;
  const info = (id: string) => {
    const category = byId.get(id);
    return { categoryId: id, name: category?.name ?? "?", color: category?.color ?? null };
  };
  // Own nets of each top-level category's members (itself included).
  const families = new Map<string, Map<string, number>>();

  for (const row of rows) {
    income += row.inflow;
    expense += row.outflow;

    if (row.categoryId === null) {
      spending.push({ categoryId: null, name: UNCATEGORIZED_NAME, color: null, amount: -row.outflow });
      earnings.push({ categoryId: null, name: UNCATEGORIZED_NAME, color: null, amount: row.inflow });
      continue;
    }
    const parentId = byId.get(row.categoryId)?.parentId;
    const root = parentId && byId.has(parentId) ? parentId : row.categoryId;
    const members = families.get(root) ?? new Map<string, number>();
    members.set(row.categoryId, (members.get(row.categoryId) ?? 0) + row.inflow + row.outflow);
    families.set(root, members);
  }

  for (const [root, members] of families) {
    const net = [...members.values()].reduce((a, b) => a + b, 0);
    const side = Math.sign(net);
    if (side === 0) continue;
    const children = [...members]
      .filter(([id, own]) => id !== root && Math.sign(own) === side)
      .map(([id, own]) => ({ ...info(id), amount: Math.abs(own) }));
    (side < 0 ? spending : earnings).push({ ...info(root), amount: Math.abs(net), children });
  }

  return { income, expense, balance: income + expense, spending: withShares(spending), earnings: withShares(earnings) };
}
