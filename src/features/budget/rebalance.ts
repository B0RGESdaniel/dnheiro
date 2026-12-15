import type { CategoryMonth } from "./month";

/** A category whose budget the rebalance changes. Cents. */
export type RebalanceLine = {
  categoryId: string;
  name: string;
  color: string;
  spent: number;
  budget: number;
  suggested: number;
};

const REAIS = 100;

/**
 * Splits `total` cents in proportion to `weights`, none past its cap (Σ caps ≥ total). Whole reais
 * when `total` is whole reais and the caps allow it, by largest remainder; any rest in cents.
 */
export function allocate(total: number, weights: readonly number[], caps: readonly number[]): number[] {
  const weightSum = weights.reduce((a, b) => a + b, 0);
  if (total <= 0 || weightSum <= 0) return weights.map(() => 0);
  const unit = total % REAIS === 0 ? REAIS : 1;
  const units = total / unit;
  const exact = weights.map((w) => (units * w) / weightSum);
  const shares = exact.map((e, i) => Math.min(Math.floor(e), Math.floor(caps[i]! / unit)) * unit);
  let rest = total - shares.reduce((a, b) => a + b, 0);
  const order = exact.map((e, i) => i).sort((a, b) => exact[b]! - Math.floor(exact[b]!) - (exact[a]! - Math.floor(exact[a]!)));
  // Whole units to the largest remainders that have room, then cents to whoever still has room.
  for (const step of unit === 1 ? [1] : [unit, 1]) {
    let gave = true;
    while (rest >= step && gave) {
      gave = false;
      for (const i of order) {
        if (rest < step) break;
        if (shares[i]! + step <= caps[i]!) {
          shares[i]! += step;
          rest -= step;
          gave = true;
        }
      }
    }
  }
  return shares;
}

const ceilReais = (cents: number) => Math.ceil(cents / REAIS) * REAIS;

/**
 * Covers the month's overspending with what the other budgeted categories have left, keeping the
 * total budget. The overspent rise to their spending (in whole reais), and the ones with room give
 * it up in proportion to their room; when the room is not enough, it all goes to the overspent in
 * proportion to their excess. Only categories with a budget take part. Returns the lines that
 * change: the overspent first, by excess.
 */
export function suggestRebalance(categories: readonly CategoryMonth[]): RebalanceLine[] {
  const budgeted = categories.flatMap((c) => (c.budget && c.budget.amount > 0 ? [{ c, budget: c.budget.amount }] : []));
  const over = budgeted.filter(({ c, budget }) => c.spent > budget);
  const room = budgeted.filter(({ c, budget }) => budget - Math.max(c.spent, 0) > 0);
  if (over.length === 0 || room.length === 0) return [];

  const excess = over.map(({ c, budget }) => ceilReais(c.spent - budget));
  const left = room.map(({ c, budget }) => budget - Math.max(c.spent, 0));
  const needed = excess.reduce((a, b) => a + b, 0);
  const available = left.reduce((a, b) => a + b, 0);

  const raises = needed <= available ? excess : allocate(available, excess, excess);
  const moved = Math.min(needed, available);
  const cuts = allocate(moved, left, left);

  const line = ({ c, budget }: (typeof budgeted)[number], suggested: number): RebalanceLine => ({
    categoryId: c.id,
    name: c.name,
    color: c.color,
    spent: c.spent,
    budget,
    suggested,
  });
  const raised = over.map((o, i) => ({ line: line(o, o.budget + raises[i]!), by: excess[i]! })).sort((a, b) => b.by - a.by);
  const cut = room.map((r, i) => line(r, r.budget - cuts[i]!)).filter((l) => l.suggested !== l.budget).sort((a, b) => b.budget - b.suggested - (a.budget - a.suggested));
  return [...raised.map((r) => r.line).filter((l) => l.suggested !== l.budget), ...cut];
}
