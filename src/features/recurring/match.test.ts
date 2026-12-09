import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { candidateRanges, matchRecurring, rejectionKey, skipKey, type MatchExpense, type MatchInput, type MatchTransaction } from "./match";
import { duePeriods } from "./schedule";

const pixFriend: MatchExpense = {
  id: "friend",
  accountId: null,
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

  it("never takes an inflow as an occurrence", () => {
    const refund = tx("2026-11-05", 1500);
    const { links, review } = matchRecurring({
      expenses: [{ ...pixFriend, startDate: "2026-11-05" }],
      transactions: [refund],
      rejections: new Set(),
      today: "2026-11-24",
    });
    expect(links).toEqual([]);
    expect(review).toEqual([{ kind: "missing", expenseId: "friend", chargeId: "friend-c", period: "2026-11", expected: "2026-11-05" }]);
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

describe("candidateRanges", () => {
  /** matchRecurring over the whole history, and over the linked rows plus the unlinked outflows inside the ranges. */
  const both = (input: MatchInput) => {
    const linked = input.transactions.filter((t) => t.recurringChargeId);
    const ranges = candidateRanges({ expenses: input.expenses, linked, skips: input.skips, today: input.today });
    const inRange = input.transactions.filter(
      (t) => !t.recurringChargeId && t.amount < 0 && ranges.some((r) => t.date >= r.from && t.date <= r.to),
    );
    return { full: matchRecurring(input), windowed: matchRecurring({ ...input, transactions: [...linked, ...inRange] }), ranges };
  };

  it("leaves out linked periods and skipped ones, and merges overlaps", () => {
    const sep = tx("2026-09-05", -1500, { recurringExpenseId: "friend", recurringChargeId: "friend-c", recurringPeriod: "2026-09" });
    const ranges = candidateRanges({
      expenses: [pixFriend],
      linked: [sep],
      skips: new Set([skipKey("friend", "2026-10")]),
      today: "2026-12-20",
    });
    // Only November and December are open: ten days around the 5th of each.
    expect(ranges).toEqual([
      { from: "2026-10-26", to: "2026-11-15" },
      { from: "2026-11-25", to: "2026-12-15" },
    ]);
    const on20th = { ...pixFriend, cadence: "monthly" as const, day: 20 };
    expect(candidateRanges({ expenses: [pixFriend, on20th], linked: [], today: "2026-09-25" })).toEqual([
      { from: "2026-08-26", to: "2026-09-30" },
    ]);
  });

  it("still reaches a late payment and a period open for months", () => {
    // September was never paid; the payment shows up late, seven days after the expected date.
    const late = tx("2026-09-12");
    const nov = tx("2026-11-05");
    const { full, windowed } = both({ expenses: [pixFriend], transactions: [late, nov], rejections: new Set(), today: "2027-03-01" });
    expect(full.review).toContainEqual({ kind: "check", expenseId: "friend", chargeId: "friend-c", period: "2026-09", transactionId: late.id, reason: "date" });
    expect(windowed).toEqual(full);
  });

  it("settles a yearly item started long ago, last paid outside any recent window", () => {
    const yearly: MatchExpense = { ...pixFriend, id: "ipva", cadence: "yearly", month: 2, day: 10, startDate: "2023-02-10", windowDays: 5, charges: [{ ...pixFriend.charges[0]!, id: "ipva-c" }] };
    const paid = tx("2024-02-10", -1500, { recurringExpenseId: "ipva", recurringChargeId: "ipva-c", recurringPeriod: "2024" });
    const open2025 = tx("2025-02-11");
    const open2023 = tx("2023-02-25");
    const { full, windowed } = both({ expenses: [yearly], transactions: [paid, open2025, open2023], rejections: new Set(), today: "2026-12-01" });
    expect(full.links.map((l) => l.period)).toEqual(["2025"]);
    expect(windowed).toEqual(full);
  });

  it("keeps a period open while one of its charges is still unpaid", () => {
    const twoCharges: MatchExpense = {
      ...pixFriend,
      charges: [pixFriend.charges[0]!, { id: "friend-c2", expectedAmount: 800, tolerancePct: 0, test: (d) => d.includes("FULANO") }],
    };
    const first = tx("2026-11-05", -1500, { recurringExpenseId: "friend", recurringChargeId: "friend-c", recurringPeriod: "2026-11" });
    const second = tx("2026-11-06", -800);
    const input = { expenses: [{ ...twoCharges, startDate: "2026-11-05" }], transactions: [first, second], rejections: new Set<string>(), today: "2026-11-24" };
    const { full, windowed, ranges } = both(input);
    expect(ranges).toEqual([{ from: "2026-10-26", to: "2026-11-15" }]);
    expect(full.links).toEqual([{ transactionId: second.id, expenseId: "friend", chargeId: "friend-c2", period: "2026-11" }]);
    expect(windowed).toEqual(full);
  });

  it("matches as the whole history does, for any history", () => {
    let seed = 11;
    const next = (n: number) => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed % n;
    };
    const today = "2027-01-15";
    for (let round = 0; round < 150; round++) {
      const expenses: MatchExpense[] = Array.from({ length: 3 }, (_, e) => {
        const yearly = next(4) === 0;
        const word = ["ALUGUEL", "ACADEMIA", "NETFLIX"][e]!;
        return {
          id: `e${e}`,
          accountId: next(2) ? null : "nubank",
          charges: Array.from({ length: 1 + next(2) }, (_, k) => ({
            id: `e${e}c${k}`,
            expectedAmount: [1000, 2000][k]!,
            tolerancePct: next(2) * 10,
            test: (d: string) => d.includes(word),
          })),
          cadence: yearly ? "yearly" : "monthly",
          day: 1 + next(31),
          month: yearly ? 1 + next(12) : null,
          windowDays: 1 + next(14),
          startDate: addDays("2025-06-01", next(400)),
          endedAt: next(5) === 0 ? addDays("2026-06-01", next(200)) : null,
        };
      });
      const words = ["ALUGUEL", "ACADEMIA", "NETFLIX", "MERCADO"];
      const transactions: MatchTransaction[] = Array.from({ length: 80 }, (_, i) => ({
        id: `t${i}`,
        accountId: next(3) ? "nubank" : "c6",
        date: addDays("2025-05-01", next(640)),
        amount: (next(6) === 0 ? 1 : -1) * [1000, 2000, 1050, 3000][next(4)]!,
        normalizedDescription: `PIX ${words[next(4)]}`,
        recurringExpenseId: null,
        recurringChargeId: null,
        recurringPeriod: null,
      }));
      // Some periods already linked, one occurrence each.
      for (const expense of expenses) {
        for (const period of duePeriods(expense, today)) {
          if (next(3) !== 0) continue;
          const charge = expense.charges[next(expense.charges.length)]!;
          const t = transactions.find((x) => !x.recurringChargeId && x.amount < 0 && next(2));
          if (t) Object.assign(t, { recurringExpenseId: expense.id, recurringChargeId: charge.id, recurringPeriod: period });
        }
      }
      const skips = new Set(expenses.flatMap((e) => duePeriods(e, today).filter(() => next(8) === 0).map((p) => skipKey(e.id, p))));
      const rejections = new Set([rejectionKey(`t${next(80)}`, `e${next(3)}`)]);
      const { full, windowed } = both({ expenses, transactions, rejections, skips, today });
      expect(windowed).toEqual(full);
    }
  });
});

