import { describe, expect, it } from "vitest";
import {
  diversification,
  estimatedMonthlyYield,
  growthSeries,
  incomeSince,
  institutionLabel,
  investmentLabel,
  liquidityOf,
  monthlyHistory,
  movementKind,
  reservedInHoldings,
  upcomingMaturities,
  type HoldingLike,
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

const holding = (overrides: Partial<HoldingLike>): HoldingLike => ({
  id: "x",
  name: "x",
  type: "FIXED_INCOME",
  subtype: "CDB",
  status: "ACTIVE",
  issuer: "NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO",
  balance: 1000,
  investedAmount: null,
  dueDate: null,
  rate: 100,
  rateType: "CDI",
  ...overrides,
});

describe("diversification", () => {
  const holdings = [
    holding({ balance: 6000 }),
    holding({ balance: 2000, type: "EQUITY", subtype: "REAL_ESTATE_FUND", issuer: null, rateType: null, rate: null }),
    holding({ balance: 2000, type: "EQUITY", subtype: "STOCK", issuer: null, rateType: null, rate: null }),
    holding({ balance: 0 }),
  ];

  it("splits by class, leaving out empty holdings", () => {
    expect(diversification(holdings, "class").map((s) => [s.label, s.share])).toEqual([
      ["CDB", 0.6],
      ["FII", 0.2],
      ["Ações", 0.2],
    ]);
  });

  it("splits by issuer and by index", () => {
    expect(diversification(holdings, "issuer").map((s) => [s.label, s.count])).toEqual([
      ["NU FINANCEIRA S.A.", 1],
      ["Bolsa (B3)", 2],
    ]);
    expect(diversification(holdings, "index").map((s) => s.label)).toEqual(["CDI", "Renda variável"]);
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

describe("investmentLabel", () => {
  it("drops the issuer's legal name and adds the rate", () => {
    expect(
      investmentLabel({
        name: "CDB - NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO, FINANCIAMENTO E INVESTIMENTO",
        rate: 115,
        rateType: "CDI",
      }),
    ).toBe("CDB 115% do CDI");
    expect(investmentLabel({ name: "LCA - BANCO ORIGINAL S/A", rate: 95.5, rateType: "CDI" })).toBe("LCA 95,5% do CDI");
    expect(investmentLabel({ name: "XPML11", rate: null, rateType: null })).toBe("XPML11");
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

describe("growthSeries", () => {
  const days = [
    { date: "2026-11-25", balance: 10000 },
    { date: "2026-12-20", balance: 10600 },
  ];

  it("measures growth from the first balance and rebuilds the months before it", () => {
    const series = growthSeries({
      months: ["2026-12", "2026-11", "2026-10", "2026-09"],
      movements: [
        move("2026-10-05", "BUY", "CREDIT", 3000),
        move("2026-11-10", "BUY", "CREDIT", 2000),
        move("2026-11-15", "SELL", "DEBIT", 500),
        move("2026-12-01", "BUY", "CREDIT", 400),
        move("2026-11-20", "INTEREST", "DEBIT", 99),
      ],
      days,
    });
    expect(series).toEqual([
      // Before the first movement: nothing to rebuild from.
      { month: "2026-10", total: 8500, contributed: 8500, growth: 0, rebuilt: true },
      { month: "2026-11", total: 10000, contributed: 10000, growth: 0, rebuilt: false },
      { month: "2026-12", total: 10600, contributed: 10400, growth: 200, rebuilt: false },
    ]);
  });

  it("is empty without a recorded balance", () => {
    expect(growthSeries({ months: ["2026-11"], movements: [move("2026-11-10", "BUY", "CREDIT", 1)], days: [] })).toEqual([]);
  });
});

describe("estimatedMonthlyYield", () => {
  it("adds up what each rate-bearing holding should earn in a month", () => {
    const yieldOf = estimatedMonthlyYield(
      [
        { balance: 100000, status: "ACTIVE", rate: 100, rateType: "CDI" },
        { balance: 50000, status: "ACTIVE", rate: 12, rateType: "PRE" },
        { balance: 90000, status: "ACTIVE", rate: null, rateType: null },
        { balance: 0, status: "TOTAL_WITHDRAWAL", rate: 100, rateType: "CDI" },
      ],
      0.12,
    );
    // 1000 × ((1.12)^(1/12) − 1) ≈ 9.49 per R$ 1.000, times 1.5.
    expect(yieldOf).toBe(Math.round(150000 * (1.12 ** (1 / 12) - 1)));
  });

  it("leaves CDI holdings out without a CDI", () => {
    expect(estimatedMonthlyYield([{ balance: 100000, status: "ACTIVE", rate: 100, rateType: "CDI" }], null)).toBe(0);
  });
});

describe("reservedInHoldings", () => {
  it("adds the active reserves' share of each holding", () => {
    const holdings = [
      { balance: 10000, allocations: [{ reserveId: "r1", shareBp: 10000 }] },
      { balance: 5000, allocations: [{ reserveId: "r1", shareBp: 4000 }, { reserveId: "old", shareBp: 6000 }] },
      { balance: 7000, allocations: [] },
    ];
    expect(reservedInHoldings(holdings, new Set(["r1"]))).toBe(12000);
  });
});

describe("upcomingMaturities", () => {
  it("lists active holdings due from today on, soonest first", () => {
    const list = upcomingMaturities(
      [
        { id: "a", balance: 1, status: "ACTIVE", dueDate: "2028-11-03" },
        { id: "b", balance: 1, status: "ACTIVE", dueDate: "2028-08-03" },
        { id: "c", balance: 1, status: "ACTIVE", dueDate: null },
        { id: "d", balance: 1, status: "ACTIVE", dueDate: "2026-11-01" },
        { id: "e", balance: 0, status: "TOTAL_WITHDRAWAL", dueDate: "2027-01-01" },
      ],
      "2026-11-26",
      5,
    );
    expect(list.map((h) => h.id)).toEqual(["b", "a"]);
  });
});

describe("institutionLabel", () => {
  it("prefers the institution, falls back to the issuer, both shortened", () => {
    expect(institutionLabel({ institution: "XP INVESTIMENTOS CCTVM S.A.", issuer: null })).toBe("XP INVESTIMENTOS CCTVM S.A.");
    expect(institutionLabel({ institution: null, issuer: "NU FINANCEIRA S.A. - SOCIEDADE DE CREDITO" })).toBe("NU FINANCEIRA S.A.");
    expect(institutionLabel({ institution: null, issuer: null })).toBeNull();
  });
});
