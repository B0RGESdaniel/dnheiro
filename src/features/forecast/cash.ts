import type { BillForecast, BillParts } from "@/features/cash-flow/projection";
import { addDays, monthRange, type IsoDate, type YearMonth } from "@/lib/dates";

/**
 * Each card's share of the variable spending (not recurring, not installments) from its outflows
 * in the last months; the rest is paid from the checking accounts. Fractions summing to 1 or less.
 */
export function cardShares(rows: readonly { accountId: string; credit: boolean; outflow: number }[]): Map<string, number> {
  const total = rows.reduce((sum, r) => sum + Math.max(r.outflow, 0), 0);
  const shares = new Map<string, number>();
  if (total <= 0) return shares;
  for (const r of rows) {
    if (!r.credit || r.outflow <= 0) continue;
    shares.set(r.accountId, (shares.get(r.accountId) ?? 0) + r.outflow / total);
  }
  return shares;
}

/**
 * Spending still expected in the rest of the current month (positive cents): each line at its
 * daily pace for the days left (`fractionLeft` of the month), never more than what the line
 * still has room for after what was already spent in it.
 */
export function remainingSpending(
  lines: readonly { categoryId: string | null; amount: number }[],
  spent: ReadonlyMap<string | null, number>,
  fractionLeft: number,
): number {
  return lines.reduce((sum, line) => {
    const room = Math.max(line.amount - Math.max(spent.get(line.categoryId) ?? 0, 0), 0);
    return sum + Math.round(Math.min(line.amount * fractionLeft, room));
  }, 0);
}

export type CashCard = {
  id: string;
  name: string;
  color: string;
  /** Of the variable spending (0–1). */
  share: number;
  /** From the open one on: purchases so far, installments and recurring items on the card. */
  bills: readonly BillForecast[];
  /** Closed bills not fully paid. */
  unpaid: readonly { dueDate: IsoDate; owed: number }[];
};

export type CashMonthInput = {
  month: YearMonth;
  /** Still expected to come in (positive cents). */
  income: number;
  /** Variable spending still expected, wherever it is paid (positive cents). */
  variable: number;
  /** Planned and project outflows, paid from checking in the month (positive cents). */
  plannedOut: number;
};

export type CashProjectionInput = {
  today: IsoDate;
  /** Checking balances today. */
  startBalance: number;
  /** The current month first, then the next ones, in order. */
  months: readonly CashMonthInput[];
  cards: readonly CashCard[];
  /** Dated checking outflows already known: recurring items off the cards and debts I owe (positive cents). */
  committed: readonly { date: IsoDate; amount: number }[];
};

export type ApproxBill = {
  cardId: string;
  name: string;
  color: string;
  due: IsoDate;
  /** Known parts plus the estimated variable spending that falls in the cycle. */
  parts: BillParts & { estimated: number };
  total: number;
  /** A closed bill still to pay. */
  closed: boolean;
};

export type CashMonth = {
  month: YearMonth;
  startBalance: number;
  income: number;
  /** Checking outflows: bills due, recurring and debts, planned items and variable spending off the cards. */
  outflow: number;
  endBalance: number;
  /** Bills due in the month. */
  bills: ApproxBill[];
};

/** Days of `month` from `from` on (inclusive), as dates. */
function daysFrom(month: YearMonth, from: IsoDate): IsoDate[] {
  const { start, end } = monthRange(month);
  const days: IsoDate[] = [];
  for (let d = from > start ? from : start; d < end; d = addDays(d, 1)) days.push(d);
  return days;
}

/**
 * Month by month on a cash basis: each month starts from the previous one's end balance. Card
 * purchases leave on the bill's due date: each card's share of a month's variable spending is
 * spread over the days still ahead and lands on the cycle that closes after each day. Income
 * and the rest of the spending move the checking balance in their month.
 */
export function projectCash(input: CashProjectionInput): CashMonth[] {
  const tomorrow = addDays(input.today, 1);
  const bills: ApproxBill[] = [];
  for (const card of input.cards) {
    const estimated = card.bills.map(() => 0);
    if (card.share > 0 && card.bills.length > 0) {
      for (const m of input.months) {
        const days = daysFrom(m.month, tomorrow);
        if (days.length === 0) continue;
        const perDay = (m.variable * card.share) / days.length;
        for (const day of days) {
          const i = card.bills.findIndex((b) => day <= b.cycle.close);
          if (i >= 0) estimated[i]! += perDay;
        }
      }
    }
    for (const b of card.unpaid) {
      if (b.owed <= 0) continue;
      bills.push({
        cardId: card.id,
        name: card.name,
        color: card.color,
        due: b.dueDate > input.today ? b.dueDate : input.today,
        parts: { open: b.owed, installments: 0, fixed: 0, estimated: 0 },
        total: b.owed,
        closed: true,
      });
    }
    card.bills.forEach((b, i) => {
      const extra = Math.round(estimated[i]!);
      const total = b.total + extra;
      if (total <= 0) return;
      bills.push({
        cardId: card.id,
        name: card.name,
        color: card.color,
        due: b.cycle.due,
        parts: { ...b.parts, estimated: extra },
        total,
        closed: false,
      });
    });
  }
  bills.sort((a, b) => a.due.localeCompare(b.due) || a.name.localeCompare(b.name));

  const offCards = 1 - input.cards.reduce((sum, c) => sum + c.share, 0);
  let balance = input.startBalance;
  return input.months.map((m) => {
    const inMonth = (date: IsoDate) => date.slice(0, 7) === m.month;
    const due = bills.filter((b) => inMonth(b.due));
    const committed = input.committed.filter((c) => inMonth(c.date)).reduce((sum, c) => sum + c.amount, 0);
    const outflow =
      due.reduce((sum, b) => sum + b.total, 0) + committed + m.plannedOut + Math.round(m.variable * Math.max(offCards, 0));
    const startBalance = balance;
    balance += m.income - outflow;
    return { month: m.month, startBalance, income: m.income, outflow, endBalance: balance, bills: due };
  });
}
