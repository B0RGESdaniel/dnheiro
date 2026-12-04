/** regular: spending and refunds, with a category; income: money earned, no category; transfer: between own accounts and bill payments. */
export const TRANSACTION_KINDS = ["regular", "income", "transfer"] as const;
export type TransactionKind = (typeof TRANSACTION_KINDS)[number];

export const KIND_LABELS: Record<TransactionKind, string> = { regular: "Regular", income: "Renda", transfer: "Transferência" };

export function isTransactionKind(value: string): value is TransactionKind {
  return (TRANSACTION_KINDS as readonly string[]).includes(value);
}
