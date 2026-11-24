import type { IsoDate } from "@/lib/dates";

/** Automatic matching is stricter than the manual picker: from just before closing. */
export const AUTO_LINK_DAYS_BEFORE_CLOSE = 3;
export const AUTO_LINK_DAYS_AFTER_DUE = 7;

export type BillToPay = { id: string; closeDate: IsoDate; dueDate: IsoDate; totalAmount: number };
/** A checking-account outflow (amount < 0) not linked to any bill. */
export type PaymentCandidate = { id: string; date: IsoDate; amount: number };
export type PaymentLink = { billId: string; transactionId: string };

function shift(date: IsoDate, days: number): IsoDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Pairs bills with the outflow that paid them: exactly the bill's total, between a few
 * days before closing and a week after the due date. Oldest bills first, each payment
 * used once, earliest payment wins — so a recurring R$ 12,90 bill doesn't grab last
 * month's payment. Bills with nothing owed are skipped.
 */
export function matchBillPayments(bills: BillToPay[], payments: PaymentCandidate[]): PaymentLink[] {
  const used = new Set<string>();
  const byDate = [...payments].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  const links: PaymentLink[] = [];

  for (const bill of [...bills].sort((a, b) => a.dueDate.localeCompare(b.dueDate))) {
    if (bill.totalAmount <= 0) continue;
    const from = shift(bill.closeDate, -AUTO_LINK_DAYS_BEFORE_CLOSE);
    const to = shift(bill.dueDate, AUTO_LINK_DAYS_AFTER_DUE);
    const payment = byDate.find(
      (p) => !used.has(p.id) && -p.amount === bill.totalAmount && p.date >= from && p.date <= to,
    );
    if (!payment) continue;
    used.add(payment.id);
    links.push({ billId: bill.id, transactionId: payment.id });
  }
  return links;
}
