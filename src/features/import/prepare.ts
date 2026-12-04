import { applyRules, type CompiledRule } from "@/features/rules/engine";
import type { TransactionKind } from "@/features/transactions/kind";
import { assignExternalIds } from "./external-id";
import { normalizeDescription } from "./normalize";
import type { FileKind, RawTransaction } from "./types";

export type PreparedTransaction = RawTransaction & {
  externalId: string;
  normalizedDescription: string;
  categoryId: string | null;
  kind: TransactionKind;
};

// Credit on a card bill for paying the previous bill: C6 "Pagamento Fatura QR CODE",
// Nubank "Pagamento recebido". Same money as the checking-side payment, so a transfer.
const CARD_PAYMENT_CREDIT = /^PAGAMENTO (?:DE )?(?:FATURA|RECEBIDO)\b/;

export function isCardPaymentCredit(normalizedDescription: string, amount: number): boolean {
  return amount > 0 && CARD_PAYMENT_CREDIT.test(normalizedDescription);
}

/** Source-agnostic pipeline: normalize → externalId → kind and category by rules. Same for files and Pluggy. */
export function prepareTransactions(
  rows: RawTransaction[],
  rules: CompiledRule[],
  fileKind: FileKind,
): PreparedTransaction[] {
  return assignExternalIds(rows).map((tx) => {
    const normalizedDescription = normalizeDescription(tx.description);
    if (fileKind === "bill" && isCardPaymentCredit(normalizedDescription, tx.amount)) {
      // Transfers stay uncategorized: they don't count anywhere.
      return { ...tx, normalizedDescription, kind: "transfer", categoryId: null };
    }
    return { ...tx, normalizedDescription, ...applyRules(normalizedDescription, tx.amount, rules) };
  });
}
