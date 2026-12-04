import { describe, expect, it } from "vitest";
import {
  allocation,
  availableRanges,
  earningsBuckets,
  incomeSince,
  institutionLabel,
  liquidityOf,
  monthlyHistory,
  movementKind,
  performanceSeries,
  yieldOf,
  type LiquidityInput,
  type Movement,
} from "./investments";

const move = (date: string, type: string, movementType: string, amount: number, id = "a"): Movement => ({
  investmentExternalId: id,
  date,
  type,
  movementType,
  amount,
});

describe("movementKind", () => {
  it("tells income, taxes, buys and sells apart", () => {
    expect(movementKind({ type: "INTEREST", movementType: "DEBIT" })).toBe("income");
    expect(movementKind({ type: "TAX", movementType: "DEBIT" })).toBe("tax");
    expect(movementKind({ type: "BUY", movementType: "CREDIT" })).toBe("buy");
    expect(movementKind({ type: "TRANSFER", movementType: "DEBIT" })).toBe("sell");
    expect(movementKind({ type: null, movementType: "CREDIT" })).toBe("buy");
  });
});

describe("monthlyHistory", () => {
  it("sums each month's movements", () => {
    const [row] = monthlyHistory({
      months: ["2026-11"],
      movements: [
        move("2026-11-04", "BUY", "CREDIT", 59533),
        move("2026-11-25", "INTEREST", "DEBIT", 1760),
        move("2026-11-10", "SELL", "DEBIT", 1000),
        move("2026-10-25", "INTEREST", "DEBIT", 2024),
      ],
      days: [],
    });
    expect(row).toMatchObject({ buys: 59533, sells: 1000, income: 1760, growth: null, endBalance: null });
  });

  it("measures growth from the last balance before the month, without the money put in or taken out", () => {
    const [dec] = monthlyHistory({
      months: ["2026-12"],
      movements: [move("2026-12-04", "BUY", "CREDIT", 50000), move("2026-12-10", "SELL", "DEBIT", 10000)],
      days: [
        { date: "2026-11-30", balance: 400000 },
        { date: "2026-12-15", balance: 441000 },
        { date: "2026-12-31", balance: 442000 },
      ],
    });
    expect(dec).toMatchObject({ growth: 2000, growthSince: null, endBalance: 442000 });
  });

  it("measures from the month's first balance when there is none before, counting only later movements", () => {
    const [nov] = monthlyHistory({
      months: ["2026-11"],
      movements: [move("2026-11-04", "BUY", "CREDIT", 50000), move("2026-11-25", "BUY", "CREDIT", 1000)],
      days: [
        { date: "2026-11-24", balance: 457000 },
        { date: "2026-11-25", balance: 458100 },
      ],
    });
    expect(nov).toMatchObject({ growth: 100, growthSince: "2026-11-24", endBalance: 458100 });
  });

  it("has no growth with a single balance", () => {
    const [nov] = monthlyHistory({ months: ["2026-11"], movements: [], days: [{ date: "2026-11-24", balance: 1 }] });
    expect(nov!.growth).toBeNull();
  });
});

describe("allocation", () => {
  it("splits by label, biggest first, leaving out empty items", () => {
    const items = [
      { label: "Diária", balance: 6000 },
      { label: "D+2", balance: 2000 },
      { label: "D+2", balance: 2000 },
      { label: "No vencimento", balance: 0 },
    ];
    expect(allocation(items).map((s) => [s.label, s.share, s.count])).toEqual([
      ["Diária", 0.6, 1],
      ["D+2", 0.4, 2],
    ]);
  });
});

describe("yieldOf", () => {
  it("is the balance less what was put in, when known", () => {
    expect(yieldOf({ balance: 59920, investedAmount: 59533 })).toBe(387);
    expect(yieldOf({ balance: 198550, investedAmount: null })).toBeNull();
  });
});

describe("incomeSince", () => {
  it("sums income per holding from a date", () => {
    const income = incomeSince(
      [move("2026-10-25", "INTEREST", "DEBIT", 2024), move("2025-10-25", "INTEREST", "DEBIT", 1000), move("2026-11-04", "BUY", "CREDIT", 9)],
      "2025-11-25",
    );
    expect(income).toEqual(new Map([["a", 2024]]));
  });
});

describe("liquidityOf", () => {
  const h = (overrides: Partial<LiquidityInput>): LiquidityInput => ({
    type: "FIXED_INCOME",
    dueDate: "2028-11-03",
    withdrawable: null,
    gracePeriodDate: null,
    liquidityOverride: null,
    ...overrides,
  });
  const today = "2026-11-26";

  it("derives it from the type and what can be withdrawn", () => {
    expect(liquidityOf(h({ type: "EQUITY", dueDate: null }), today)).toBe("D+2");
    expect(liquidityOf(h({ withdrawable: 59769 }), today)).toBe("Diária");
    expect(liquidityOf(h({ withdrawable: 0 }), today)).toBe("No vencimento");
    expect(liquidityOf(h({ withdrawable: 59769, gracePeriodDate: "2026-12-03" }), today)).toBe("Carência até 03/12/2026");
    expect(liquidityOf(h({ withdrawable: 59769, gracePeriodDate: "2026-11-01" }), today)).toBe("Diária");
  });

  it("is unknown without data, and the user's value wins", () => {
    expect(liquidityOf(h({}), today)).toBeNull();
    expect(liquidityOf(h({ type: "MUTUAL_FUND" }), today)).toBeNull();
    expect(liquidityOf(h({ type: "EQUITY", liquidityOverride: "D+30" }), today)).toBe("D+30");
  });
});

describe("performanceSeries", () => {
  const days = [
    { date: "2026-11-01", balance: 10000 },
    { date: "2026-11-02", balance: 10100 },
    { date: "2026-11-05", balance: 12201 },
  ];

  it("takes buys out of the return, also across days without a balance", () => {
    const series = performanceSeries({ days, movements: [move("2026-11-04", "BUY", "CREDIT", 2000)], from: null });
    expect(series.map((p) => [p.date, p.earned, p.contributed])).toEqual([
      ["2026-11-01", 0, 0],
      ["2026-11-02", 100, 0],
      ["2026-11-05", 201, 2000],
    ]);
    // 1% then 1% on what was there before the buy: 1.01 × 1.01.
    expect(series.at(-1)!.twr).toBeCloseTo(0.0201, 6);
  });

  it("counts sells as money taken out and income paid out as return", () => {
    const series = performanceSeries({
      days: [
        { date: "2026-11-01", balance: 10000 },
        { date: "2026-11-02", balance: 9050 },
      ],
      movements: [move("2026-11-02", "SELL", "DEBIT", 1000), move("2026-11-02", "INTEREST", "DEBIT", 30)],
      from: null,
    });
    expect(series.at(-1)).toMatchObject({ earned: 50, contributed: -1000 });
    expect(series.at(-1)!.twr).toBeCloseTo(0.005, 6);
  });

  it("starts at the first balance on or after the range start, ignoring earlier movements", () => {
    const series = performanceSeries({ days, movements: [move("2026-11-02", "BUY", "CREDIT", 5000)], from: "2026-11-02" });
    expect(series[0]).toEqual({ date: "2026-11-02", total: 10100, earned: 0, contributed: 0, twr: 0 });
    expect(series.at(-1)!.earned).toBe(2101);
  });

  it("is empty without balances in the range", () => {
    expect(performanceSeries({ days, movements: [], from: "2026-12-01" })).toEqual([]);
  });
});

describe("earningsBuckets", () => {
  const points = performanceSeries({
    days: [
      { date: "2026-11-26", balance: 9950 },
      { date: "2026-11-27", balance: 10000 }, // Friday
      { date: "2026-11-30", balance: 10100 }, // Monday
      { date: "2026-12-01", balance: 10050 },
      { date: "2026-12-02", balance: 12150 },
    ],
    movements: [move("2026-12-02", "BUY", "CREDIT", 2000)],
    from: null,
  });

  it("sums what each week earned, buys left out, the current one marked as running", () => {
    const weeks = earningsBuckets(points, "week", "2026-12-04");
    expect(weeks.map((b) => [b.start, b.earned, b.ongoing])).toEqual([
      ["2026-11-23", 50, false],
      ["2026-11-30", 150, true],
    ]);
    // 10000 → 10100 → 10050 → (12150 − 2000): the compounded return of the week.
    expect(weeks[1]!.ret).toBeCloseTo(10150 / 10000 - 1, 9);
  });

  it("groups by month and by day", () => {
    expect(earningsBuckets(points, "month", "2026-12-04").map((b) => [b.start, b.earned])).toEqual([
      ["2026-11-01", 150],
      ["2026-12-01", 50],
    ]);
    expect(earningsBuckets(points, "day", "2026-12-04").map((b) => b.earned)).toEqual([50, 100, -50, 100]);
  });
});

describe("availableRanges", () => {
  it("leaves out the ranges that start before the history", () => {
    expect(availableRanges("2026-10-20", "2026-12-04")).toEqual(["1m", "all"]);
    expect(availableRanges("2026-01-15", "2026-12-04")).toEqual(["1m", "3m", "all"]);
    expect(availableRanges("2025-01-01", "2026-12-04")).toEqual(["1m", "3m", "ytd", "1y", "all"]);
  });
});

describe("institutionLabel", () => {
  it("prefers the institution, falls back to the issuer, both shortened", () => {
    expect(institutionLabel({ institution: "XP INVESTIMENTOS CCTVM S.A.", issuer: null })).toBe("XP INVESTIMENTOS CCTVM S.A.");
    expect(institutionLabel({ institution: null, issuer: "NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO" })).toBe("NU FINANCEIRA S.A.");
    expect(institutionLabel({ institution: null, issuer: null })).toBeNull();
  });
});
