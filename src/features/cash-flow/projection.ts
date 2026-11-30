import { upcomingCycles, type CardCycle } from "@/features/bills/cycles";
import { installmentsByCycle, type InstallmentPlan } from "@/features/installments/installments";
import {
  daysBetween,
  expectedDate,
  periodOf,
  shiftPeriod,
  type Direction,
  type Period,
  type Schedule,
} from "@/features/recurring/schedule";
import { addDays, type IsoDate } from "@/lib/dates";

export type ProjectionAccount = { id: string; name: string; color: string; type: "checking" | "credit" };

export type ProjectionCard = {
  id: string;
  closingDay: number;
  dueDay: number;
  /** Purchases not billed yet (positive cents), as on the month page. */
  openAmount: number;
  expectedClose: IsoDate | null;
  /** Closed bills not fully paid. */
  unpaid: { dueDate: IsoDate; owed: number }[];
};

export type ProjectionRecurring = Schedule & {
  name: string;
  direction: Direction;
  expectedAmount: number;
  accountId: string | null;
  /** Periods that already have an occurrence, or that the user skipped. */
  settledPeriods: ReadonlySet<Period>;
};

export type ProjectionInput = {
  today: IsoDate;
  horizonDays: number;
  /** Sum of the checking balances reported by the banks. */
  startBalance: number;
  accounts: ProjectionAccount[];
  cards: ProjectionCard[];
  recurring: ProjectionRecurring[];
  /** Card purchases still in installments. */
  installments: Pick<InstallmentPlan, "accountId" | "amount" | "lastBilled" | "upcoming">[];
  /** Open debts (a pagar / a receber) with what's left of them (positive cents). */
  debts: { name: string; direction: Direction; dueDate: IsoDate | null; remaining: number }[];
  /** Paychecks still to come (positive cents), calculated from the payroll. */
  paychecks: { date: IsoDate; amount: number; label: string }[];
};

/** How sure an event is: committed now; estimated (from history) and planned (by the user) come next. */
export type Certainty = "committed";

/** What a bill is made of (positive cents). */
export type BillParts = { open: number; installments: number; fixed: number };

export type CashFlowEvent = {
  date: IsoDate;
  /** Cents leaving the checking accounts (negative), or a paycheck coming in (positive). */
  amount: number;
  kind: "bill" | "open-bill" | "future-bill" | "recurring" | "debt" | "income";
  certainty: Certainty;
  label: string;
  /** Open and future bills: what they're made of. */
  parts?: BillParts;
  account: { id: string; name: string; color: string } | null;
  /** Expected before today and still not there: projected for today. */
  late: boolean;
};

export type Projection = {
  startBalance: number;
  end: IsoDate;
  /** Oldest first, biggest first on the same day. */
  events: (CashFlowEvent & { balance: number })[];
  /** End-of-day balance from today to the horizon. */
  days: { date: IsoDate; balance: number }[];
  /** Everything already committed until the horizon (positive cents). */
  committed: number;
  /** startBalance − committed + the paychecks: the balance at the horizon. */
  free: number;
  /** First day the balance goes below zero. */
  shortfall: IsoDate | null;
  /** Owed to me and due by the horizon (overdue included): shown apart, never in the balance. */
  receivable: number;
  /** Owed by me without a due date: not projected, only reported. */
  undatedPayable: number;
};

const later = (a: IsoDate, b: IsoDate) => (a > b ? a : b);

/**
 * Expected dates of a fixed item's open periods up to `end`: future ones, plus late ones
 * expected this month or still within their window. Older misses are the Inbox's business,
 * not a forecast.
 */
function openOccurrences(item: ProjectionRecurring, today: IsoDate, end: IsoDate): { date: IsoDate; late: boolean }[] {
  const out: { date: IsoDate; late: boolean }[] = [];
  for (let p = shiftPeriod(item.cadence, periodOf(item.cadence, today), -1); ; p = shiftPeriod(item.cadence, p, 1)) {
    const expected = expectedDate(item, p);
    if (expected > end) break;
    if (item.endedAt && expected > item.endedAt) break;
    if (daysBetween(item.startDate, expected) + item.windowDays < 0) continue;
    if (item.settledPeriods.has(p)) continue;
    const stillExpected =
      expected >= today || expected.slice(0, 7) === today.slice(0, 7) || daysBetween(expected, today) <= item.windowDays;
    if (!stillExpected) continue;
    out.push({ date: later(expected, today), late: expected < today });
  }
  return out;
}

export type BillForecast = { cycle: CardCycle; parts: BillParts; total: number };

/**
 * The card's bills from the open one on, while their due date is not after `until`: purchases
 * so far on the open one, remaining installments and fixed items charged on the card in each
 * cycle. Variable purchases still to come are not guessed.
 */
export function forecastCardBills(
  card: Pick<ProjectionCard, "id" | "closingDay" | "dueDay" | "openAmount" | "expectedClose">,
  input: Pick<ProjectionInput, "today" | "recurring" | "installments">,
  until: IsoDate,
): BillForecast[] {
  const cycles = upcomingCycles(card, input.today, until);
  const installments = installmentsByCycle(
    input.installments.filter((p) => p.accountId === card.id),
    cycles.length,
  );
  const parts: BillParts[] = cycles.map((_, i) => ({
    open: i === 0 ? card.openAmount : 0,
    installments: installments[i]!,
    fixed: 0,
  }));
  for (const item of input.recurring.filter((r) => r.direction === "out" && r.accountId === card.id)) {
    for (const { date } of openOccurrences(item, input.today, until)) {
      const i = cycles.findIndex((c) => date <= c.close);
      if (i >= 0) parts[i]!.fixed += item.expectedAmount;
    }
  }
  return cycles.map((cycle, i) => ({
    cycle,
    parts: parts[i]!,
    total: parts[i]!.open + parts[i]!.installments + parts[i]!.fixed,
  }));
}

/**
 * What is already committed against the checking balance from today to the horizon: bills
 * to pay, the open bill and later ones (purchases so far, remaining installments, fixed
 * items charged on the card), fixed expenses on the checking side and debts I owe with a due
 * date, against the paychecks the payroll still expects. Other income (irregular) is left out.
 * Derived; nothing is stored.
 */
export function projectCashFlow(input: ProjectionInput): Projection {
  const { today, startBalance } = input;
  const recurring = input.recurring.filter((r) => r.direction === "out");
  const end = addDays(today, input.horizonDays);
  const accountById = new Map(input.accounts.map((a) => [a.id, a]));
  const tag = (id: string | null) => {
    const account = id ? accountById.get(id) : undefined;
    return account ? { id: account.id, name: account.name, color: account.color } : null;
  };
  const events: CashFlowEvent[] = [];

  for (const card of input.cards) {
    const name = accountById.get(card.id)?.name ?? "Cartão";
    for (const bill of card.unpaid) {
      if (bill.dueDate > end || bill.owed <= 0) continue;
      events.push({
        date: later(bill.dueDate, today),
        amount: -bill.owed,
        kind: "bill",
        certainty: "committed",
        label: `Fatura ${name}`,
        account: tag(card.id),
        late: bill.dueDate < today,
      });
    }

    forecastCardBills(card, input, end).forEach(({ cycle, parts, total }, i) => {
      if (total <= 0) return;
      events.push({
        date: cycle.due,
        amount: -total,
        kind: i === 0 ? "open-bill" : "future-bill",
        certainty: "committed",
        label: `Fatura ${name}`,
        parts,
        account: tag(card.id),
        late: false,
      });
    });
  }

  for (const item of recurring) {
    if (item.accountId && accountById.get(item.accountId)?.type === "credit") continue;
    for (const { date, late } of openOccurrences(item, today, end)) {
      events.push({
        date,
        amount: -item.expectedAmount,
        kind: "recurring",
        certainty: "committed",
        label: item.name,
        account: tag(item.accountId),
        late,
      });
    }
  }

  let receivable = 0;
  let undatedPayable = 0;
  for (const debt of input.debts) {
    if (debt.remaining <= 0) continue;
    if (debt.direction === "in") {
      if (debt.dueDate && debt.dueDate <= end) receivable += debt.remaining;
    } else if (!debt.dueDate) {
      undatedPayable += debt.remaining;
    } else if (debt.dueDate <= end) {
      events.push({
        date: later(debt.dueDate, today),
        amount: -debt.remaining,
        kind: "debt",
        certainty: "committed",
        label: debt.name,
        account: null,
        late: debt.dueDate < today,
      });
    }
  }

  for (const p of input.paychecks) {
    if (p.date > end || p.amount <= 0) continue;
    events.push({ date: p.date, amount: p.amount, kind: "income", certainty: "committed", label: p.label, account: null, late: false });
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.amount - b.amount);
  let balance = startBalance;
  let shortfall: IsoDate | null = startBalance < 0 ? today : null;
  const withBalance = events.map((e) => {
    balance += e.amount;
    if (balance < 0 && !shortfall) shortfall = e.date;
    return { ...e, balance };
  });

  const days: Projection["days"] = [];
  let i = 0;
  let running = startBalance;
  for (let date = today; date <= end; date = addDays(date, 1)) {
    while (i < withBalance.length && withBalance[i]!.date === date) running = withBalance[i++]!.balance;
    days.push({ date, balance: running });
  }

  return {
    startBalance,
    end,
    events: withBalance,
    days,
    committed: -events.reduce((sum, e) => sum + Math.min(0, e.amount), 0),
    free: balance,
    shortfall,
    receivable,
    undatedPayable,
  };
}
