import { daysBetween } from "@/features/recurring/schedule";
import { addDays, type IsoDate } from "@/lib/dates";

/** A transfer can land up to this many days after (or before) it left. */
export const TRANSFER_MAX_DAYS = 2;

/**
 * Candidates from this date on settle every outflow from `since` on exactly as the whole history
 * would: its inflows are at most TRANSFER_MAX_DAYS away, and the other outflows competing for
 * those inflows at most as many days further.
 */
export function transferWindowStart(since: IsoDate): IsoDate {
  return addDays(since, -2 * TRANSFER_MAX_DAYS);
}

/** A checking-account transaction still free to pair (not a transfer, bill payment or fixed expense). */
export type TransferCandidate = { id: string; accountId: string; date: IsoDate; amount: number };

export type TransferPair = { outflowId: string; inflowId: string };

/** An outflow with more than one possible inflow, or sharing one with another outflow. */
export type TransferReview = { outflowId: string; inflowIds: string[] };

export const pairKey = (outflowId: string, inflowId: string) => `${outflowId}:${inflowId}`;

/**
 * Pairs an outflow with an inflow of the same amount in another account, a couple of days
 * apart. Only one-to-one matches pair automatically; anything else is left for review,
 * since round amounts (R$ 100, R$ 500) easily coincide.
 */
export function matchTransfers(
  candidates: TransferCandidate[],
  rejections: ReadonlySet<string>,
): { pairs: TransferPair[]; review: TransferReview[] } {
  const inflowsByAmount = new Map<number, TransferCandidate[]>();
  for (const c of candidates) {
    if (c.amount > 0) inflowsByAmount.set(c.amount, [...(inflowsByAmount.get(c.amount) ?? []), c]);
  }

  const options = new Map<string, string[]>();
  const takers = new Map<string, number>();
  const outflows = candidates
    .filter((c) => c.amount < 0)
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const out of outflows) {
    const ins = (inflowsByAmount.get(-out.amount) ?? [])
      .filter(
        (inn) =>
          inn.accountId !== out.accountId &&
          Math.abs(daysBetween(out.date, inn.date)) <= TRANSFER_MAX_DAYS &&
          !rejections.has(pairKey(out.id, inn.id)),
      )
      .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
    if (ins.length === 0) continue;
    options.set(out.id, ins.map((i) => i.id));
    for (const inn of ins) takers.set(inn.id, (takers.get(inn.id) ?? 0) + 1);
  }

  const pairs: TransferPair[] = [];
  const review: TransferReview[] = [];
  for (const [outflowId, inflowIds] of options) {
    const [only] = inflowIds;
    if (inflowIds.length === 1 && takers.get(only!) === 1) pairs.push({ outflowId, inflowId: only! });
    else review.push({ outflowId, inflowIds });
  }
  return { pairs, review };
}
