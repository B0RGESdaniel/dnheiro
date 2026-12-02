import { describe, expect, it } from "vitest";
import { questionLabel, splitInbox, type InboxExpense, type InboxItem, type InboxTransaction } from "./items";

const tx = (id: string): InboxTransaction => ({ id, date: "2026-11-10", amount: -1000, description: id, accountName: "Nubank", accountColor: "#000" });
const expense: InboxExpense = { id: "e", chargeId: "c", name: "Aluguel", direction: "out", expectedAmount: 1000, cadence: "monthly" };

describe("splitInbox", () => {
  it("attaches each question to its transaction and keeps the rest apart", () => {
    const items: InboxItem[] = [
      { key: "check:c:2026-11", kind: "check", reason: "amount", expense, period: "2026-11", transaction: tx("a") },
      { key: "transfer:b", kind: "transfer", period: "2026-11", outflow: tx("b"), inflows: [tx("in1"), tx("in2")] },
      { key: "project:a", kind: "project", period: "2026-11", transaction: tx("a"), projects: [{ id: "p", name: "Viagem", color: "#fff" }] },
      { key: "missing:c:2026-10", kind: "missing", expense, period: "2026-10", expected: "2026-10-05", candidates: [] },
      { key: "settlement:in1", kind: "settlement", period: "2026-11", transaction: tx("in1"), splits: [{ id: "s", description: "Pizza", date: "2026-11-08", expected: 64, remaining: 64 }] },
    ];
    const { questions, standalone } = splitInbox(items);
    expect(questions.a?.map((q) => q.kind)).toEqual(["recurring", "project"]);
    expect(questions.b).toEqual([{ key: "transfer:b", kind: "transfer", inflows: [tx("in1"), tx("in2")] }]);
    expect(questions.in1?.map((q) => q.kind)).toEqual(["settlement"]);
    expect(standalone.map((i) => i.kind)).toEqual(["missing"]);
  });

  it("asks each candidate of an ambiguous period, counting the others", () => {
    const { questions } = splitInbox([{ key: "ambiguous:c:2026-11", kind: "ambiguous", expense, period: "2026-11", transactions: [tx("a"), tx("b"), tx("c")] }]);
    expect(Object.keys(questions)).toEqual(["a", "b", "c"]);
    expect(questions.b?.[0]).toMatchObject({ kind: "recurring", reason: "ambiguous", others: 2, key: "ambiguous:c:2026-11:b" });
  });
});

describe("questionLabel", () => {
  it("names the recurring item and a single tag", () => {
    expect(questionLabel({ key: "k", kind: "recurring", reason: "date", expense, period: "2026-11", others: 0 })).toBe("é Aluguel?");
    expect(questionLabel({ key: "k", kind: "project", projects: [{ id: "p", name: "Viagem", color: "#fff" }] })).toBe("tag Viagem?");
    expect(questionLabel({ key: "k", kind: "project", projects: [] })).toBe("é de uma tag?");
  });
});
