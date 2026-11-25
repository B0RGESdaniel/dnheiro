import { describe, expect, it } from "vitest";
import { matchRecurring, rejectionKey, skipKey, type MatchExpense, type MatchTransaction } from "./match";

const pixFriend: MatchExpense = {
  id: "friend",
  accountId: null,
  direction: "out",
  expectedAmount: 1500,
  tolerancePct: 0,
  cadence: "monthly",
  day: 5,
  month: null,
  windowDays: 2,
  startDate: "2026-09-05",
  endedAt: null,
  test: (d) => d.includes("FULANO"),
};

let seq = 0;
const tx = (date: string, amount = -1500, overrides: Partial<MatchTransaction> = {}): MatchTransaction => ({
  id: `t${++seq}-${date}`,
  accountId: "nubank",
  date,
  amount,
  normalizedDescription: "PIX ENVIADO FULANO DE TAL",
  recurringExpenseId: null,
  recurringPeriod: null,
  ...overrides,
});

const run = (transactions: MatchTransaction[], today = "2026-11-24", rejections = new Set<string>()) =>
  matchRecurring({ expenses: [pixFriend], transactions, rejections, today });

describe("matchRecurring", () => {
  it("links the one on-time payment of each month", () => {
    const sep = tx("2026-09-05");
    const oct = tx("2026-10-06");
    const nov = tx("2026-11-04");
    const { links, review } = run([sep, oct, nov]);
    expect(links).toEqual([
      { transactionId: sep.id, expenseId: "friend", period: "2026-09" },
      { transactionId: oct.id, expenseId: "friend", period: "2026-10" },
      { transactionId: nov.id, expenseId: "friend", period: "2026-11" },
    ]);
    expect(review).toEqual([]);
  });

  it("leaves a same-amount one-off alone once the month is paid", () => {
    const fixed = tx("2026-11-05");
    const oneOff = tx("2026-11-18");
    const { links, review } = run([fixed, oneOff], "2026-11-24");
    expect(links.map((l) => l.transactionId)).toContain(fixed.id);
    expect(links.map((l) => l.transactionId)).not.toContain(oneOff.id);
    expect(review.filter((r) => r.period === "2026-11")).toEqual([]);
  });

  it("does not guess between two on-time payments", () => {
    const a = tx("2026-11-04");
    const b = tx("2026-11-06");
    const { links, review } = run([a, b], "2026-11-24");
    expect(links.find((l) => l.period === "2026-11")).toBeUndefined();
    expect(review).toContainEqual({ kind: "ambiguous", expenseId: "friend", period: "2026-11", transactionIds: [a.id, b.id] });
  });

  it("asks about a payment off the window or with another amount", () => {
    const late = tx("2026-10-12");
    const raised = tx("2026-11-05", -1800);
    const { links, review } = run([tx("2026-09-05"), late, raised]);
    expect(links).toHaveLength(1);
    expect(review).toEqual([
      { kind: "check", expenseId: "friend", period: "2026-10", transactionId: late.id, reason: "date" },
      { kind: "check", expenseId: "friend", period: "2026-11", transactionId: raised.id, reason: "amount" },
    ]);
  });

  it("reports a missing month only after its window", () => {
    expect(run([tx("2026-09-05"), tx("2026-10-05")], "2026-11-07").review).toEqual([]);
    expect(run([tx("2026-09-05"), tx("2026-10-05")], "2026-11-08").review).toEqual([
      { kind: "missing", expenseId: "friend", period: "2026-11", expected: "2026-11-05" },
    ]);
  });

  it("keeps existing links and never reuses a linked transaction", () => {
    const linked = tx("2026-09-05", -1500, { recurringExpenseId: "friend", recurringPeriod: "2026-09" });
    const other = { ...pixFriend, id: "other", startDate: "2026-09-01" };
    const { links } = matchRecurring({
      expenses: [pixFriend, other],
      transactions: [linked, tx("2026-10-05"), tx("2026-11-05")],
      rejections: new Set(),
      today: "2026-11-24",
    });
    expect(links.filter((l) => l.expenseId === "friend").map((l) => l.period)).toEqual(["2026-10", "2026-11"]);
    expect(links.filter((l) => l.expenseId === "other")).toEqual([]);
  });

  it("skips rejected transactions, inflows, other accounts and other descriptions", () => {
    const rejected = tx("2026-11-05");
    const { links } = run(
      [
        rejected,
        tx("2026-10-05", 1500),
        tx("2026-09-05", -1500, { normalizedDescription: "PIX ENVIADO BELTRANO" }),
      ],
      "2026-11-24",
      new Set([rejectionKey(rejected.id, "friend")]),
    );
    expect(links).toEqual([]);
    const onlyC6 = { ...pixFriend, accountId: "c6" };
    expect(
      matchRecurring({ expenses: [onlyC6], transactions: [tx("2026-11-05")], rejections: new Set(), today: "2026-11-24" })
        .links,
    ).toEqual([]);
  });

  it("leaves skipped periods alone: no link, no missing", () => {
    const { links, review } = matchRecurring({
      expenses: [pixFriend],
      transactions: [tx("2026-09-05"), tx("2026-11-05")],
      rejections: new Set(),
      skips: new Set([skipKey("friend", "2026-10"), skipKey("friend", "2026-11")]),
      today: "2026-11-24",
    });
    expect(links.map((l) => l.period)).toEqual(["2026-09"]);
    expect(review).toEqual([]);
  });

  it("matches inflows only, for a fixed income", () => {
    const salary: MatchExpense = { ...pixFriend, id: "salary", direction: "in", test: (d) => d.includes("RECEBIDA") };
    const paid = tx("2026-11-05", 1500, { normalizedDescription: "TRANSFERENCIA RECEBIDA" });
    const sent = tx("2026-10-05", -1500, { normalizedDescription: "TRANSFERENCIA RECEBIDA" });
    const { links, review } = matchRecurring({
      expenses: [{ ...salary, startDate: "2026-10-05" }],
      transactions: [paid, sent],
      rejections: new Set(),
      today: "2026-11-24",
    });
    expect(links).toEqual([{ transactionId: paid.id, expenseId: "salary", period: "2026-11" }]);
    expect(review).toEqual([{ kind: "missing", expenseId: "salary", period: "2026-10", expected: "2026-10-05" }]);
  });
});
