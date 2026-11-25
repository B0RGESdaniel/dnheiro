import { nextOnDay } from "@/features/import/bill-dates";
import { addDays, type IsoDate } from "@/lib/dates";

export type CardCycle = { close: IsoDate; due: IsoDate };

/**
 * The card's billing cycles from the open one on: its expected close (or the next closing
 * day from today), then one per month, while the due date is not after `until`.
 */
export function upcomingCycles(
  card: { closingDay: number; dueDay: number; expectedClose: IsoDate | null },
  today: IsoDate,
  until: IsoDate,
): CardCycle[] {
  const cycles: CardCycle[] = [];
  let close = card.expectedClose ?? nextOnDay(addDays(today, -1), card.closingDay);
  for (;;) {
    const due = nextOnDay(close, card.dueDay);
    if (due > until) return cycles;
    cycles.push({ close, due });
    close = nextOnDay(close, card.closingDay);
  }
}
