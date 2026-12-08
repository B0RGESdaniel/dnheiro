/** How far past the average the bar's end sits when the month is still below it. */
const AVERAGE_HEADROOM = 1.25;
/** From this share of the cap the bar warns (orange) before going over (red). */
const NEAR_CAP = 0.85;

export type BudgetStatus = "under" | "near" | "over";

/** Spending against a cap: over it, from 85% up to it, or below. */
export function budgetStatus(spent: number, cap: number): BudgetStatus {
  if (spent > cap) return "over";
  return spent >= cap * NEAR_CAP ? "near" : "under";
}

/**
 * A category's bar on the Início, in % of the track. A cap is the track's end; without one the
 * average is a tick, and the bar runs past it when the month already spent more than usual.
 * With neither, the bar is relative to the biggest spending shown (`max`). `near` is from 85% of the cap up to it.
 */
export function categoryBar(
  row: { spent: number; cap: number | null; average: number },
  max: number,
): { fill: number; tick: number | null; over: boolean; near: boolean } {
  if (row.cap !== null) {
    const status = budgetStatus(row.spent, row.cap);
    return {
      fill: row.cap > 0 ? Math.min(100, (row.spent / row.cap) * 100) : 100,
      tick: null,
      over: status === "over",
      near: status === "near",
    };
  }
  if (row.average > 0) {
    const scale = Math.max(row.spent, row.average * AVERAGE_HEADROOM);
    return { fill: (row.spent / scale) * 100, tick: (row.average / scale) * 100, over: false, near: false };
  }
  return { fill: max > 0 ? (row.spent / max) * 100 : 0, tick: null, over: false, near: false };
}
