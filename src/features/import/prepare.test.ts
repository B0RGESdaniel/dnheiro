import { describe, expect, it } from "vitest";
import { compileRules } from "@/features/rules/engine";
import { isCardPaymentCredit, prepareTransactions } from "./prepare";
import type { RawTransaction } from "./types";

const raw = (description: string, overrides: Partial<RawTransaction> = {}): RawTransaction => ({
  externalId: null,
  date: "2026-10-18",
  amount: -2496,
  description,
  installment: null,
  ...overrides,
});

describe("prepareTransactions", () => {
  const rules = compileRules([
    { id: "r1", matchType: "contains", pattern: "uber", action: "categorize", categoryId: "transport", priority: 0, createdAt: new Date(0) },
    { id: "r2", matchType: "contains", pattern: "pagamento", action: "categorize", categoryId: "other", priority: 0, createdAt: new Date(0) },
  ]);

  it("normalizes, assigns ids and categorizes", () => {
    const [uber, other] = prepareTransactions([raw("UBER UBER *TRIP HELP.U"), raw("Padaria São José")], rules, "bill");
    expect(uber).toMatchObject({ normalizedDescription: "UBER UBER *TRIP HELP.U", categoryId: "transport", isTransfer: false });
    expect(uber?.externalId).toMatch(/^h:/);
    expect(other).toMatchObject({ normalizedDescription: "PADARIA SAO JOSE", categoryId: null });
  });

  it("keeps source ids", () => {
    const [tx] = prepareTransactions([raw("X", { externalId: "nu:abc:D" })], [], "statement");
    expect(tx?.externalId).toBe("nu:abc:D");
  });

  it("marks the previous bill's payment on a bill as an uncategorized transfer", () => {
    const [c6, nubank] = prepareTransactions(
      [raw("Pagamento Fatura QR CODE", { amount: 271544 }), raw("Pagamento recebido", { amount: 1290 })],
      rules,
      "bill",
    );
    expect(c6).toMatchObject({ isTransfer: true, categoryId: null });
    expect(nubank).toMatchObject({ isTransfer: true, categoryId: null });
  });

  it("does not flag payments on statements", () => {
    const [tx] = prepareTransactions([raw("Pagamento de fatura", { amount: -1290 })], rules, "statement");
    expect(tx).toMatchObject({ isTransfer: false, categoryId: "other" });
  });
});

describe("transfer rules", () => {
  it("mark matching transactions as uncategorized transfers", () => {
    const rules = compileRules([
      { id: "t", matchType: "contains", pattern: "aplicacao", action: "transfer", categoryId: null, priority: 0, createdAt: new Date(0) },
    ]);
    const [tx] = prepareTransactions([raw("Aplicação RDB", { amount: -100000 })], rules, "statement");
    expect(tx).toMatchObject({ isTransfer: true, categoryId: null });
  });
});

describe("isCardPaymentCredit", () => {
  it.each([
    ["PAGAMENTO FATURA QR CODE", 271544, true],
    ["PAGAMENTO RECEBIDO", 1290, true],
    ["PAGAMENTO DE FATURA", 1000, true],
    ["PAGAMENTO RECEBIDO", -1290, false],
    ["ESTORNO TARIFA", 5000, false],
    ["PAGAMENTOS ONLINE LTDA", 5000, false],
  ])("%s %d → %s", (description, amount, expected) => {
    expect(isCardPaymentCredit(description, amount)).toBe(expected);
  });
});
