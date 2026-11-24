import type { IsoDate } from "@/lib/dates";

/**
 * Each period of an account belongs to one origin. Rows on or before the other origin's
 * latest date are dropped, so a CSV import after Open Finance (or vice versa) never
 * duplicates what is already there.
 */
export function splitByCutover<T extends { date: IsoDate }>(
  rows: T[],
  cutover: IsoDate | null,
): { kept: T[]; skipped: number } {
  if (!cutover) return { kept: rows, skipped: 0 };
  const kept = rows.filter((r) => r.date > cutover);
  return { kept, skipped: rows.length - kept.length };
}
