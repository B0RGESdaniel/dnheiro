import { addMonths, type IsoDate } from "@/lib/dates";

export type BillStatus = "open" | "closed" | "partial" | "paid";

export const BILL_STATUS_LABELS: Record<BillStatus, string> = {
  open: "Aberta",
  closed: "Fechada",
  partial: "Paga em parte",
  paid: "Paga",
};

/**
 * Derived, never stored:
 * - paid: linked payments cover the total (or nothing is owed)
 * - partial: some payment linked, but less than the total
 * - open: before the closing date, still taking purchases
 * - closed: after closing, nothing paid yet
 */
export function billStatus(
  bill: { closeDate: IsoDate; totalAmount: number; paidAmount: number },
  today: IsoDate,
): BillStatus {
  if (bill.totalAmount <= 0 || bill.paidAmount >= bill.totalAmount) return "paid";
  if (bill.paidAmount > 0) return "partial";
  return today < bill.closeDate ? "open" : "closed";
}

/** Days after the due date in which a payment is still looked for. */
export const PAYMENT_GRACE_DAYS = 7;

/** Window to look for the checking-side payment: from closing until a week after due. */
export function paymentWindow(bill: { closeDate: IsoDate; dueDate: IsoDate }): { from: IsoDate; to: IsoDate } {
  const due = new Date(`${bill.dueDate}T00:00:00Z`);
  due.setUTCDate(due.getUTCDate() + PAYMENT_GRACE_DAYS);
  // Early payments happen; allow a month before closing as well.
  return { from: addMonths(bill.closeDate, -1), to: due.toISOString().slice(0, 10) };
}
