import { describe, expect, it } from "vitest";
import { chartSeries, goalHistory, goalPace, goalSaved, goalState, goalMonths, netDeposits, partsFit, pickPartReduction, toWithdraw } from "./goals";

describe("goalState", () => {
  const base = { saved: 50000, targetAmount: 500000, reachedAt: null, reactivateOnDip: false, archivedAt: null };

  it("is active below the target", () => {
    expect(goalState(base)).toBe("active");
  });

  it("is ready once saved reaches the target", () => {
    expect(goalState({ ...base, saved: 500000 })).toBe("ready");
  });

  it("stays ready after a dip, unless set to go back to active", () => {
    const reached = { ...base, reachedAt: new Date("2026-11-01") };
    expect(goalState(reached)).toBe("ready");
    expect(goalState({ ...reached, reactivateOnDip: true })).toBe("active");
  });

  it("is archived whatever it has", () => {
    expect(goalState({ ...base, saved: 500000, archivedAt: new Date() })).toBe("archived");
  });
});

describe("goalPace", () => {
  const trip = { progressMode: "target_date" as const, targetAmount: 500000, targetMonth: "2027-06", monthlyAmount: null };

  it("target date: splits what's missing over the months left, this one included, rounding up", () => {
    // Dec/2026 → Jun/2027 = 7 months; (5000 − 502,82) ÷ 7.
    expect(goalPace(trip, 50282, "2026-12")).toEqual({ ask: 64246, monthsLeft: 7, arrival: "2027-06" });
  });

  it("target date: asks all that's missing past the date, nothing once there", () => {
    expect(goalPace(trip, 50282, "2027-07")).toMatchObject({ ask: 449718, monthsLeft: 0 });
    expect(goalPace(trip, 500000, "2026-12")).toMatchObject({ ask: 0 });
  });

  it("monthly: asks the contribution and says when it arrives at that pace", () => {
    const emergency = { progressMode: "monthly" as const, targetAmount: 1000000, targetMonth: null, monthlyAmount: 20000 };
    // 9.483,81 missing ÷ 200 = 48 months, this one being the first.
    expect(goalPace(emergency, 51619, "2026-12")).toEqual({ ask: 20000, monthsLeft: null, arrival: "2030-11" });
    expect(goalPace(emergency, 990000, "2026-12")).toEqual({ ask: 10000, monthsLeft: null, arrival: "2026-12" });
    expect(goalPace(emergency, 1000000, "2026-12")).toMatchObject({ ask: 0, arrival: "2026-12" });
  });
});

describe("goalSaved", () => {
  it("counts a whole holding's balance and a part's amount", () => {
    const balances = new Map([["a", 59920], ["b", 100000]]);
    expect(goalSaved([{ investmentId: "a", amount: null }, { investmentId: "b", amount: 30000 }], balances)).toBe(89920);
  });
});

describe("netDeposits", () => {
  it("buys minus sells of each goal's whole holdings; income and other holdings are left out", () => {
    const goalOf = new Map([["x", "g1"]]);
    const totals = netDeposits(
      [
        { investmentExternalId: "x", date: "2026-11-04", type: "BUY", amount: 50000 },
        { investmentExternalId: "x", date: "2026-11-10", type: "SELL", amount: 10000 },
        { investmentExternalId: "x", date: "2026-11-25", type: "INTEREST", amount: 400 },
        { investmentExternalId: "y", date: "2026-11-04", type: "BUY", amount: 9999 },
      ],
      goalOf,
    );
    expect(totals).toEqual(new Map([["g1", 40000]]));
  });
});

describe("toWithdraw", () => {
  const ticket = { transactionId: "t1", date: "2026-12-05", amount: 30000, withdrawn: 0 };

  it("is the whole expense until a sell shows up", () => {
    expect(toWithdraw([ticket], []).total).toBe(30000);
  });

  it("is cleared by sells on or after the expense, not before", () => {
    expect(toWithdraw([ticket], [{ date: "2026-12-01", amount: 30000 }]).total).toBe(30000);
    expect(toWithdraw([ticket], [{ date: "2026-12-05", amount: 20000 }]).total).toBe(10000);
    expect(toWithdraw([ticket], [{ date: "2026-12-06", amount: 50000 }]).total).toBe(0);
  });

  it("lets a sell cover each expense only once, the oldest first", () => {
    const hotel = { transactionId: "t2", date: "2026-12-10", amount: 20000, withdrawn: 0 };
    const { byTransaction, total } = toWithdraw([hotel, ticket], [{ date: "2026-12-12", amount: 40000 }]);
    expect(byTransaction.get("t1")).toBe(0);
    expect(byTransaction.get("t2")).toBe(10000);
    expect(total).toBe(10000);
  });

  it("takes off what was marked withdrawn by hand", () => {
    expect(toWithdraw([{ ...ticket, withdrawn: 30000 }], []).total).toBe(0);
  });
});

describe("pickPartReduction", () => {
  it("lowers the smallest part that covers the expense", () => {
    const parts = [{ id: "a", amount: 100000 }, { id: "b", amount: 40000 }, { id: "c", amount: 10000 }];
    expect(pickPartReduction(parts, 30000)).toEqual({ part: parts[1], reduce: 30000 });
  });

  it("takes the largest down to zero when none covers it", () => {
    const parts = [{ id: "a", amount: 20000 }, { id: "b", amount: 10000 }];
    expect(pickPartReduction(parts, 50000)).toEqual({ part: parts[0], reduce: 20000 });
  });

  it("has nothing to lower without a part with money", () => {
    expect(pickPartReduction([{ id: "a", amount: 0 }], 100)).toBeNull();
  });
});

describe("partsFit", () => {
  it("keeps a holding's parts within its balance", () => {
    expect(partsFit(100000, [60000], 40000)).toBe(true);
    expect(partsFit(100000, [60000], 40001)).toBe(false);
  });
});

describe("goalHistory", () => {
  it("uses buys less sells before the snapshots, the last snapshot of the month after, and today's figure now", () => {
    const history = goalHistory(
      {
        whole: ["x"],
        movements: [
          { investmentExternalId: "x", date: "2026-09-04", type: "BUY", amount: 50000 },
          { investmentExternalId: "x", date: "2026-10-04", type: "BUY", amount: 20000 },
        ],
        snapshots: [
          { investmentExternalId: "x", date: "2026-11-25", balance: 71000 },
          { investmentExternalId: "x", date: "2026-11-30", balance: 71200 },
        ],
        parts: [{ amount: 5000, since: "2026-10" }],
        saved: 76500,
      },
      "2026-12",
    );
    expect(history).toEqual([
      { month: "2026-09", saved: 50000 },
      { month: "2026-10", saved: 75000 },
      { month: "2026-11", saved: 76200 },
      { month: "2026-12", saved: 76500 },
    ]);
  });

  it("is just today without any deposit", () => {
    expect(goalHistory({ whole: [], movements: [], snapshots: [], parts: [], saved: 0 }, "2026-12")).toEqual([{ month: "2026-12", saved: 0 }]);
  });
});

describe("chartSeries", () => {
  const history = [
    { month: "2026-11", saved: 50000 },
    { month: "2026-12", saved: 50282 },
  ];

  it("draws the path from today's figure to the target at the end", () => {
    const points = chartSeries(history, "2026-12", "2027-03", 80282);
    expect(points).toEqual([
      { month: "2026-11", saved: 50000, plan: null },
      { month: "2026-12", saved: 50282, plan: 50282 },
      { month: "2027-01", saved: null, plan: 60282 },
      { month: "2027-02", saved: null, plan: 70282 },
      { month: "2027-03", saved: null, plan: 80282 },
    ]);
  });

  it("has no path without an end ahead", () => {
    expect(chartSeries(history, "2026-12", null, 80000).every((p) => p.plan === null)).toBe(true);
    expect(chartSeries(history, "2026-12", "2026-12", 80000)).toHaveLength(2);
  });
});

describe("goalMonths", () => {
  const goal = {
    monthlyAmount: 100000,
    history: [
      { month: "2026-09", saved: 100000 },
      { month: "2026-10", saved: 140000 },
      { month: "2026-11", saved: 260000 },
      { month: "2026-12", saved: 320000 },
    ],
    savedThisMonth: 60000,
    pace: { ask: 100000, monthsLeft: null, arrival: "2027-02" },
  };

  it("shows this month and the next ones up to the arrival, filled back with past months", () => {
    const months = goalMonths(goal, "2026-12");
    expect(months.map((r) => r.month)).toEqual(["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02"]);
    expect(months.map((r) => r.current)).toEqual([false, false, false, true, false, false]);
  });

  it("fills past months by growth over the contribution, this month by deposits over the ask", () => {
    expect(goalMonths(goal, "2026-12").map((r) => r.fill)).toEqual([1, 0.4, 1, 0.6, 0, 0]);
  });

  it("shows only months ahead when the arrival is far", () => {
    const months = goalMonths({ ...goal, pace: { ...goal.pace, arrival: "2028-01" } }, "2026-12");
    expect(months.map((r) => r.month)).toEqual(["2026-12", "2027-01", "2027-02", "2027-03", "2027-04", "2027-05"]);
  });

  it("leaves months before the history empty and never fills below zero", () => {
    const months = goalMonths({ ...goal, history: [{ month: "2026-11", saved: 50000 }, { month: "2026-12", saved: 40000 }], savedThisMonth: -10000, pace: { ...goal.pace, arrival: "2026-12" } }, "2026-12");
    expect(months.map((r) => r.fill)).toEqual([0, 0, 0, 0, 0.5, 0]);
  });
});
