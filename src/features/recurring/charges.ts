import type { Period } from "./schedule";

export type ChargeLike = { id: string; expectedAmount: number };
export type ChargedOccurrence = { chargeId: string | null; period: Period };

/**
 * One entry per charge of a recurring item, carrying the item's other fields, the charge's amount
 * and the periods that need nothing more from it: the ones where it already has an occurrence,
 * plus the periods the user skipped for the whole item.
 */
export function chargeEntries<T extends { charges: readonly ChargeLike[]; occurrences: readonly ChargedOccurrence[] }>(
  item: T,
  skipped: readonly Period[] = [],
): (Omit<T, "charges" | "occurrences"> & { chargeId: string; expectedAmount: number; settledPeriods: ReadonlySet<Period> })[] {
  const { charges, occurrences, ...rest } = item;
  return charges.map((charge) => ({
    ...rest,
    chargeId: charge.id,
    expectedAmount: charge.expectedAmount,
    settledPeriods: new Set([...occurrences.filter((o) => o.chargeId === charge.id).map((o) => o.period), ...skipped]),
  }));
}

/** What a recurring item expects per period: the sum of its charges. */
export function totalExpected(charges: readonly Pick<ChargeLike, "expectedAmount">[]): number {
  return charges.reduce((sum, c) => sum + c.expectedAmount, 0);
}

/**
 * Which charge each known occurrence pays, per period: the closest amounts pair up first, one
 * occurrence per charge. Null when a period has more occurrences than charges.
 */
export function assignToCharges<T extends { id: string; period: Period; amount: number }>(
  occurrences: readonly T[],
  charges: readonly Pick<ChargeLike, "expectedAmount">[],
): { id: string; period: Period; charge: number }[] | null {
  const byPeriod = new Map<Period, T[]>();
  for (const o of occurrences) byPeriod.set(o.period, [...(byPeriod.get(o.period) ?? []), o]);
  const assigned: { id: string; period: Period; charge: number }[] = [];
  for (const [period, group] of byPeriod) {
    if (group.length > charges.length) return null;
    const pairs = group
      .flatMap((o) => charges.map((c, charge) => ({ o, charge, gap: Math.abs(Math.abs(o.amount) - c.expectedAmount) })))
      .sort((a, b) => a.gap - b.gap);
    const taken = new Set<number>();
    const done = new Set<string>();
    for (const { o, charge } of pairs) {
      if (taken.has(charge) || done.has(o.id)) continue;
      taken.add(charge);
      done.add(o.id);
      assigned.push({ id: o.id, period, charge });
    }
  }
  return assigned;
}
