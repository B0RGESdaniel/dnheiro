/** How far past the average the bar's end sits when the month is still below it. */
const AVERAGE_HEADROOM = 1.25;

/**
 * A category's bar on the Início, in % of the track. A cap is the track's end; without one the
 * average is a tick, and the bar runs past it when the month already spent more than usual.
 * With neither, the bar is relative to the biggest spending shown (`max`).
 */
export function categoryBar(row: { spent: number; cap: number | null; average: number }, max: number): { fill: number; tick: number | null; over: boolean } {
  if (row.cap !== null) {
    return { fill: row.cap > 0 ? Math.min(100, (row.spent / row.cap) * 100) : 100, tick: null, over: row.spent > row.cap };
  }
  if (row.average > 0) {
    const scale = Math.max(row.spent, row.average * AVERAGE_HEADROOM);
    return { fill: (row.spent / scale) * 100, tick: (row.average / scale) * 100, over: false };
  }
  return { fill: max > 0 ? (row.spent / max) * 100 : 0, tick: null, over: false };
}
