import { describe, expect, it } from "vitest";
import { matchRecurring, rejectionKey, skipKey, type MatchExpense, type MatchTransaction } from "./match";

const pixFriend: MatchExpense = {
  id: "friend",
  accountId: null,
  direction: "out",
  charges: [{ id: "friend-c", expectedAmount: 1500, tolerancePct: 0, test: (d) => d.includes("FULANO") }],
  cadence: "monthly",
  day: 5,
  month: null,
  windowDays: 2,
  startDate: "2026-09-05",
  endedAt: null,
};

let seq = 0;
const tx = (date: string, amount = -1500, overrides: Partial<MatchTransaction> = {}): MatchTransaction => ({
  id: `t${++seq}-${date}`,
  accountId: "nubank",
  date,
  amount,
  normalizedDescription: "PIX ENVIADO FULANO DE TAL",
  recurringExpenseId: null,
  recurringChargeId: null,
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
      { transactionId: sep.id, expenseId: "friend", chargeId: "friend-c", period: "2026-09" },
      { transactionId: oct.id, expenseId: "friend", chargeId: "friend-c", period: "2026-10" },
      { transactionId: nov.id, expenseId: "friend", chargeId: "friend-c", period: "2026-11" },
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
    expect(review).toContainEqual({ kind: "ambiguous", expenseId: "friend", chargeId: "friend-c", period: "2026-11", transactionIds: [a.id, b.id] });
  });

  it("asks about a payment off the window or with another amount", () => {
    const late = tx("2026-10-12");
    const raised = tx("2026-11-05", -1800);
    const { links, review } = run([tx("2026-09-05"), late, raised]);
    expect(links).toHaveLength(1);
    expect(review).toEqual([
      { kind: "check", expenseId: "friend", chargeId: "friend-c", period: "2026-10", transactionId: late.id, reason: "date" },
      { kind: "check", expenseId: "friend", chargeId: "friend-c", period: "2026-11", transactionId: raised.id, reason: "amount" },
    ]);
  });

  it("reports a missing month only after its window", () => {
    expect(run([tx("2026-09-05"), tx("2026-10-05")], "2026-11-07").review).toEqual([]);
    expect(run([tx("2026-09-05"), tx("2026-10-05")], "2026-11-08").review).toEqual([
      { kind: "missing", expenseId: "friend", chargeId: "friend-c", period: "2026-11", expected: "2026-11-05" },
    ]);
  });

  it("keeps existing links and never reuses a linked transaction", () => {
    const linked = tx("2026-09-05", -1500, { recurringExpenseId: "friend", recurringChargeId: "friend-c", recurringPeriod: "2026-09" });
    const other = { ...pixFriend, id: "other", charges: [{ ...pixFriend.charges[0]!, id: "other-c" }], startDate: "2026-09-01" };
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
    const salary: MatchExpense = {
      ...pixFriend,
      id: "salary",
      direction: "in",
      charges: [{ id: "salary-c", expectedAmount: 1500, tolerancePct: 0, test: (d) => d.includes("RECEBIDA") }],
    };
    const paid = tx("2026-11-05", 1500, { normalizedDescription: "TRANSFERENCIA RECEBIDA" });
    const sent = tx("2026-10-05", -1500, { normalizedDescription: "TRANSFERENCIA RECEBIDA" });
    const { links, review } = matchRecurring({
      expenses: [{ ...salary, startDate: "2026-10-05" }],
      transactions: [paid, sent],
      rejections: new Set(),
      today: "2026-11-24",
    });
    expect(links).toEqual([{ transactionId: paid.id, expenseId: "salary", chargeId: "salary-c", period: "2026-11" }]);
    expect(review).toEqual([{ kind: "missing", expenseId: "salary", chargeId: "salary-c", period: "2026-10", expected: "2026-10-05" }]);
  });
});

describe("matchRecurring with two charges", () => {
  const claude: MatchExpense = {
    ...pixFriend,
    id: "claude",
    day: 18,
    startDate: "2026-10-01",
    charges: [
      { id: "price", expectedAmount: 11576, tolerancePct: 2, test: (d) => d.includes("CLAUDE") },
      { id: "tax", expectedAmount: 405, tolerancePct: 0, test: (d) => d.includes("CLAUDE") },
    ],
  };
  const charge = (date: string, amount: number, overrides: Partial<MatchTransaction> = {}) =>
    tx(date, amount, { normalizedDescription: "ANTHROPIC* CLAUDE SUB SAN FRANCISCO USA", ...overrides });
  const runClaude = (transactions: MatchTransaction[], today = "2026-11-24") =>
    matchRecurring({ expenses: [claude], transactions, rejections: new Set(), today });

  it("links both charges of the same month", () => {
    const price = charge("2026-11-18", -11532);
    const tax = charge("2026-11-18", -404, { id: "tax-nov" });
    const { links, review } = runClaude([price, tax, charge("2026-10-18", -11576), charge("2026-10-18", -405)]);
    expect(links.filter((l) => l.period === "2026-11")).toEqual([
      { transactionId: price.id, expenseId: "claude", chargeId: "price", period: "2026-11" },
    ]);
    // 4,04 is off the exact 4,05: asked about, never taken from the price charge.
    expect(review).toEqual([{ kind: "check", expenseId: "claude", chargeId: "tax", period: "2026-11", transactionId: tax.id, reason: "amount" }]);
    expect(links.filter((l) => l.period === "2026-10").map((l) => l.chargeId).sort()).toEqual(["price", "tax"]);
  });

  it("does not offer a sibling's transaction when a charge is missing", () => {
    const { links, review } = matchRecurring({
      expenses: [{ ...claude, startDate: "2026-11-01" }],
      transactions: [charge("2026-11-18", -11576)],
      rejections: new Set(),
      today: "2026-11-24",
    });
    expect(links.map((l) => l.chargeId)).toEqual(["price"]);
    expect(review).toEqual([{ kind: "missing", expenseId: "claude", chargeId: "tax", period: "2026-11", expected: "2026-11-18" }]);
  });

  it("keeps one charge's link while matching the other", () => {
    const linked = charge("2026-11-18", -11576, { recurringExpenseId: "claude", recurringChargeId: "price", recurringPeriod: "2026-11" });
    const tax = charge("2026-11-18", -405);
    expect(runClaude([linked, tax]).links).toEqual([{ transactionId: tax.id, expenseId: "claude", chargeId: "tax", period: "2026-11" }]);
  });
});
