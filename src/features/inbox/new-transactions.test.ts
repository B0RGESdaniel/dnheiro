import { describe, expect, it } from "vitest";
import { splitNewTransactions, type NewTransaction } from "./new-transactions";

const tx = (id: string, date: string, overrides: Partial<NewTransaction> = {}): NewTransaction => ({
  id,
  date,
  amount: -1000,
  description: id,
  accountName: "Nubank",
  accountColor: "#820ad1",
  categoryId: null,
  isTransfer: false,
  paysBill: false,
  recurringName: null,
  ...overrides,
});

describe("splitNewTransactions", () => {
  it("separates what needs a category from what was classified on arrival, newest first", () => {
    const { uncategorized, automatic } = splitNewTransactions([
      tx("old", "2026-11-20"),
      tx("rule", "2026-11-22", { categoryId: "food" }),
      tx("new", "2026-11-25"),
      tx("netflix", "2026-11-21", { categoryId: "leisure", recurringName: "Netflix" }),
      tx("pix-self", "2026-11-23", { isTransfer: true }),
      tx("bill", "2026-11-24", { isTransfer: true, paysBill: true }),
    ]);
    expect(uncategorized.map((t) => t.id)).toEqual(["new", "old"]);
    expect(automatic.map((t) => [t.id, t.reason])).toEqual([
      ["bill", "bill-payment"],
      ["pix-self", "transfer"],
      ["rule", "rule"],
      ["netflix", "recurring"],
    ]);
  });

  it("counts an uncategorized recurring occurrence as still to classify", () => {
    expect(splitNewTransactions([tx("pix", "2026-11-05", { recurringName: "Aluguel" })]).uncategorized).toHaveLength(1);
  });
});
