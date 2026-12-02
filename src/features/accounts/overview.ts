import { upcomingCycles } from "@/features/bills/cycles";
import { addMonths, type IsoDate } from "@/lib/dates";

/** Next date (from today on) that falls on `day`, clamped to the month's length. */
export function nextOnDayOfMonth(today: IsoDate, day: number): IsoDate {
  const pick = (year: number, month: number) => {
    const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return `${year}-${String(month).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
  };
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const thisMonth = pick(year, month);
  if (thisMonth >= today) return thisMonth;
  return month === 12 ? pick(year + 1, 1) : pick(year, month + 1);
}

export type UnpaidBill = { id: string; dueDate: IsoDate; owed: number; overdue: boolean };

type CardDays = { closingDay: number | null; dueDay: number | null; expectedClose: IsoDate | null };

/** When the open bill is due: the first cycle from its expected close; null without the card's days. */
export function openBillDue(card: CardDays, today: IsoDate): IsoDate | null {
  if (!card.closingDay || !card.dueDay) return null;
  const [cycle] = upcomingCycles({ closingDay: card.closingDay, dueDay: card.dueDay, expectedClose: card.expectedClose }, today, addMonths(today, 3));
  return cycle?.due ?? null;
}

type CardBills = { openAmount: number; unpaid: UnpaidBill[] };

/** What is left to pay on a card: the open bill plus what the closed ones still owe. */
export function cardToPay(card: CardBills): number {
  return card.openAmount + card.unpaid.reduce((sum, bill) => sum + bill.owed, 0);
}

export type CardHeadline = { amount: number; due: IsoDate | null; status: "open" | "closed" | "overdue" };

/** The bill a card shows in one line: the first closed bill still owed, else the open one. */
export function cardHeadline(card: CardDays & CardBills, today: IsoDate): CardHeadline {
  const closed = card.unpaid[0];
  if (closed) return { amount: closed.owed, due: closed.dueDate, status: closed.overdue ? "overdue" : "closed" };
  return { amount: card.openAmount, due: openBillDue(card, today), status: "open" };
}
