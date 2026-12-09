import { describe, expect, it } from "vitest";
import { questionLabel, splitReview, type ReviewExpense, type ReviewItem, type ReviewTransaction } from "./items";

const tx = (id: string, reviewed = false): ReviewTransaction => ({ id, date: "2026-11-10", amount: -1000, description: id, accountName: "Nubank", accountColor: "#000", reviewed });
const expense: ReviewExpense = { id: "e", chargeId: "c", name: "Aluguel", expectedAmount: 1000, cadence: "monthly" };

describe("splitReview", () => {
  it("attaches each question to its transaction", () => {
    const items: ReviewItem[] = [
      { key: "check:c:2026-11", kind: "check", reason: "amount", expense, period: "2026-11", transaction: tx("a") },
      { key: "transfer:b", kind: "transfer", period: "2026-11", outflow: tx("b"), inflows: [tx("in1"), tx("in2")] },
      { key: "project:a", kind: "project", period: "2026-11", transaction: tx("a"), projects: [{ id: "p", name: "Viagem", color: "#fff" }] },
      { key: "settlement:in1", kind: "settlement", period: "2026-11", transaction: tx("in1"), splits: [{ id: "s", description: "Pizza", date: "2026-11-08", expected: 64, remaining: 64 }] },
    ];
    const { questions } = splitReview(items);
    expect(questions.a?.map((q) => q.kind)).toEqual(["recurring", "project"]);
    expect(questions.b).toEqual([{ key: "transfer:b", kind: "transfer", inflows: [tx("in1"), tx("in2")] }]);
    expect(questions.in1?.map((q) => q.kind)).toEqual(["settlement"]);
  });

  it("asks if an inflow is income, unless it may pay back a split", () => {
    const split = { id: "s", description: "Pizza", date: "2026-11-08", expected: 64, remaining: 64 };
    const { questions } = splitReview([
      { key: "income:x", kind: "income", period: "2026-11", transaction: tx("x") },
      { key: "income:y", kind: "income", period: "2026-11", transaction: tx("y") },
      { key: "settlement:y", kind: "settlement", period: "2026-11", transaction: tx("y"), splits: [split] },
    ]);
    expect(questions.x).toEqual([{ key: "income:x", kind: "income" }]);
    expect(questions.y?.map((q) => q.kind)).toEqual(["settlement"]);
    expect(questionLabel({ key: "k", kind: "income" })).toBe("é renda?");
  });

  it("asks each candidate of an ambiguous period, counting the others", () => {
    const { questions } = splitReview([{ key: "ambiguous:c:2026-11", kind: "ambiguous", expense, period: "2026-11", transactions: [tx("a"), tx("b"), tx("c")] }]);
    expect(Object.keys(questions)).toEqual(["a", "b", "c"]);
    expect(questions.b?.[0]).toMatchObject({ kind: "recurring", reason: "ambiguous", others: 2, key: "ambiguous:c:2026-11:b" });
  });

  it("counts the asked transactions already reviewed, once each", () => {
    const { reviewedAsked } = splitReview([
      { key: "check:c:2026-11", kind: "check", reason: "amount", expense, period: "2026-11", transaction: tx("a", true) },
      { key: "project:a", kind: "project", period: "2026-11", transaction: tx("a", true), projects: [] },
      // Only the outflow is asked: a reviewed inflow doesn't count.
      { key: "transfer:b", kind: "transfer", period: "2026-11", outflow: tx("b"), inflows: [tx("in1", true)] },
      { key: "ambiguous:c:2026-10", kind: "ambiguous", expense, period: "2026-10", transactions: [tx("c", true), tx("d")] },
    ]);
    expect(reviewedAsked).toBe(2);
  });
});

describe("questionLabel", () => {
  it("names the recurring item and a single tag", () => {
    expect(questionLabel({ key: "k", kind: "recurring", reason: "date", expense, period: "2026-11", others: 0 })).toBe("é Aluguel?");
    expect(questionLabel({ key: "k", kind: "project", projects: [{ id: "p", name: "Viagem", color: "#fff" }] })).toBe("tag Viagem?");
    expect(questionLabel({ key: "k", kind: "project", projects: [] })).toBe("é de uma tag?");
  });
});
