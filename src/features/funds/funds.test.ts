import { describe, expect, it } from "vitest";
import { arrivalAtPace, fundBalances, fundContributions, fundCounted, fundEarnings, fundMonthly, projectedFundMonthly, unconfirmedHoldings } from "./funds";

describe("fundMonthly", () => {
  const trip = { targetAmount: 500000, targetMonth: "2027-06", balance: 50220, contributed: 0 };

  it("splits what's missing over the months left, this one included, rounding up", () => {
    // Nov/2026 → Jun/2027 = 8 months; (5000 − 502,20) ÷ 8.
    expect(fundMonthly(trip, "2026-11")).toEqual({ rule: "deadline", amount: 56223, monthsLeft: 8, status: "active" });
  });

  it("sets the pace on the month's start, so a deposit doesn't shrink the month's own amount", () => {
    const before = fundMonthly({ ...trip, balance: 20000, contributed: 0 }, "2026-11");
    const after = fundMonthly({ ...trip, balance: 50000, contributed: 30000 }, "2026-11");
    expect(after.amount).toBe(before.amount);
  });

  it("asks nothing once reached, and all that's missing past the deadline", () => {
    expect(fundMonthly({ ...trip, balance: 500000 }, "2026-11")).toMatchObject({ amount: 0, status: "reached" });
    expect(fundMonthly(trip, "2027-07")).toMatchObject({ amount: 449780, status: "overdue", monthsLeft: 0 });
  });

  it("target only: asks nothing, reached at the target and active below it", () => {
    const emergency = { targetAmount: 1000000, targetMonth: null, balance: 51578, contributed: 0 };
    expect(fundMonthly(emergency, "2026-11")).toEqual({ rule: "target", amount: 0, monthsLeft: null, status: "active" });
    expect(fundMonthly({ ...emergency, balance: 1000000 }, "2026-11")).toMatchObject({ amount: 0, status: "reached" });
  });

  it("no target: asks nothing", () => {
    const invest = { targetAmount: null, targetMonth: null, balance: 285354, contributed: 0 };
    expect(fundMonthly(invest, "2026-11")).toEqual({ rule: "open", amount: 0, monthsLeft: null, status: "active" });
  });
});

describe("fundCounted", () => {
  it("takes the larger of what the fund asks and what was deposited in the current month", () => {
    expect(fundCounted({ asked: 100000, deposited: 30000, past: false })).toBe(100000);
    expect(fundCounted({ asked: 100000, deposited: 100000, past: false })).toBe(100000);
    expect(fundCounted({ asked: 100000, deposited: 250000, past: false })).toBe(250000);
  });

  it("counts a deposit into a fund that asks nothing (no deadline, target reached)", () => {
    expect(fundCounted({ asked: 0, deposited: 40000, past: false })).toBe(40000);
  });

  it("counts only what was deposited once the month is over", () => {
    expect(fundCounted({ asked: 100000, deposited: 30000, past: true })).toBe(30000);
    expect(fundCounted({ asked: 100000, deposited: 0, past: true })).toBe(0);
  });

  it("never counts a withdrawal as negative saving", () => {
    expect(fundCounted({ asked: 100000, deposited: -50000, past: false })).toBe(100000);
    expect(fundCounted({ asked: 100000, deposited: -50000, past: true })).toBe(0);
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

  it("keeps a deadline fund's pace: the months before are taken as deposited", () => {
    expect(projectedFundMonthly(trip, "2026-11", "2026-11").amount).toBe(56223);
    expect(projectedFundMonthly(trip, "2026-11", "2026-12").amount).toBe(56223);
    expect(projectedFundMonthly(trip, "2026-11", "2027-06")).toMatchObject({ amount: 56222, monthsLeft: 1 });
  });

  it("counts what was already deposited this month when it is more than planned", () => {
    const ahead = { ...trip, balance: 150220, contributed: 100000 };
    expect(projectedFundMonthly(ahead, "2026-11", "2026-12").amount).toBe(49969);
  });

  it("a fund without a deadline asks nothing ahead either", () => {
    const emergency = { targetAmount: 1000000, targetMonth: null, balance: 950000, contributed: 0 };
    expect(projectedFundMonthly(emergency, "2026-11", "2027-01").amount).toBe(0);
  });
});

describe("arrivalAtPace", () => {
  const trip = { targetAmount: 500000, balance: 50282 };

  it("averages from the first deposit on, so a fund that just started isn't judged by the months before it", () => {
    // R$ 500 in its only month: (5000 − 502,82) ÷ 500 = 9 months.
    expect(arrivalAtPace(trip, new Map([["2026-11", 50000]]), "2026-11")).toBe("2027-08");
  });

  it("counts the months without a deposit after the first one as zero", () => {
    // R$ 500 in Aug, nothing since: 500 ÷ 4 = 125/month; (10000 − 516,19) ÷ 125 → 76 months.
    const emergency = { targetAmount: 1000000, balance: 51619 };
    expect(arrivalAtPace(emergency, new Map([["2026-08", 50000]]), "2026-11")).toBe("2033-03");
  });

  it("nets withdrawals and looks back 12 months at most", () => {
    const deposits = new Map([
      ["2025-10", 900000], // 13 months back: out of the window
      ["2026-09", 60000],
      ["2026-10", -20000],
      ["2026-11", 20000],
    ]);
    // (600 − 200 + 200) ÷ 3 = 200/month; 4497,18 ÷ 200 → 23 months.
    expect(arrivalAtPace(trip, deposits, "2026-11")).toBe("2028-10");
  });

  it("is the current month once reached, and null without a target or a positive pace", () => {
    expect(arrivalAtPace({ targetAmount: 500000, balance: 500000 }, new Map(), "2026-11")).toBe("2026-11");
    expect(arrivalAtPace({ targetAmount: null, balance: 1000 }, new Map([["2026-11", 50000]]), "2026-11")).toBeNull();
    expect(arrivalAtPace(trip, new Map(), "2026-11")).toBeNull();
    expect(arrivalAtPace(trip, new Map([["2026-10", 50000], ["2026-11", -50000]]), "2026-11")).toBeNull();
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
