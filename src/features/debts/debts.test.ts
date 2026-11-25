import { describe, expect, it } from "vitest";
import {
  debtBalance,
  debtStatus,
  isOverdue,
  rejectionKey,
  suggestDebtPayments,
  type MatchableDebt,
  type PaymentCandidate,
} from "./debts";

const tx = (id: string, date: string, amount: number, normalizedDescription = "TRANSFERENCIA RECEBIDA"): PaymentCandidate => ({
  id,
  date,
  amount,
  normalizedDescription,
});

describe("debtBalance and debtStatus", () => {
  it("subtracts payments and never goes below zero", () => {
    expect(debtBalance(20000, [{ amount: 5000 }, { amount: 3000 }])).toEqual({ paid: 8000, remaining: 12000 });
    expect(debtBalance(20000, [{ amount: 25000 }])).toEqual({ paid: 25000, remaining: 0 });
  });

  it("is settled when nothing is left, closed when given up, open otherwise", () => {
    expect(debtStatus(0, null)).toBe("settled");
    expect(debtStatus(0, "2026-11-01")).toBe("settled");
    expect(debtStatus(100, "2026-11-01")).toBe("closed");
    expect(debtStatus(100, null)).toBe("open");
  });
});

describe("suggestDebtPayments", () => {
  const named: MatchableDebt = {
    id: "d1",
    direction: "in",
    remaining: 20000,
    matchType: "contains",
    pattern: "Fulano",
    startDate: "2026-11-01",
  };
  const unnamed: MatchableDebt = { id: "d2", direction: "out", remaining: 15000, matchType: null, pattern: null, startDate: "2026-11-01" };

  it("with a name, asks about any inflow from that person (partial payments)", () => {
    const result = suggestDebtPayments(
      [named],
      [
        tx("a", "2026-11-10", 5000, "TRANSFERENCIA RECEBIDA - FULANO DE TAL"),
        tx("b", "2026-10-30", 20000, "TRANSFERENCIA RECEBIDA - FULANO DE TAL"), // before the start
        tx("c", "2026-11-10", -5000, "TRANSFERENCIA ENVIADA - FULANO DE TAL"), // wrong sign
        tx("d", "2026-11-10", 20000, "TRANSFERENCIA RECEBIDA - CICLANO"), // someone else
      ],
      new Set(),
    );
    expect(result).toEqual([{ transactionId: "a", debtIds: ["d1"] }]);
  });

  it("without a name, asks only about exactly the remaining balance", () => {
    const result = suggestDebtPayments(
      [unnamed],
      [tx("a", "2026-11-05", -15000), tx("b", "2026-11-05", -14999), tx("c", "2026-11-05", 15000)],
      new Set(),
    );
    expect(result).toEqual([{ transactionId: "a", debtIds: ["d2"] }]);
  });

  it("offers every matching debt and skips turned-down pairs and paid-off debts", () => {
    const other: MatchableDebt = { ...named, id: "d3", matchType: null, pattern: null };
    const paid: MatchableDebt = { ...named, id: "d4", remaining: 0 };
    const candidates = [tx("a", "2026-11-10", 20000, "TRANSFERENCIA RECEBIDA - FULANO")];
    expect(suggestDebtPayments([named, other, paid], candidates, new Set())).toEqual([
      { transactionId: "a", debtIds: ["d1", "d3"] },
    ]);
    expect(suggestDebtPayments([named, other], candidates, new Set([rejectionKey("a", "d1")]))).toEqual([
      { transactionId: "a", debtIds: ["d3"] },
    ]);
  });
});

describe("isOverdue", () => {
  it("only open debts past their due date", () => {
    expect(isOverdue({ dueDate: "2026-11-10", status: "open" }, "2026-11-11")).toBe(true);
    expect(isOverdue({ dueDate: "2026-11-11", status: "open" }, "2026-11-11")).toBe(false);
    expect(isOverdue({ dueDate: "2026-11-10", status: "settled" }, "2026-11-11")).toBe(false);
    expect(isOverdue({ dueDate: null, status: "open" }, "2026-11-11")).toBe(false);
  });
});
