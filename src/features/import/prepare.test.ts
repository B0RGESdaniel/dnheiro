import { describe, expect, it } from "vitest";
import { compileRules } from "@/features/rules/engine";
import { prepareTransactions } from "./prepare";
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
    { id: "r1", matchType: "contains", pattern: "uber", categoryId: "transport", priority: 0, createdAt: new Date(0) },
  ]);

  it("normalizes, assigns ids and categorizes", () => {
    const [uber, other] = prepareTransactions([raw("UBER UBER *TRIP HELP.U"), raw("Padaria São José")], rules);
    expect(uber).toMatchObject({ normalizedDescription: "UBER UBER *TRIP HELP.U", categoryId: "transport" });
    expect(uber?.externalId).toMatch(/^h:/);
    expect(other).toMatchObject({ normalizedDescription: "PADARIA SAO JOSE", categoryId: null });
  });

  it("keeps source ids", () => {
    const [tx] = prepareTransactions([raw("X", { externalId: "nu:abc:D" })], []);
    expect(tx?.externalId).toBe("nu:abc:D");
  });
});
