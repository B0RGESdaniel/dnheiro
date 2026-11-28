import { describe, expect, it } from "vitest";
import { fundBalances, fundContributions, fundEarnings, fundMonthly, projectedFundMonthly, unconfirmedHoldings } from "./funds";

describe("fundMonthly", () => {
  const trip = { targetAmount: 500000, targetMonth: "2027-06", balance: 50220, contributed: 0 };

  it("splits what's missing over the months left, this one included, rounding up", () => {
    // Nov/2026 → Jun/2027 = 8 months; (5000 − 502,20) ÷ 8.
    expect(fundMonthly(trip, "2026-11", null)).toEqual({
      rule: "deadline",
      amount: 56223,
      suggested: 56223,
      monthsLeft: 8,
      status: "active",
    });
  });

  it("sets the pace on the month's start, so a deposit doesn't shrink the month's own amount", () => {
    const before = fundMonthly({ ...trip, balance: 20000, contributed: 0 }, "2026-11", null);
    const after = fundMonthly({ ...trip, balance: 50000, contributed: 30000 }, "2026-11", null);
    expect(after.amount).toBe(before.amount);
  });

  it("takes a typed amount only when it is for this month", () => {
    expect(fundMonthly(trip, "2026-11", { amount: 30000, forMonth: true })).toMatchObject({ amount: 30000, suggested: 56223 });
    expect(fundMonthly(trip, "2026-11", { amount: 30000, forMonth: false }).amount).toBe(56223);
  });

  it("asks nothing once reached or past the deadline", () => {
    expect(fundMonthly({ ...trip, balance: 500000 }, "2026-11", null)).toMatchObject({ amount: 0, status: "reached" });
    expect(fundMonthly(trip, "2027-07", null)).toMatchObject({ amount: 0, status: "overdue", monthsLeft: 0 });
  });

  it("target only: the typed amount while below the target, nothing once there, back when drawn", () => {
    const emergency = { targetAmount: 1000000, targetMonth: null, balance: 51578, contributed: 0 };
    const typed = { amount: 30000, forMonth: false };
    expect(fundMonthly(emergency, "2026-11", typed)).toMatchObject({ rule: "target", amount: 30000, status: "active" });
    expect(fundMonthly({ ...emergency, balance: 1000000 }, "2026-11", typed)).toMatchObject({ amount: 0, status: "reached" });
    expect(fundMonthly({ ...emergency, balance: 900000 }, "2026-12", typed).amount).toBe(30000);
    expect(fundMonthly(emergency, "2026-11", null).amount).toBe(0);
  });

  it("no target: the typed amount", () => {
    const invest = { targetAmount: null, targetMonth: null, balance: 285354, contributed: 0 };
    expect(fundMonthly(invest, "2026-11", { amount: 20000, forMonth: false })).toMatchObject({ rule: "open", amount: 20000 });
    expect(fundMonthly(invest, "2026-11", null).amount).toBe(0);
  });
});

describe("fundBalances", () => {
  it("adds each holding whole to its fund and skips the ones without a fund", () => {
    const totals = fundBalances([
      { fundId: "trip", balance: 50220 },
      { fundId: "backpack", balance: 59834 },
      { fundId: "backpack", balance: 20819 },
      { fundId: null, balance: 999 },
    ]);
    expect(Object.fromEntries(totals)).toEqual({ trip: 50220, backpack: 80653 });
  });
});

describe("fundContributions", () => {
  it("counts buys minus sells and ignores income paid out", () => {
    const fundOf = new Map<string, string | null>([
      ["cdb", "trip"],
      ["xpml", "invest"],
      ["old", null],
    ]);
    const totals = fundContributions(
      [
        { investmentExternalId: "cdb", type: "BUY", amount: 30000 },
        { investmentExternalId: "cdb", type: "SELL", amount: 10000 },
        { investmentExternalId: "xpml", type: "BUY", amount: 49320 },
        { investmentExternalId: "xpml", type: "INTEREST", amount: 1760 },
        { investmentExternalId: "old", type: "BUY", amount: 5000 },
        { investmentExternalId: "unknown", type: "BUY", amount: 5000 },
      ],
      fundOf,
    );
    expect(Object.fromEntries(totals)).toEqual({ trip: 20000, invest: 49320 });
  });
});

describe("unconfirmedHoldings", () => {
  it("asks about holdings with money whose fund was never confirmed", () => {
    const now = new Date();
    const list = unconfirmedHoldings([
      { id: "new", balance: 30000, fundId: "invest", fundConfirmedAt: null },
      { id: "orphan", balance: 100, fundId: null, fundConfirmedAt: now },
      { id: "done", balance: 30000, fundId: "trip", fundConfirmedAt: now },
      { id: "empty", balance: 0, fundId: "invest", fundConfirmedAt: null },
    ]);
    expect(list.map((h) => h.id)).toEqual(["new", "orphan"]);
  });
});

describe("projectedFundMonthly", () => {
  const trip = { targetAmount: 500000, targetMonth: "2027-06", balance: 50220, contributed: 0 };
  const none = () => null;

  it("keeps a deadline fund's pace: the months before are taken as deposited", () => {
    expect(projectedFundMonthly(trip, "2026-11", "2026-11", none).amount).toBe(56223);
    expect(projectedFundMonthly(trip, "2026-11", "2026-12", none).amount).toBe(56223);
    expect(projectedFundMonthly(trip, "2026-11", "2027-06", none)).toMatchObject({ amount: 56222, monthsLeft: 1 });
  });

  it("counts what was already deposited this month when it is more than planned", () => {
    const ahead = { ...trip, balance: 150220, contributed: 100000 };
    expect(projectedFundMonthly(ahead, "2026-11", "2026-12", none).amount).toBe(49969);
  });

  it("a typed amount for one month moves the months after it", () => {
    const typed = (m: string) => (m === "2026-11" ? { amount: 0, forMonth: true } : null);
    // Nothing in November: the gap is split over the 7 months left.
    expect(projectedFundMonthly(trip, "2026-11", "2026-12", typed).amount).toBe(64255);
  });

  it("a target-only fund stops asking once the deposits get there", () => {
    const emergency = { targetAmount: 1000000, targetMonth: null, balance: 950000, contributed: 0 };
    const typed = () => ({ amount: 30000, forMonth: false });
    expect(projectedFundMonthly(emergency, "2026-11", "2026-12", typed).amount).toBe(30000);
    expect(projectedFundMonthly(emergency, "2026-11", "2027-01", typed)).toMatchObject({ amount: 0, status: "reached" });
  });
});

describe("fundEarnings", () => {
  it("sums balance minus invested per fund, and the payouts", () => {
    const holdings = [
      { fundId: "trip", externalId: "a", balance: 50220, investedAmount: 50000 },
      { fundId: "trip", externalId: "b", balance: 20819, investedAmount: 20714 },
      { fundId: "invest", externalId: "c", balance: 191334, investedAmount: null },
      { fundId: "invest", externalId: "d", balance: 0, investedAmount: null },
      { fundId: null, externalId: "e", balance: 100, investedAmount: 90 },
    ];
    const income = new Map([
      ["c", 17400],
      ["d", 500],
    ]);
    expect(fundEarnings(holdings, income)).toEqual(
      new Map([
        ["trip", { earned: 325, income: 0 }],
        ["invest", { earned: null, income: 17400 }],
      ]),
    );
  });
});
