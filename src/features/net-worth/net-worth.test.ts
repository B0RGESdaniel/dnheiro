import { describe, expect, it } from "vitest";
import {
  availableRanges,
  cardDebtOf,
  changeSince,
  netWorthSeries,
  rangeStart,
  netWorthOf,
  shortInvestmentName,
} from "./net-worth";

describe("netWorthOf", () => {
  it("subtracts card debt from cash and investments", () => {
    expect(netWorthOf({ cash: 1000, investments: 500, cardDebt: 300 })).toBe(1200);
  });
});

describe("cardDebtOf", () => {
  it("uses the bank's balance, else the open bill and unpaid bills", () => {
    expect(
      cardDebtOf([
        { balance: null, openAmount: 100, unpaid: [{ owed: 50 }, { owed: 25 }] },
        { balance: -400, openAmount: 10, unpaid: [] },
      ]),
    ).toBe(575);
  });
});

describe("rangeStart", () => {
  it("counts back from today", () => {
    expect(rangeStart("1m", "2026-12-02")).toBe("2026-11-02");
    expect(rangeStart("3m", "2026-12-02")).toBe("2026-09-02");
    expect(rangeStart("ytd", "2026-12-02")).toBe("2026-01-01");
    expect(rangeStart("1y", "2026-12-02")).toBe("2025-12-02");
    expect(rangeStart("all", "2026-12-02")).toBeNull();
  });
});

describe("netWorthSeries", () => {
  const checking = [
    { date: "2026-11-10", balance: 1000 },
    { date: "2026-11-12", balance: 800 },
  ];
  const card = [
    { date: "2026-11-11", balance: -300 },
    { date: "2026-11-13", balance: -500 },
  ];

  it("starts at the first balance of any series, backfilling the others with their first one", () => {
    expect(netWorthSeries([checking, card], null)).toEqual([
      { date: "2026-11-10", assets: 1000, debts: 300, netWorth: 700 },
      { date: "2026-11-11", assets: 1000, debts: 300, netWorth: 700 },
      { date: "2026-11-12", assets: 800, debts: 300, netWorth: 500 },
      { date: "2026-11-13", assets: 800, debts: 500, netWorth: 300 },
    ]);
  });

  it("cuts at the range start with the balances of that day", () => {
    expect(netWorthSeries([checking, card], "2026-11-12").map((p) => [p.date, p.netWorth])).toEqual([
      ["2026-11-12", 500],
      ["2026-11-13", 300],
    ]);
    expect(netWorthSeries([checking], "2026-11-11").map((p) => [p.date, p.netWorth])).toEqual([
      ["2026-11-11", 1000],
      ["2026-11-12", 800],
    ]);
  });

  it("keeps the history when an account starts later, without a jump", () => {
    const savings = [{ date: "2026-11-13", balance: 5000 }];
    expect(netWorthSeries([checking, savings], null).map((p) => [p.date, p.netWorth])).toEqual([
      ["2026-11-10", 6000],
      ["2026-11-12", 5800],
      ["2026-11-13", 5800],
    ]);
  });

  it("ignores empty series and returns nothing without data", () => {
    expect(netWorthSeries([checking, []], null)).toHaveLength(2);
    expect(netWorthSeries([], null)).toEqual([]);
  });
});

describe("availableRanges", () => {
  it("keeps the ranges the history reaches, and always all", () => {
    expect(availableRanges("2026-10-01", "2026-12-14")).toEqual(["1m", "all"]);
    expect(availableRanges("2026-09-14", "2026-12-14")).toEqual(["1m", "3m", "all"]);
    expect(availableRanges("2025-01-01", "2026-12-14")).toEqual(["1m", "3m", "ytd", "1y", "all"]);
    expect(availableRanges(null, "2026-12-14")).toEqual(["all"]);
  });
});

describe("changeSince", () => {
  const points = [
    { date: "2026-10-01", balance: 100 },
    { date: "2026-11-01", balance: 300 },
    { date: "2026-11-20", balance: 250 },
  ];

  it("compares the latest balance with the one on the day", () => {
    expect(changeSince(points, "2026-11-05")).toBe(-50);
  });

  it("uses the first point when the history starts later", () => {
    expect(changeSince(points, "2026-09-01")).toBe(150);
  });

  it("is null with a single point", () => {
    expect(changeSince([points[0]!], "2026-09-01")).toBeNull();
  });
});

describe("shortInvestmentName", () => {
  it("keeps product and issuer", () => {
    expect(shortInvestmentName("CDB - NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO")).toBe("CDB - NU FINANCEIRA S.A.");
    expect(shortInvestmentName("VALE3")).toBe("VALE3");
  });
});
